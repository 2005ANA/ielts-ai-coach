-- T05 验收种子数据：1 个听力题集 + 2 道题
-- 在 Supabase SQL Editor 执行；可重复执行（on conflict do nothing）。
-- 前置：0001_init.sql 已执行；0002_content_fields.sql 已执行。

insert into public.question_sets (
  id, subject, title, title_en, type_label, difficulty,
  duration_min, description, created_by
)
values (
  '11111111-1111-4111-8111-111111111111',
  'listening',
  'T05 测试题集 · 校园咨询',
  'Section 1 · Campus Enquiry',
  '填空',
  'easy',
  10,
  'T05 题库数据层验收用，验证完可删。',
  (select id from public.profiles where display_name = 'test' limit 1)
)
on conflict (id) do nothing;

insert into public.questions (
  id, set_id, "index", grp, group_hint, type,
  stem, options, answer, explanation, tag
)
values
  (
    '22222222-2222-4222-8222-222222222221',
    '11111111-1111-4111-8111-111111111111',
    1,
    'Questions 1–2',
    'Write ONE WORD ONLY',
    'fill',
    'The library opens at ___ a.m. on weekdays.',
    '[]'::jsonb,
    '"8"'::jsonb,
    '原文：The library is open from 8 a.m. to 9 p.m. on weekdays.',
    '细节填空'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111',
    2,
    'Questions 1–2',
    'Write ONE WORD ONLY',
    'fill',
    'Students can borrow up to ___ books at a time.',
    '[]'::jsonb,
    '"6"'::jsonb,
    '原文：You can borrow up to six books at a time.',
    '细节填空'
  )
on conflict (set_id, "index") do nothing;

-- 验证插入结果
select qs.title, count(q.id) as question_count
from public.question_sets qs
left join public.questions q on q.set_id = qs.id
where qs.id = '11111111-1111-4111-8111-111111111111'
group by qs.title;
