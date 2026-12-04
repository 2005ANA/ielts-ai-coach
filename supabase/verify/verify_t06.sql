-- T06 后台 CSV 导入验收查询
-- 在 Supabase SQL Editor 执行，应返回 1 行：
--   title = t06-sample, subject = listening, questions = 10,
--   duration_min = 10, audio 含 url = audio/l1.mp3

select
  qs.title,
  qs.subject,
  qs.difficulty,
  qs.duration_min,
  qs.audio,
  count(q.id) as questions
from public.question_sets qs
left join public.questions q on q.set_id = qs.id
where qs.title = 't06-sample'
group by qs.id
order by qs.created_at desc
limit 1;

-- 题目明细（应看到 index 1–10，单选/多选有 options，填空无 options）
select q."index", q.type, q.stem, q.options, q.answer, q.tag
from public.question_sets qs
join public.questions q on q.set_id = qs.id
where qs.title = 't06-sample'
order by q."index";
