-- 0011：放宽 questions.type 约束，允许 tfng（判断题）
-- 背景：阶段一 seeds 与前端 QuestionForm 已支持 true/false/not given 判断题，
--       但 0001_init.sql 的 check 约束只允许 single/multiple/fill，导致这类题无法入库。
-- 做法：先 drop 旧约束再 add 新约束，幂等可重复执行。

alter table public.questions
  drop constraint if exists questions_type_check;

alter table public.questions
  add constraint questions_type_check
  check (type in ('single', 'multiple', 'fill', 'tfng'));
