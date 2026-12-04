-- T07 验收：查看最新一条交卷记录
-- 期望：user_id 对应当前登录用户，score/total/accuracy 与页面一致，
-- answers 是 [{questionId, yourAnswer, correct}] 数组。

select
  a.id,
  p.email as user_email,
  a.subject,
  qs.title as set_title,
  a.score,
  a.total,
  a.accuracy,
  a.duration_sec,
  a.answers,
  a.finished_at
from public.attempts a
join public.profiles p on p.id = a.user_id
join public.question_sets qs on qs.id = a.set_id
order by a.finished_at desc
limit 1;
