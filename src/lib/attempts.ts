import type { AttemptRecord, Question, QuestionSet, WrongAnswer } from '../types'
import type { StoredAttempt } from './mappers'
import { bandFromAccuracy, formatAnswer } from './score'

const answerText = (answer: string | string[]) =>
  Array.isArray(answer) ? answer.join(' / ') : answer

export function rehydrateAttempt(stored: StoredAttempt, set: QuestionSet | null): AttemptRecord {
  const questionsById = new Map<string, Question>(
    (set?.questions ?? []).map((question) => [question.id, question]),
  )
  const answers: Record<string, string | string[]> = {}
  stored.answers.forEach((answer) => {
    answers[answer.questionId] = answer.yourAnswer
  })

  const wrong: WrongAnswer[] = stored.answers
    .filter((answer) => !answer.correct)
    .map((answer, position) => {
      const question = questionsById.get(answer.questionId)
      return {
        questionId: answer.questionId,
        index: question?.index ?? position + 1,
        stem: question?.stem ?? `题目 ${answer.questionId}`,
        yourAnswer: formatAnswer(answer.yourAnswer),
        answer: question ? answerText(question.answer) : '原题已不可用',
        explanation:
          question?.explanation ?? '题库中已找不到这道题的原文，仅保留本次作答记录。',
        tag: question?.tag ?? '已移除题目',
      }
    })

  return {
    id: stored.id,
    subject: stored.subject,
    setId: stored.setId,
    title: set?.title ?? '练习记录',
    score: stored.score,
    total: stored.total,
    accuracy: stored.accuracy,
    band: bandFromAccuracy(stored.accuracy),
    durationSec: stored.durationSec,
    finishedAt: stored.finishedAt,
    answers,
    wrong,
  }
}

export const questionFromWrong = (wrong: WrongAnswer): Question => ({
  id: wrong.questionId,
  index: wrong.index,
  type: 'fill',
  stem: wrong.stem,
  answer: wrong.answer,
  explanation: wrong.explanation,
  tag: wrong.tag,
})
