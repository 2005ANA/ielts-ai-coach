/**
 * 把 src/data/seeds 里的四科样例题导入 Supabase 题库。
 *
 * 用法：
 *   node scripts/seed-library.mjs > /tmp/ielts-seed.sql
 *   supabase db query --remote --yes -f /tmp/ielts-seed.sql
 *
 * 设计要点：
 * - 每套题/每道题的 UUID 由原始 id 确定性派生，重复执行用 ON CONFLICT DO UPDATE 刷新，不产生重复数据。
 * - tfng（判断题）原样保留，选项由前端 QuestionForm 硬编码，导入时 options 留空。
 * - writing / speaking 以 question_sets + questions 承载，字段映射与 src/lib/mappers.ts 保持一致。
 */
import { build } from 'esbuild'
import { createHash } from 'node:crypto'

// 用 esbuild 打包 seeds（type import 会被擦除），再通过 data URL 动态导入拿到数据。
const bundle = await build({
  stdin: {
    contents: `
      export { listeningSets } from './src/data/seeds/listening'
      export { readingSets } from './src/data/seeds/reading'
      export { speakingTopics } from './src/data/seeds/speaking'
      export { writingPrompts } from './src/data/seeds/writing'
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
})
const code = bundle.outputFiles[0].text
const seed = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

const uuid = (key) => {
  const h = createHash('sha256').update('ielts-seed:' + key).digest('hex').slice(0, 32)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
const txt = (v) => "'" + String(v ?? '').replace(/'/g, "''") + "'"
const jsonb = (v) => (v === undefined || v === null ? 'null' : `${txt(JSON.stringify(v))}::jsonb`)
const numOr = (v, fallback) => (typeof v === 'number' ? v : fallback)

const sets = []
const questions = []

// 听力 / 阅读：QuestionSet[]（含文章、音频、题目）
for (const s of [...seed.listeningSets, ...seed.readingSets]) {
  sets.push({
    id: uuid('set:' + s.id),
    subject: s.subject,
    title: s.title,
    title_en: s.titleEn,
    type_label: s.typeLabel,
    difficulty: s.difficulty,
    duration_min: s.durationMin,
    description: s.description,
    audio: s.audio,
    passage: s.passage,
  })
  for (const q of s.questions ?? []) {
    questions.push({
      id: uuid('q:' + s.id + ':' + q.index),
      set_id: uuid('set:' + s.id),
      index: q.index,
      grp: q.group,
      group_hint: q.groupHint,
      type: q.type,
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation,
      tag: q.tag,
    })
  }
}

// 写作：WritingTaskPrompt[]（题目正文放 description，task 放 type_label 供 mapper 解析）
for (const p of seed.writingPrompts) {
  const task = p.task === 'task1' ? 'Task 1' : 'Task 2'
  sets.push({
    id: uuid('set:' + p.id),
    subject: 'writing',
    title: p.title,
    title_en: null,
    type_label: task,
    difficulty: 'medium',
    duration_min: p.durationMin,
    description: p.prompt,
    audio: null,
    passage: null,
  })
  questions.push({
    id: uuid('q:' + p.id + ':1'),
    set_id: uuid('set:' + p.id),
    index: 1,
    grp: null,
    group_hint: null,
    type: 'fill',
    stem: p.prompt,
    options: null,
    answer: '',
    explanation: p.chartHint ?? '',
    tag: '写作',
  })
}

// 口语：SpeakingTopic[]（每个问题作为一道题的 stem）
for (const t of seed.speakingTopics) {
  sets.push({
    id: uuid('set:' + t.id),
    subject: 'speaking',
    title: t.title,
    title_en: t.titleEn,
    type_label: 'Part ' + t.part,
    difficulty: 'medium',
    duration_min: Math.round((numOr(t.prepSec, 0) + numOr(t.speakSec, 60)) / 60),
    description: t.titleEn,
    audio: null,
    passage: null,
  })
  // Part 1/3 题目在 questions，Part 2 的 cue card 提示点在 cueCard。
  const source = (t.questions ?? []).length ? t.questions : (t.cueCard ?? [])
  const stems = source.filter((q) => typeof q === 'string' && q.trim())
  stems.forEach((stem, i) => {
    questions.push({
      id: uuid('q:' + t.id + ':' + (i + 1)),
      set_id: uuid('set:' + t.id),
      index: i + 1,
      grp: null,
      group_hint: null,
      type: 'fill',
      stem,
      options: null,
      answer: '',
      explanation: '',
      tag: '口语',
    })
  })
}

const setValues = sets
  .map(
    (s) =>
      `(${txt(s.id)},${txt(s.subject)},${txt(s.title)},${txt(s.title_en)},${txt(s.type_label)},${txt(s.difficulty)},${numOr(s.duration_min, 20)},${txt(s.description)},${jsonb(s.audio)},${jsonb(s.passage)})`,
  )
  .join(',\n  ')

const questionValues = questions
  .map(
    (q) =>
      `(${txt(q.id)},${txt(q.set_id)},${numOr(q.index, 1)},${txt(q.grp)},${txt(q.group_hint)},${txt(q.type)},${txt(q.stem)},${jsonb(q.options)},${jsonb(q.answer)},${txt(q.explanation)},${txt(q.tag)})`,
  )
  .join(',\n  ')

const counts = sets.reduce((m, s) => ((m[s.subject] = (m[s.subject] || 0) + 1), m), {})
const qCounts = questions.reduce((m, q) => {
  const s = sets.find((x) => x.id === q.set_id)
  if (s) m[s.subject] = (m[s.subject] || 0) + 1
  return m
}, {})

console.log('-- 自动生成，勿手改。来源：node scripts/seed-library.mjs')
console.log(`-- 题集：${JSON.stringify(counts)}  题目：${JSON.stringify(qCounts)}`)
console.log('begin;')
console.log(`
insert into public.question_sets
  (id, subject, title, title_en, type_label, difficulty, duration_min, description, audio, passage)
values
  ${setValues}
on conflict (id) do update set
  title = excluded.title, title_en = excluded.title_en, type_label = excluded.type_label,
  difficulty = excluded.difficulty, duration_min = excluded.duration_min,
  description = excluded.description, audio = excluded.audio, passage = excluded.passage;`)
console.log(`
insert into public.questions
  (id, set_id, "index", grp, group_hint, type, stem, options, answer, explanation, tag)
values
  ${questionValues}
on conflict (id) do update set
  "index" = excluded."index", grp = excluded.grp, group_hint = excluded.group_hint,
  type = excluded.type, stem = excluded.stem, options = excluded.options,
  answer = excluded.answer, explanation = excluded.explanation, tag = excluded.tag;`)
console.log('commit;')
