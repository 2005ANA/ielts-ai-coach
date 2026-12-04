import type { AttemptRecord, SpeakingAttempt, UserProfile, WritingSubmission } from '../types'
import { listeningSets } from './listening'
import { readingSets } from './reading'
import { speakingTopics } from './speaking'
import { sampleEssays, writingPrompts } from './writing'
import { buildBandReport, gradeQuestions } from '../lib/score'

const allSets = [...listeningSets, ...readingSets]
const setById = Object.fromEntries(allSets.map((s) => [s.id, s]))

const at = (daysAgo: number, hour: number) => {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hour, 20, 0, 0)
  return date.toISOString()
}

const seedAttempt = (
  id: string,
  setId: string,
  daysAgo: number,
  correctCount: number,
  durationSec: number,
): AttemptRecord => {
  const set = setById[setId]
  const answers: Record<string, string | string[]> = {}

  set.questions.forEach((question, i) => {
    if (i < correctCount) {
      answers[question.id] = question.answer
      return
    }
    if (question.type === 'fill') {
      answers[question.id] = i % 3 === 0 ? '' : 'not sure'
    } else if (question.type === 'multiple') {
      const expected = Array.isArray(question.answer) ? question.answer : [question.answer]
      answers[question.id] = expected[0] === 'A' ? ['B'] : ['A']
    } else if (question.type === 'tfng') {
      answers[question.id] = question.answer === 'TRUE' ? 'NOT GIVEN' : 'TRUE'
    } else {
      const labels = (question.options ?? []).map((o) => o.label)
      answers[question.id] = labels.find((label) => label !== question.answer) ?? 'D'
    }
  })

  const result = gradeQuestions(set.questions, answers)

  return {
    id,
    subject: set.subject,
    setId: set.id,
    title: set.title,
    score: result.score,
    total: result.total,
    accuracy: result.accuracy,
    band: result.band,
    durationSec,
    finishedAt: at(daysAgo, 19),
    answers,
    wrong: result.wrong,
  }
}

export const seedAttempts: AttemptRecord[] = [
  seedAttempt('att-seed-1', 'r-forgetting', 0, 6, 1180),
  seedAttempt('att-seed-2', 'l-library', 1, 7, 640),
  seedAttempt('att-seed-3', 'l-riverside', 2, 6, 520),
  seedAttempt('att-seed-4', 'r-urban-farm', 3, 7, 1320),
  seedAttempt('att-seed-5', 'l-green-city', 5, 4, 780),
  seedAttempt('att-seed-6', 'r-urban-farm', 7, 8, 1105),
  seedAttempt('att-seed-7', 'l-riverside', 9, 5, 610),
  seedAttempt('att-seed-8', 'l-green-city', 12, 3, 840),
]

const seedWriting = (
  id: string,
  promptId: string,
  essay: string,
  daysAgo: number,
): WritingSubmission => {
  const prompt = writingPrompts.find((p) => p.id === promptId)!
  const wordCount = essay.trim().split(/\s+/).filter(Boolean).length
  return {
    id,
    promptId,
    task: prompt.task,
    promptTitle: prompt.title,
    essay,
    wordCount,
    report: buildBandReport(prompt, essay),
    submittedAt: at(daysAgo, 21),
  }
}

export const seedWritingSubmissions: WritingSubmission[] = [
  seedWriting('w-sub-1', 'w-t2-remote', sampleEssays.task2, 4),
  seedWriting('w-sub-2', 'w-t1-energy', sampleEssays.task1, 8),
  seedWriting(
    'w-sub-3',
    'w-t2-funding',
    'Universities have two main duties: teaching students and producing new knowledge. Some people argue that research should receive more money, while others believe teaching quality matters more. In my opinion, the two cannot be separated, but teaching should come first for most universities.\n\nResearch is expensive. Laboratories, equipment and experienced researchers all require long-term investment. Without research, a university may lose its reputation and its ability to attract talented staff. However, only a small number of universities can compete at the global level of research.\n\nTeaching affects far more people. Every student deserves well-prepared classes and useful feedback, yet large lecture halls and overworked teachers are common. If universities invest in training and smaller classes, the benefit reaches thousands of students each year.\n\nIn conclusion, research deserves support, but teaching should be the priority because it shapes the majority of students.',
    6,
  ),
]

export const seedSpeakingAttempts: SpeakingAttempt[] = [
  {
    id: 'sp-seed-1',
    topicId: 's2-place',
    topicTitle: '一个让你放松的地方',
    part: 2,
    durationSec: 112,
    feedback: speakingTopics.find((t) => t.id === 's2-place')!.feedback,
    createdAt: at(2, 20),
  },
  {
    id: 'sp-seed-2',
    topicId: 's1-hometown',
    topicTitle: '你的家乡',
    part: 1,
    durationSec: 54,
    feedback: speakingTopics.find((t) => t.id === 's1-hometown')!.feedback,
    createdAt: at(9, 18),
  },
]

export const demoUser: UserProfile = {
  name: '示例考生',
  email: 'demo@ielts.studio',
  targetBand: 7.5,
  joinedAt: at(64, 10),
}
