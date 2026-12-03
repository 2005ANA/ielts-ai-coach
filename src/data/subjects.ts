import type { SubjectMeta } from '../types'

export const subjects: SubjectMeta[] = [
  {
    id: 'listening',
    name: '听力',
    nameEn: 'Listening',
    tagline: '4 个 Section · 场景化精听',
    description: '对话、地图、学术讲座三类场景，边听边答，交卷即出分。',
    color: 'blue',
    setCount: 3,
    durationLabel: '30 分钟 / 套',
  },
  {
    id: 'reading',
    name: '阅读',
    nameEn: 'Reading',
    tagline: '学术文章 · 题型全覆盖',
    description: '判断题、填空题与单选题混合训练，练速度也练定位。',
    color: 'emerald',
    setCount: 2,
    durationLabel: '20 分钟 / 篇',
  },
  {
    id: 'writing',
    name: '写作',
    nameEn: 'Writing',
    tagline: 'Task 1 / Task 2 · 分项批改',
    description: '提交作文，获得总分、四项评分与逐句升级建议。',
    color: 'amber',
    setCount: 4,
    durationLabel: '40 分钟 / 篇',
  },
  {
    id: 'speaking',
    name: '口语',
    nameEn: 'Speaking',
    tagline: 'Part 1–3 · 话题演练',
    description: '按话题卡限时作答，模拟 AI 给出流利度与表达反馈。',
    color: 'violet',
    setCount: 13,
    durationLabel: '11–14 分钟',
  },
]

export const subjectMap = Object.fromEntries(
  subjects.map((s) => [s.id, s]),
) as Record<SubjectMeta['id'], SubjectMeta>
