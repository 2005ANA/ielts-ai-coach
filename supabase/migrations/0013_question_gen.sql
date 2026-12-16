-- ============================================================
-- 0013_question_gen.sql
-- 「错题→同类题」第一阶段：
-- 1. question_sets 增加可空列 source，区分 CSV / seed / AI 练习生成题；
-- 2. ai_usage 的 kind 放宽，新增 question_gen（出题额度记账）；
-- 3. 新增 security definer RPC create_ai_question_set，供已登录学生落库
--    自己生成的阅读题集，不放宽现有 question_sets / questions RLS。
-- 只加列、改约束、加函数；不改既有迁移（尤其 0004）。
-- 重复执行安全。
-- 回滚：见文件末尾注释。
-- ============================================================

alter table public.question_sets
  add column if not exists source text;

alter table public.question_sets drop constraint if exists question_sets_source_valid;

alter table public.question_sets add constraint question_sets_source_valid
  check (source is null or source in ('csv', 'seed', 'ai_practice'));

comment on column public.question_sets.source is
  '题集来源：csv / seed / ai_practice；旧数据为 null';

-- ai_usage kind 增加 question_gen，与写作/口语/规划共用每日额度池。
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;

alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('writing', 'speaking', 'planning', 'question_gen'));

comment on column public.ai_usage.kind is
  'AI 调用类型：writing / speaking / planning / question_gen，四处共用每日额度';

-- 原子落库：先校验全部输入，再在同一事务内写题集与题目；
-- 任一题目写入失败整体回滚，不留空题集。
-- 权限：只允许已登录用户（authenticated）调用，且 auth.uid() 必须等于 p_user_id，
-- 不信任客户端传入的 user_id。created_by 固定为 auth.uid()。
create or replace function public.create_ai_question_set(
  p_user_id uuid,
  p_title text,
  p_description text,
  p_difficulty text,
  p_duration_min int,
  p_tag text,
  p_passage jsonb,
  p_questions jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_difficulty text := nullif(btrim(coalesce(p_difficulty, '')), '');
  v_duration int := coalesce(p_duration_min, 20);
  v_tag text := btrim(coalesce(p_tag, ''));
  v_passage jsonb;
  v_count int;
  v_item jsonb;
  v_para jsonb;
  v_idx int := 0;
  v_q_type text;
  v_stem text;
  v_explanation text;
  v_answer jsonb;
  v_options jsonb;
  v_opt jsonb;
  v_label text;
  v_labels text[];
  v_item_tag text;
  v_q_tag text;
  v_set_id uuid;
  v_question_id uuid;
  v_question_ids uuid[] := '{}'::uuid[];
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', '请先登录后再生成同类题',
      'reason', 'unauthorized'
    );
  end if;

  -- 用户级事务锁：与 import_material 一致，避免同用户并发写入互相干扰。
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));

  if char_length(v_title) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题集标题不能为空',
      'reason', 'invalid_title'
    );
  end if;

  if char_length(v_title) > 200 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题集标题不能超过 200 字',
      'reason', 'invalid_title'
    );
  end if;

  if char_length(v_description) > 1000 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题集说明不能超过 1000 字',
      'reason', 'invalid_description'
    );
  end if;

  if v_difficulty is not null and v_difficulty not in ('easy', 'medium', 'hard') then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '难度取值不合法',
      'reason', 'invalid_difficulty'
    );
  end if;

  if v_duration < 1 or v_duration > 180 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '建议时长不合法',
      'reason', 'invalid_duration'
    );
  end if;

  if v_tag = '' or char_length(v_tag) > 60 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题型标签不合法',
      'reason', 'invalid_tag'
    );
  end if;

  -- 原文可空；有原文时必须符合前端 passage 结构 {title, paragraphs[]}。
  if p_passage is not null and jsonb_typeof(p_passage) <> 'null' then
    if jsonb_typeof(p_passage) <> 'object' then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '阅读原文格式不合法',
        'reason', 'invalid_passage'
      );
    end if;
    if p_passage->'title' is null
      or jsonb_typeof(p_passage->'title') <> 'string'
      or btrim(p_passage->>'title') = ''
    then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '阅读原文标题不合法',
        'reason', 'invalid_passage'
      );
    end if;
    if p_passage->'paragraphs' is null
      or jsonb_typeof(p_passage->'paragraphs') <> 'array'
      or jsonb_array_length(p_passage->'paragraphs') = 0
    then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '阅读原文段落不合法',
        'reason', 'invalid_passage'
      );
    end if;
    for v_para in select value from jsonb_array_elements(p_passage->'paragraphs') loop
      if v_para is null
        or jsonb_typeof(v_para) <> 'object'
        or v_para->'id' is null
        or jsonb_typeof(v_para->'id') <> 'string'
        or btrim(v_para->>'id') = ''
        or v_para->'heading' is null
        or jsonb_typeof(v_para->'heading') <> 'string'
        or v_para->'text' is null
        or jsonb_typeof(v_para->'text') <> 'string'
        or btrim(v_para->>'text') = ''
      then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '阅读原文段落格式不合法',
          'reason', 'invalid_passage'
        );
      end if;
    end loop;
    v_passage := p_passage;
  else
    v_passage := null;
  end if;

  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题目列表格式不合法',
      'reason', 'invalid_questions'
    );
  end if;

  v_count := jsonb_array_length(p_questions);
  if v_count < 1 or v_count > 20 then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '题目数量需在 1 到 20 之间',
      'reason', 'invalid_question_count'
    );
  end if;

  -- 先校验全部题目，再写库；任何一题不合法都不落库。
  for v_item in select value from jsonb_array_elements(p_questions) loop
    if v_item is null or jsonb_typeof(v_item) <> 'object' then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '题目格式不合法',
        'reason', 'invalid_question'
      );
    end if;

    v_q_type := lower(btrim(coalesce(v_item->>'type', '')));
    if v_q_type not in ('single', 'multiple', 'fill') then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '题目类型不合法',
        'reason', 'invalid_question_type'
      );
    end if;

    if v_item->'stem' is null or jsonb_typeof(v_item->'stem') <> 'string' then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '题干不能为空',
        'reason', 'invalid_stem'
      );
    end if;
    v_stem := btrim(v_item->>'stem');
    if char_length(v_stem) = 0 or char_length(v_stem) > 2000 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '题干长度不合法',
        'reason', 'invalid_stem'
      );
    end if;

    if v_item->'explanation' is null
      or jsonb_typeof(v_item->'explanation') <> 'string'
    then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '每题必须提供解析',
        'reason', 'invalid_explanation'
      );
    end if;
    v_explanation := btrim(v_item->>'explanation');
    if char_length(v_explanation) = 0 or char_length(v_explanation) > 4000 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '解析长度不合法',
        'reason', 'invalid_explanation'
      );
    end if;

    v_answer := v_item->'answer';
    if v_answer is null or jsonb_typeof(v_answer) not in ('string', 'array') then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '答案必须是字符串或字符串数组',
        'reason', 'invalid_answer'
      );
    end if;

    if jsonb_typeof(v_answer) = 'string' then
      if btrim(v_answer #>> '{}') = '' then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '答案不能为空',
          'reason', 'invalid_answer'
        );
      end if;
    else
      if jsonb_array_length(v_answer) < 1 or jsonb_array_length(v_answer) > 10 then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '答案数组长度不合法',
          'reason', 'invalid_answer'
        );
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_answer) as e
        where jsonb_typeof(e) <> 'string'
          or btrim(e #>> '{}') = ''
      ) then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '答案数组必须全部是非空字符串',
          'reason', 'invalid_answer'
        );
      end if;
    end if;

    v_options := v_item->'options';

    if v_q_type = 'fill' then
      -- 填空题不允许带选项：options 必须是 null/缺省/空数组。
      if v_options is not null and jsonb_typeof(v_options) <> 'null' then
        if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) <> 0 then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '填空题不应包含选项',
            'reason', 'invalid_options'
          );
        end if;
      end if;
    else
      if v_options is null or jsonb_typeof(v_options) <> 'array' then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '选择题必须提供选项',
          'reason', 'invalid_options'
        );
      end if;
      if jsonb_array_length(v_options) < 2 or jsonb_array_length(v_options) > 10 then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_input',
          'message', '选项数量需在 2 到 10 之间',
          'reason', 'invalid_options'
        );
      end if;

      v_labels := '{}'::text[];
      for v_opt in select value from jsonb_array_elements(v_options) loop
        if v_opt is null
          or jsonb_typeof(v_opt) <> 'object'
          or v_opt->'label' is null
          or jsonb_typeof(v_opt->'label') <> 'string'
          or v_opt->'text' is null
          or jsonb_typeof(v_opt->'text') <> 'string'
        then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '选项格式不合法',
            'reason', 'invalid_options'
          );
        end if;
        v_label := btrim(v_opt->>'label');
        if v_label = '' or char_length(v_label) > 12 then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '选项标号不合法',
            'reason', 'invalid_options'
          );
        end if;
        if btrim(v_opt->>'text') = '' then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '选项内容不能为空',
            'reason', 'invalid_options'
          );
        end if;
        if v_label = any(v_labels) then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '选项标号不能重复',
            'reason', 'invalid_options'
          );
        end if;
        v_labels := array_append(v_labels, v_label);
      end loop;

      if v_q_type = 'single' then
        if jsonb_typeof(v_answer) <> 'string'
          or not (btrim(v_answer #>> '{}') = any(v_labels))
        then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '单选题答案必须是某个选项标号',
            'reason', 'invalid_answer'
          );
        end if;
      else
        -- multiple：答案是字符串数组，且每个元素都能对应到选项标号。
        if jsonb_typeof(v_answer) <> 'array' then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '多选题答案必须是字符串数组',
            'reason', 'invalid_answer'
          );
        end if;
        if exists (
          select 1
          from jsonb_array_elements(v_answer) as e
          where not (btrim(e #>> '{}') = any(v_labels))
        ) then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_input',
            'message', '多选题答案必须对应选项标号',
            'reason', 'invalid_answer'
          );
        end if;
      end if;
    end if;

    if v_item->'tag' is not null and jsonb_typeof(v_item->'tag') = 'string' then
      v_item_tag := btrim(v_item->>'tag');
    else
      v_item_tag := '';
    end if;
    v_q_tag := case when v_tag <> '' then v_tag else v_item_tag end;
    if v_q_tag = '' or char_length(v_q_tag) > 60 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_input',
        'message', '题目题型标签不合法',
        'reason', 'invalid_tag'
      );
    end if;
  end loop;

  -- 事务性子事务：题集或任一题目写入失败，整个子事务回滚，不留空题集。
  begin
    insert into public.question_sets (
      subject,
      title,
      type_label,
      difficulty,
      duration_min,
      description,
      created_by,
      passage,
      source
    )
    values (
      'reading',
      v_title,
      '单选',
      coalesce(v_difficulty, 'medium'),
      v_duration,
      nullif(v_description, ''),
      auth.uid(),
      v_passage,
      'ai_practice'
    )
    returning id into v_set_id;

    v_idx := 0;
    for v_item in select value from jsonb_array_elements(p_questions) loop
      v_idx := v_idx + 1;
      v_options := v_item->'options';
      if v_options is null or jsonb_typeof(v_options) = 'null' then
        v_options := null;
      end if;
      v_q_tag := v_tag;
      insert into public.questions (
        set_id,
        "index",
        grp,
        group_hint,
        type,
        stem,
        options,
        answer,
        explanation,
        tag
      )
      values (
        v_set_id,
        v_idx,
        null,
        null,
        lower(btrim(v_item->>'type')),
        btrim(v_item->>'stem'),
        v_options,
        v_item->'answer',
        btrim(v_item->>'explanation'),
        v_q_tag
      )
      returning id into v_question_id;
      v_question_ids := array_append(v_question_ids, v_question_id);
    end loop;
  exception when others then
    raise warning 'create_ai_question_set 写入失败：%', sqlerrm;
    return jsonb_build_object(
      'ok', false,
      'error', 'upstream_error',
      'message', '保存生成题集失败，请稍后重试',
      'reason', 'save_failed'
    );
  end;

  return jsonb_build_object(
    'ok', true,
    'setId', v_set_id,
    'questionIds', to_jsonb(v_question_ids),
    'questionCount', v_idx
  );
end;
$$;

revoke all on function public.create_ai_question_set(
  uuid, text, text, text, int, text, jsonb, jsonb
) from public, anon;

grant execute on function public.create_ai_question_set(
  uuid, text, text, text, int, text, jsonb, jsonb
) to authenticated;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.create_ai_question_set(
--     uuid, text, text, text, int, text, jsonb, jsonb
--   );
--   delete from public.ai_usage where kind = 'question_gen';
--   alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
--   alter table public.ai_usage add constraint ai_usage_kind_check
--     check (kind in ('writing', 'speaking', 'planning'));
--   comment on column public.ai_usage.kind is
--     'AI 调用类型：writing / speaking / planning，三处共用每日额度';
--   alter table public.question_sets drop constraint if exists question_sets_source_valid;
--   alter table public.question_sets drop column if exists source;
-- 注：drop column 会一并删除 source 列上的约束，显式写 drop constraint 便于单独回滚。
-- ============================================================
