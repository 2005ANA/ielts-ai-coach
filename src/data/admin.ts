import type { ImportRow } from '../types'

export const csvColumns = ['科目', '题型', '题干', '选项 A', '选项 B', '选项 C', '选项 D', '答案', '解析', '音频链接']

export const fieldTargets = [
  { value: 'subject', label: '科目' },
  { value: 'type', label: '题型' },
  { value: 'stem', label: '题干' },
  { value: 'options', label: '选项' },
  { value: 'answer', label: '答案' },
  { value: 'explanation', label: '解析' },
  { value: 'audio', label: '音频链接' },
  { value: 'ignore', label: '忽略此列' },
]

export const sampleMapping = ['subject', 'type', 'stem', 'options', 'options', 'options', 'options', 'answer', 'explanation', 'audio']

export const previewRows = [
  ['listening', '填空', 'The flat is located on ____ Street.', '', '', '', '', 'Mill', '街道名，注意首字母大写', 'audio/l1.mp3'],
  ['reading', '判断', 'Urban farms always improve local diets.', '', '', '', '', 'FALSE', '末段提出质疑', ''],
  ['reading', '单选', 'What is the main concern in the final paragraph?', 'Technology is expensive', 'Benefits may not reach those in need', 'Food quality is poor', 'Cities lack farmers', 'B', '末段强调受益群体', ''],
  ['listening', '单选', 'What is included in the rent?', 'Internet and water', 'Electricity', 'Cleaning', 'Parking', 'A', 'water 与 internet included', 'audio/l1.mp3'],
]

export const managedQuestions: ImportRow[] = [
  { id: 'q-1', subject: 'listening', type: 'Section 1 · 填空', title: 'Riverside 公寓租房咨询', difficulty: 'easy', status: 'ready' },
  { id: 'q-2', subject: 'listening', type: 'Section 2 · 单选', title: 'City Library 参观导览', difficulty: 'medium', status: 'ready' },
  { id: 'q-3', subject: 'listening', type: 'Section 3 · 多选', title: '学术讨论：城市绿化', difficulty: 'hard', status: 'ready' },
  { id: 'q-4', subject: 'reading', type: 'Passage 1 · 说明文', title: '城市农场的静默革命', difficulty: 'medium', status: 'ready' },
  { id: 'q-5', subject: 'reading', type: 'Passage 2 · 科普文', title: '我们为什么会遗忘', difficulty: 'hard', status: 'ready' },
  { id: 'q-6', subject: 'writing', type: 'Task 2 · 讨论类', title: '大学经费该投向哪里', difficulty: 'medium', status: 'draft' },
]
