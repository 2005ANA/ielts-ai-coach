-- ============================================================
-- 0009_material_meta.sql
-- 第二幕 F14（票 05）：编辑资料标题与标签。
-- materials 的 RLS 只开放 select，写入继续走 security definer 函数。
-- 本函数只更新 title / tags，不改变 content、type、content_hash 与 char_count。
-- 依赖：0007_materials.sql。重复执行安全。
-- 回滚：见文件末尾注释。
-- ============================================================

-- 单行更新：校验登录与归属 → 校验标题 → 归一化标签 → 落库。
-- 返回统一信封 { ok, error, message, reason? }，reason 供前端派生行为。
create or replace function public.update_material_meta(
  p_user_id uuid,
  p_material_id uuid,
  p_title text,
  p_tags text[]
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_tags text[];
  v_row public.materials%rowtype;
begin
  if auth.uid() is null or p_user_id is null or auth.uid() <> p_user_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', '请先登录后再修改资料',
      'reason', 'unauthorized'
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

  -- 与 import_material 同口径：去空、去重，并保留首次出现的位置。
  select coalesce(array_agg(tag order by first_ord), '{}'::text[])
  into v_tags
  from (
    select btrim(tag) as tag, min(ord) as first_ord
    from unnest(coalesce(p_tags, '{}'::text[])) with ordinality as t(tag, ord)
    where btrim(tag) <> ''
    group by btrim(tag)
  ) s;

  update public.materials
     set title = v_title,
         tags = v_tags
   where id = p_material_id
     and user_id = auth.uid()
  returning * into v_row;

  -- 归属不匹配与资料不存在返回同一结果，不暴露其他账号的资料是否存在。
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '资料不存在或已被删除',
      'reason', 'material_not_found'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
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

comment on function public.update_material_meta(uuid, uuid, text, text[])
  is '编辑资料标题与标签：校验登录与归属，只更新 title / tags';

revoke all on function public.update_material_meta(
  uuid, uuid, text, text[]
) from public, anon;

grant execute on function public.update_material_meta(
  uuid, uuid, text, text[]
) to authenticated;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.update_material_meta(
--     uuid, uuid, text, text[]
--   );
-- ============================================================
