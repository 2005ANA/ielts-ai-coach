-- ============================================================
-- 0007_materials.sql
-- 第二幕 F14（票 01）：资料库表、RLS 与原子导入函数。
-- 粘贴 / txt / md / 词表 CSV 共用同一条导入管线，写入统一走 import_material。
-- 只新增对象，不改既有表；重复执行安全。
-- 回滚：见文件末尾注释。
-- ============================================================

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  tags text[] not null default '{}',
  content text not null,
  content_hash text not null,
  char_count integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint materials_type_valid check (type in ('guide', 'essay', 'topic', 'vocab', 'mistake')),
  constraint materials_title_length check (char_length(title) between 1 and 100),
  constraint materials_content_length check (char_length(content) between 1 and 50000),
  constraint materials_char_count_valid check (char_count between 1 and 50000),
  constraint materials_content_hash_format check (content_hash ~ '^[0-9a-f]{64}$'),
  constraint materials_user_content_unique unique (user_id, content_hash)
);

comment on table public.materials is '资料库：方法攻略 / 范文 / 话题素材 / 词表 / 错题笔记，按用户隔离';
comment on column public.materials.content is '规范化纯文本：去开头 BOM、CRLF/CR 统一为 LF、首尾 trim（服务端写入前再规范化一次）';
comment on column public.materials.content_hash is '规范化纯文本的 SHA-256（客户端计算，服务端信任）';
comment on column public.materials.char_count is '规范化纯文本的码点数，与 Postgres char_length 口径一致';

-- 与其他用户表一致，归属指向 public.profiles；显式重建，兼容已执行过旧版 0007 的库。
alter table public.materials
  drop constraint if exists materials_user_id_fkey;
alter table public.materials
  add constraint materials_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete cascade;

create index if not exists materials_user_updated_idx
  on public.materials (user_id, updated_at desc);

create index if not exists materials_user_type_updated_idx
  on public.materials (user_id, type, updated_at desc);

-- 更新时间由触发器维护，与 study_goals 共用 touch_updated_at。
drop trigger if exists materials_touch_updated_at on public.materials;
create trigger materials_touch_updated_at
  before update on public.materials
  for each row execute function public.touch_updated_at();

-- RLS：本人只读；写入只走 import_material 等 security definer 函数，不开放直写策略。
alter table public.materials enable row level security;

drop policy if exists materials_own_read on public.materials;
create policy materials_own_read on public.materials
  for select to authenticated
  using (auth.uid() = user_id);

-- 旧版本遗留的直写策略一并清掉，避免绕过限额与去重。
drop policy if exists materials_own_insert on public.materials;
drop policy if exists materials_own_update on public.materials;
drop policy if exists materials_own_delete on public.materials;

-- 原子导入：加锁 → 校验 → 查重 → 份数上限 → 落库，全部在同一事务内完成。
-- 返回统一信封 { ok, error, message, reason? }，reason 供前端派生行为。
create or replace function public.import_material(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_tags text[],
  p_content text,
  p_content_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_title text := btrim(coalesce(p_title, ''));
  -- 与前端 normalizeMaterialText 对齐：去开头 BOM → CRLF/CR 统一为 LF
  -- → 去掉首尾常见空白（ASCII、NBSP、全角空格、BOM）。
  v_content text := regexp_replace(
    regexp_replace(
      regexp_replace(coalesce(p_content, ''), '^' || chr(65279), ''),
      '\r\n?', E'\n', 'g'
    ),
    '^[\s' || chr(160) || chr(12288) || chr(65279)
      || ']+|[\s' || chr(160) || chr(12288) || chr(65279) || ']+$',
    '', 'g'
  );
  v_char_count int;
  v_tags text[];
  v_same_title int := 0;
  v_material_count int := 0;
  v_row public.materials%rowtype;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', '请先登录后再导入资料',
      'reason', 'unauthorized'
    );
  end if;

  -- 用户级事务锁：必须在份数统计、查重之前。uuid 不能直接 cast 成 bigint。
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if v_type not in ('guide', 'essay', 'topic', 'vocab', 'mistake') then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '请选择资料类型',
      'reason', 'invalid_type'
    );
  end if;

  v_char_count := char_length(v_content);

  -- 与客户端同口径的乱码守卫：替换字符 U+FFFD 视为非 UTF-8。
  if position(chr(65533) in v_content) > 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '请转存为 UTF-8 后重新导入',
      'reason', 'not_utf8'
    );
  end if;

  if v_char_count = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '资料内容为空，请粘贴内容后再导入',
      'reason', 'empty_content'
    );
  end if;

  if v_char_count > 50000 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', format('内容 %s 字，超过单份 5 万字上限', v_char_count),
      'reason', 'content_too_long'
    );
  end if;

  if char_length(v_title) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '请填写资料标题',
      'reason', 'invalid_title'
    );
  end if;

  if char_length(v_title) > 100 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', format('标题 %s 字，超过 100 字上限', char_length(v_title)),
      'reason', 'title_too_long'
    );
  end if;

  if p_content_hash is null or p_content_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '内容校验失败，请重试',
      'reason', 'invalid_hash'
    );
  end if;

  if exists (
    select 1 from public.materials
    where user_id = p_user_id and content_hash = p_content_hash
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', 'duplicate',
      'message', '这份资料已存在',
      'reason', 'duplicate_content'
    );
  end if;

  select count(*) into v_material_count
  from public.materials
  where user_id = p_user_id;

  if v_material_count >= 100 then
    return jsonb_build_object(
      'ok', false,
      'error', 'limit_exceeded',
      'message', '资料已满 100 份，请先删除不需要的资料',
      'reason', 'quota_exceeded'
    );
  end if;

  select count(*) into v_same_title
  from public.materials
  where user_id = p_user_id and title = v_title;

  select coalesce(array_agg(distinct btrim(tag)), '{}'::text[])
  into v_tags
  from unnest(coalesce(p_tags, '{}'::text[])) as tag
  where btrim(tag) <> '';

  insert into public.materials (
    user_id, type, title, tags, content, content_hash, char_count
  )
  values (
    auth.uid(), v_type, v_title, v_tags, v_content, p_content_hash, v_char_count
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'sameTitle', v_same_title > 0,
    'material', jsonb_build_object(
      'id', v_row.id,
      'user_id', v_row.user_id,
      'type', v_row.type,
      'title', v_row.title,
      'tags', to_jsonb(v_row.tags),
      'char_count', v_row.char_count,
      'created_at', v_row.created_at,
      'updated_at', v_row.updated_at
    )
  );
end;
$$;

revoke all on function public.import_material(
  uuid, text, text, text[], text, text
) from public, anon;

grant execute on function public.import_material(
  uuid, text, text, text[], text, text
) to authenticated;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop trigger if exists materials_touch_updated_at on public.materials;
--   drop function if exists public.import_material(
--     uuid, text, text, text[], text, text
--   );
--   drop table if exists public.materials;
-- 注：drop table 会一并删除索引、策略、约束与触发器；显式写前两条便于单独回滚。
-- ============================================================
