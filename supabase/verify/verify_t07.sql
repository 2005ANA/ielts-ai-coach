-- T07 验收：查看最新一条交卷记录
-- 期望：user 对应当前登录用户，score/total/accuracy 与页面一致，
-- answers 是 [{questionId, yourAnswer, correct}] 数组。
-- 注意：email 存在 auth.users，profiles 表只有 display_name / role / created_at。

select
  a.id,
  p.display_name as user_display_name,
  u.email as user_email,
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
left join auth.users u on u.id = a.user_id
join public.question_sets qs on qs.id = a.set_id
order by a.finished_at desc
limit 1;
