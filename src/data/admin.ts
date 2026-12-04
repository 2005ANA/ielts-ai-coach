import type { ImportRow } from '../types'
import type { ImportTarget } from './import'

export const fieldTargets: { value: ImportTarget; label: string }[] = [
  { value: 'subject', label: '科目' },
  { value: 'type', label: '题型' },
  { value: 'stem', label: '题干' },
  { value: 'options', label: '选项' },
  { value: 'answer', label: '答案' },
  { value: 'explanation', label: '解析' },
  { value: 'audio', label: '音频链接' },
  { value: 'difficulty', label: '难度' },
  { value: 'duration', label: '时长（分钟）' },
  { value: 'ignore', label: '忽略此列' },
]

export const sampleCsvContent = `科目,题型,题干,选项 A,选项 B,选项 C,选项 D,答案,解析,音频链接,难度,时长
听力,填空,The library opens at ___ a.m. on weekdays.,,,,,8,原文提到 weekdays 从 8 点开始.,audio/l1.mp3,基础,10
听力,填空,Students can borrow up to ___ books at a time.,,,,,6,借阅上限为 6 本.,audio/l1.mp3,基础,10
听力,单选,What is included in the rent?,Internet and water,Electricity,Cleaning,Parking,A,租金包含网络与水费.,audio/l1.mp3,进阶,10
听力,单选,Where is the meeting held?,Student Union,Main Hall,Library,Cafe,B,会议地点为主楼大厅.,audio/l1.mp3,进阶,10
听力,多选,Which TWO facilities are free for students?,Gym,Swimming pool,Library,Tennis court,"A,C",健身房与图书馆免费开放.,audio/l1.mp3,挑战,10
听力,填空,The flat is located on ___ Street.,,,,,Mill,街道名为 Mill Street.,audio/l1.mp3,基础,10
听力,单选,When does the museum close on Sundays?,5 p.m.,6 p.m.,7 p.m.,8 p.m.,A,周日闭馆时间为下午 5 点.,audio/l1.mp3,进阶,10
听力,多选,Which TWO items should visitors bring?,Passport,Water,Ticket,Umbrella,"B,C",建议携带水与门票.,audio/l1.mp3,挑战,10
听力,填空,The tour lasts approximately ___ minutes.,,,,,45,导览全程约 45 分钟.,audio/l1.mp3,进阶,10
听力,单选,What is the main topic of the talk?,Library services,Campus history,Exam preparation,Student housing,B,讲座主题为校园历史.,audio/l1.mp3,基础,10`

export const managedQuestions: ImportRow[] = [
  { id: 'q-1', subject: 'listening', type: 'Section 1 · 填空', title: 'Riverside 公寓租房咨询', difficulty: 'easy', status: 'ready' },
  { id: 'q-2', subject: 'listening', type: 'Section 2 · 单选', title: 'City Library 参观导览', difficulty: 'medium', status: 'ready' },
  { id: 'q-3', subject: 'listening', type: 'Section 3 · 多选', title: '学术讨论：城市绿化', difficulty: 'hard', status: 'ready' },
  { id: 'q-4', subject: 'reading', type: 'Passage 1 · 说明文', title: '城市农场的静默革命', difficulty: 'medium', status: 'ready' },
  { id: 'q-5', subject: 'reading', type: 'Passage 2 · 科普文', title: '我们为什么会遗忘', difficulty: 'hard', status: 'ready' },
  { id: 'q-6', subject: 'writing', type: 'Task 2 · 讨论类', title: '大学经费该投向哪里', difficulty: 'medium', status: 'draft' },
]
