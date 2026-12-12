-- ============================================================
-- 0008_vocab_entries.sql
-- 第二幕 F15（票 04）：词库表、RLS、词条数 RPC 与 CSV 原子导入函数。
--
-- 依赖 0007_materials.sql（materials 表与 import_material）。
-- 只新增对象，不改既有表；重复执行安全。
--
-- 口径与前端 src/lib/vocabCsv.ts 对齐：
--   - 单份正文上限 50000 字，CSV 数据行上限 5000 行；
--   - term 200 字、translation 1000 字、example 2000 字、tag 100 字；
--   - 规范化：去首尾空白 → 连续空白合并为一个空格 → 英文小写；
--     中文与连字符（state-of-the-art）保持不变；
--   - 同一文件内同一规范化 term 保留最后一条；
--   - inserted = 去重后唯一 term 数 − 已存在数，updated = 已存在数。
--
-- 回滚：见文件末尾注释。
-- ============================================================

create table if not exists public.vocab_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_material_id uuid not null references public.materials(id) on delete cascade,
  term text not null,
  normalized_term text not null,
  translation text not null default '',
  example text not null default '',
  tag text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vocab_entries_term_length check (char_length(term) between 1 and 200),
  constraint vocab_entries_normalized_length check (char_length(normalized_term) between 1 and 200),
  constraint vocab_entries_translation_length check (char_length(translation) <= 1000),
  constraint vocab_entries_example_length check (char_length(example) <= 2000),
  constraint vocab_entries_tag_length check (char_length(tag) <= 100),
  constraint vocab_entries_user_term_unique unique (user_id, normalized_term)
);

comment on table public.vocab_entries is '词库：每个用户按规范化 term 唯一；来源是 vocab 类型的资料行';
comment on column public.vocab_entries.term is '导入时的原始 term（去首尾空白后）';
comment on column public.vocab_entries.normalized_term is '去首尾空白、合并连续空白、转小写后的 term；中文与连字符不拆';
comment on column public.vocab_entries.source_material_id is '来源资料；删除资料时级联删除词条';

create index if not exists vocab_entries_user_source_idx
  on public.vocab_entries (user_id, source_material_id);

-- 与 materials / study_goals 共用 touch_updated_at。
drop trigger if exists vocab_entries_touch_updated_at on public.vocab_entries;
create trigger vocab_entries_touch_updated_at
  before update on public.vocab_entries
  for each row execute function public.touch_updated_at();

-- RLS：本人只读；写入只走 import_vocab_csv，不开放直写策略。
alter table public.vocab_entries enable row level security;

drop policy if exists vocab_entries_own_read on public.vocab_entries;
create policy vocab_entries_own_read on public.vocab_entries
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists vocab_entries_own_insert on public.vocab_entries;
drop policy if exists vocab_entries_own_update on public.vocab_entries;
drop policy if exists vocab_entries_own_delete on public.vocab_entries;

-- 列表页一次拿全量来源词条数，避免每行一次查询。
-- security definer + 内部 auth.uid() 校验；未登录调用直接返回空集。
create or replace function public.list_vocab_entry_counts(p_user_id uuid)
returns table (material_id uuid, entry_count bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return;
  end if;

  return query
  select m.id as material_id, count(v.id) as entry_count
  from public.materials m
  left join public.vocab_entries v
    on v.source_material_id = m.id and v.user_id = m.user_id
  where m.user_id = auth.uid()
    and m.type = 'vocab'
  group by m.id;
end;
$$;

revoke all on function public.list_vocab_entry_counts(uuid) from public, anon;
grant execute on function public.list_vocab_entry_counts(uuid) to authenticated;

-- 原子导入：加锁 → 校验 → 查重 → 解析 CSV → 份数上限 → 资料落库 → 词条 upsert。
-- 错误优先级（与前端 parseVocabCsv 一致）：
--   unauthorized → not_utf8 → empty_content → content_too_long →
--   invalid_title → title_too_long → invalid_hash → duplicate_content →
--   csv_missing_header → csv_missing_term → csv_too_many_rows → csv_empty →
--   csv_row_invalid → quota_exceeded。
create or replace function public.import_vocab_csv(
  p_user_id uuid,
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
  -- 与前端 trim / 空白合并口径一致：ASCII 空白 + NBSP + 全角空格 + BOM。
  v_space_chars constant text := E' \t\n\r\f' || chr(11) || chr(160) || chr(12288) || chr(65279);
  -- 显式字符类：用 chr() 拼出，避免依赖正则转义在方括号表达式里的解析行为。
  v_space_class constant text := '['
    || chr(32) || chr(9) || chr(10) || chr(13) || chr(12) || chr(11)
    || chr(160) || chr(12288) || chr(65279) || ']';
  v_title text := btrim(coalesce(p_title, ''));
  -- 与 0007 / 前端 normalizeMaterialText 对齐：去开头 BOM → CRLF/CR 统一为 LF
  -- → 去掉首尾常见空白。
  v_content text := regexp_replace(
    regexp_replace(
      regexp_replace(coalesce(p_content, ''), '^' || chr(65279), ''),
      '\r\n?', E'\n', 'g'
    ),
    '^' || v_space_class || '+|' || v_space_class || '+$',
    '', 'g'
  );
  v_char_count int;
  v_tags text[];
  v_same_title int := 0;
  v_material_count int := 0;
  v_material_row public.materials%rowtype;

  -- CSV 解析状态。
  v_chars text[];
  v_chars_len int;
  v_i int := 1;
  v_ch text;
  v_line int := 1;
  v_record_line int := 1;
  v_started boolean := false;
  v_special boolean := false;
  v_in_quotes boolean := false;
  v_field text := '';
  v_fields text[] := '{}';
  v_records jsonb[] := '{}';
  v_record jsonb;
  v_record_fields text[];
  v_unterminated boolean;
  v_rec_idx int;

  -- 表头映射与逐行校验。
  v_header text[];
  v_header_line int := 0;
  v_term_idx int;
  v_translation_idx int;
  v_example_idx int;
  v_tag_idx int;
  v_h int;
  v_key text;
  v_data_rows int := 0;
  v_row_line int;
  v_row_error text;

  -- 有效数据行与去重结果（同一 normalized_term 保留最后一条）。
  v_terms text[] := '{}';
  v_norms text[] := '{}';
  v_translations text[] := '{}';
  v_examples text[] := '{}';
  v_row_tags text[] := '{}';
  v_u_terms text[] := '{}';
  v_u_norms text[] := '{}';
  v_u_translations text[] := '{}';
  v_u_examples text[] := '{}';
  v_u_tags text[] := '{}';
  v_pos int;
  v_unique_count int := 0;
  v_updated int := 0;
  v_inserted int := 0;
  v_idx int;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', '请先登录后再导入资料',
      'reason', 'unauthorized'
    );
  end if;

  -- 用户级事务锁：必须在查重、份数统计与写入之前。
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  v_char_count := char_length(v_content);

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

  -- ---------- 第一遍：按字符扫描，产出记录（fields / 起始行号 / 是否含分隔符或引号） ----------
  -- 末尾补一个换行，保证最后一条记录在循环内收尾；纯空白行由第二遍跳过。
  v_chars := string_to_array(v_content || E'\n', null);
  v_chars_len := coalesce(array_length(v_chars, 1), 0);

  while v_i <= v_chars_len loop
    v_ch := v_chars[v_i];

    if not v_started then
      v_started := true;
      v_record_line := v_line;
    end if;

    if v_in_quotes then
      if v_ch = '"' then
        if v_chars[v_i + 1] = '"' then
          -- 引号转义："" 还原为一个 "。
          v_field := v_field || '"';
          v_i := v_i + 2;
          continue;
        end if;
        v_in_quotes := false;
        v_i := v_i + 1;
        continue;
      end if;

      if v_ch = E'\n' then
        v_line := v_line + 1;
      end if;
      -- 单字段护栏：超过 8000 字节不再拼接，仍能判定「超长」，
      -- 避免恶意长字段把 PL/pgSQL 字符串拼接拖成平方级。
      if octet_length(v_field) < 8000 then
        v_field := v_field || v_ch;
      end if;
      v_i := v_i + 1;
      continue;
    end if;

    if v_ch = '"' then
      v_in_quotes := true;
      v_special := true;
      v_i := v_i + 1;
      continue;
    end if;

    if v_ch = ',' then
      v_fields := array_append(v_fields, v_field);
      v_field := '';
      v_special := true;
      v_i := v_i + 1;
      continue;
    end if;

    if v_ch = E'\n' then
      v_records := array_append(
        v_records,
        jsonb_build_object(
          'line', v_record_line,
          'fields', to_jsonb(array_append(v_fields, v_field)),
          'special', v_special,
          'unterminated', false
        )
      );
      v_fields := '{}';
      v_field := '';
      v_started := false;
      v_special := false;
      v_line := v_line + 1;
      v_i := v_i + 1;
      continue;
    end if;

    if octet_length(v_field) < 8000 then
      v_field := v_field || v_ch;
    end if;
    v_i := v_i + 1;
  end loop;

  -- 没有结尾换行时收尾；引号未闭合也要保留记录，交给优先级判断。
  if v_started then
    v_records := array_append(
      v_records,
      jsonb_build_object(
        'line', v_record_line,
        'fields', to_jsonb(array_append(v_fields, v_field)),
        'special', v_special,
        'unterminated', v_in_quotes
      )
    );
  end if;

  -- ---------- 第二遍：识别表头、逐行校验并暂存 ----------
  v_row_error := null;

  for v_rec_idx in 1..coalesce(array_length(v_records, 1), 0) loop
    v_record := v_records[v_rec_idx];
    v_record_fields := array(
      select jsonb_array_elements_text(v_record -> 'fields')
    );
    v_special := (v_record ->> 'special')::boolean;
    v_unterminated := (v_record ->> 'unterminated')::boolean;
    v_row_line := (v_record ->> 'line')::int;

    -- 完全空白行：没有逗号 / 引号，且只有一个空白字段。跳过且不计数。
    if not v_special
      and cardinality(v_record_fields) = 1
      and btrim(v_record_fields[1], v_space_chars) = '' then
      continue;
    end if;

    if v_header is null then
      if v_unterminated then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', format('第 %s 行：表头引号未闭合，无法识别列名', v_row_line),
          'reason', 'csv_missing_header'
        );
      end if;

      v_header := v_record_fields;
      v_header_line := v_row_line;

      for v_h in 1..cardinality(v_header) loop
        v_key := lower(btrim(v_header[v_h], v_space_chars));
        if v_key = 'term' and v_term_idx is null then
          v_term_idx := v_h;
        elsif v_key = 'translation' and v_translation_idx is null then
          v_translation_idx := v_h;
        elsif v_key = 'example' and v_example_idx is null then
          v_example_idx := v_h;
        elsif v_key = 'tag' and v_tag_idx is null then
          v_tag_idx := v_h;
        end if;
      end loop;

      if v_term_idx is null then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', format('第 %s 行：表头缺少 term 列（至少需要 term，可选 translation / example / tag）', v_header_line),
          'reason', 'csv_missing_term'
        );
      end if;

      continue;
    end if;

    v_data_rows := v_data_rows + 1;

    if v_row_error is null and v_unterminated then
      v_row_error := format('第 %s 行：引号未闭合', v_row_line);
    end if;

    -- 出错后不再暂存后续行，但仍继续计数，保证「行数超限」优先报出。
    if v_row_error is not null then
      continue;
    end if;

    declare
      v_term text := btrim(coalesce(v_record_fields[v_term_idx], ''), v_space_chars);
      v_translation text := case
        when v_translation_idx is null then ''
        else btrim(coalesce(v_record_fields[v_translation_idx], ''), v_space_chars)
      end;
      v_example text := case
        when v_example_idx is null then ''
        else btrim(coalesce(v_record_fields[v_example_idx], ''), v_space_chars)
      end;
      v_row_tag text := case
        when v_tag_idx is null then ''
        else btrim(coalesce(v_record_fields[v_tag_idx], ''), v_space_chars)
      end;
      v_norm text;
    begin
      if v_term = '' then
        v_row_error := format('第 %s 行：term 不能为空', v_row_line);
      elsif char_length(v_term) > 200 then
        v_row_error := format('第 %s 行：term 超过 200 字', v_row_line);
      elsif char_length(v_translation) > 1000 then
        v_row_error := format('第 %s 行：translation 超过 1000 字', v_row_line);
      elsif char_length(v_example) > 2000 then
        v_row_error := format('第 %s 行：example 超过 2000 字', v_row_line);
      elsif char_length(v_row_tag) > 100 then
        v_row_error := format('第 %s 行：tag 超过 100 字', v_row_line);
      end if;

      if v_row_error is null then
        v_norm := lower(regexp_replace(v_term, v_space_class || '+', ' ', 'g'));
        v_terms := array_append(v_terms, v_term);
        v_norms := array_append(v_norms, v_norm);
        v_translations := array_append(v_translations, v_translation);
        v_examples := array_append(v_examples, v_example);
        v_row_tags := array_append(v_row_tags, v_row_tag);
      end if;
    end;
  end loop;

  if v_header is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', 'CSV 缺少表头：第一行必须是列名，且至少包含 term',
      'reason', 'csv_missing_header'
    );
  end if;

  if v_data_rows > 5000 then
    return jsonb_build_object(
      'ok', false,
      'error', 'limit_exceeded',
      'message', format('CSV 共 %s 行数据，超过单份 5000 行上限', v_data_rows),
      'reason', 'csv_too_many_rows'
    );
  end if;

  if v_data_rows = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', 'CSV 没有数据行，表头下方至少需要一行词条',
      'reason', 'csv_empty'
    );
  end if;

  if v_row_error is not null then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', v_row_error,
      'reason', 'csv_row_invalid'
    );
  end if;

  -- ---------- 去重：同一 normalized_term 保留最后一条，位置沿用首次出现 ----------
  for v_idx in 1..coalesce(array_length(v_norms, 1), 0) loop
    v_pos := array_position(v_u_norms, v_norms[v_idx]);
    if v_pos is null then
      v_u_norms := array_append(v_u_norms, v_norms[v_idx]);
      v_u_terms := array_append(v_u_terms, v_terms[v_idx]);
      v_u_translations := array_append(v_u_translations, v_translations[v_idx]);
      v_u_examples := array_append(v_u_examples, v_examples[v_idx]);
      v_u_tags := array_append(v_u_tags, v_row_tags[v_idx]);
    else
      v_u_terms[v_pos] := v_terms[v_idx];
      v_u_translations[v_pos] := v_translations[v_idx];
      v_u_examples[v_pos] := v_examples[v_idx];
      v_u_tags[v_pos] := v_row_tags[v_idx];
    end if;
  end loop;

  v_unique_count := coalesce(array_length(v_u_norms, 1), 0);
  if v_unique_count = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', 'CSV 没有数据行，表头下方至少需要一行词条',
      'reason', 'csv_empty'
    );
  end if;

  -- CSV 通过校验后再看份数上限；词表资料同样计入 100 份。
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

  -- inserted = 去重后唯一 term 数 − 已存在数；updated = 已存在数。
  select count(*) into v_updated
  from public.vocab_entries
  where user_id = p_user_id
    and normalized_term = any(v_u_norms);

  v_inserted := v_unique_count - v_updated;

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
    auth.uid(), 'vocab', v_title, v_tags, v_content, p_content_hash, v_char_count
  )
  returning * into v_material_row;

  for v_idx in 1..v_unique_count loop
    insert into public.vocab_entries (
      user_id, source_material_id, term, normalized_term, translation, example, tag
    )
    values (
      auth.uid(), v_material_row.id, v_u_terms[v_idx], v_u_norms[v_idx],
      v_u_translations[v_idx], v_u_examples[v_idx], v_u_tags[v_idx]
    )
    on conflict (user_id, normalized_term) do update
    set term = excluded.term,
        translation = excluded.translation,
        example = excluded.example,
        tag = excluded.tag,
        source_material_id = excluded.source_material_id;
  end loop;

  return jsonb_build_object(
    'ok', true,
    -- 必须是布尔值，与 MaterialImportResult.sameTitle 保持一致。
    'sameTitle', (v_same_title > 0),
    'material', jsonb_build_object(
      'id', v_material_row.id,
      'user_id', v_material_row.user_id,
      'type', v_material_row.type,
      'title', v_material_row.title,
      'tags', to_jsonb(v_material_row.tags),
      'char_count', v_material_row.char_count,
      'created_at', v_material_row.created_at,
      'updated_at', v_material_row.updated_at
    ),
    'vocab', jsonb_build_object(
      'inserted', v_inserted,
      'updated', v_updated,
      'total', v_unique_count
    )
  );
end;
$$;

revoke all on function public.import_vocab_csv(
  uuid, text, text[], text, text
) from public, anon;

grant execute on function public.import_vocab_csv(
  uuid, text, text[], text, text
) to authenticated;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.import_vocab_csv(
--     uuid, text, text[], text, text
--   );
--   drop function if exists public.list_vocab_entry_counts(uuid);
--   drop table if exists public.vocab_entries;
-- 注：drop table 会一并删除索引、策略、约束与触发器。
-- ============================================================
