-- 阶段二补充迁移：题库内容字段
-- 背景：0001_init.sql 只存了题干等基础字段，阶段一 QuestionSet 里的
-- titleEn / audio / passage 与 Question.groupHint 没有落库位置。
-- 本迁移补齐这 4 个字段，T05 的 mappers 才能做完整映射。
-- 使用 if not exists，重复执行安全。

alter table public.question_sets
  add column if not exists title_en text,
  add column if not exists audio jsonb,
  add column if not exists passage jsonb;

alter table public.questions
  add column if not exists group_hint text;

comment on column public.question_sets.title_en is '前端 QuestionSet.titleEn';
comment on column public.question_sets.audio is '前端 QuestionSet.audio：{durationSec, sections[]}';
comment on column public.question_sets.passage is '前端 QuestionSet.passage：{title, paragraphs[]}';
comment on column public.questions.group_hint is '前端 Question.groupHint';
