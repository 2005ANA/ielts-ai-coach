import type {
  AttemptRecord,
  BandCriterion,
  BandReport,
  Question,
  QuestionSet,
  WrongAnswer,
} from '../types'

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:()"“”]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const toList = (value: string | string[] | undefined): string[] => {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

const answersMatch = (given: string | string[] | undefined, expected: string | string[]) => {
  const mine = toList(given).map(normalize).filter(Boolean)
  const target = toList(expected).map(normalize).filter(Boolean)
  if (!mine.length || !target.length) return false
  if (mine.length === 1 && target.length === 1) {
    return target.some((t) => mine[0] === t || mine[0].replace(/^£/, '') === t.replace(/^£/, ''))
  }
  const sortedMine = [...new Set(mine)].sort().join('|')
  const sortedTarget = [...new Set(target)].sort().join('|')
  return sortedMine === sortedTarget
}

export const isCorrect = (question: Question, given: string | string[] | undefined) =>
  answersMatch(given, question.answer)

export const formatAnswer = (value: string | string[] | undefined) => {
  const list = toList(value).filter((v) => String(v).trim().length > 0)
  return list.length ? list.join(', ') : '未作答'
}

export const bandFromAccuracy = (accuracy: number) => {
  const table: [number, number][] = [
    [0.95, 8.5],
    [0.85, 8],
    [0.75, 7.5],
    [0.65, 7],
    [0.55, 6.5],
    [0.45, 6],
    [0.35, 5.5],
    [0.25, 5],
    [0.15, 4.5],
    [0, 4],
  ]
  return table.find(([limit]) => accuracy >= limit)?.[1] ?? 4
}

export interface GradeResult {
  score: number
  total: number
  accuracy: number
  band: number
  wrong: WrongAnswer[]
}

export interface AttemptStatSource {
  score: number
  total: number
  accuracy: number
  finishedAt: string
  answers: readonly { questionId: string; correct: boolean }[]
}

export interface AttemptSummaryStats {
  count: number
  questions: number
  correct: number
  avgAccuracy: number
  avgBand: number
}

export interface AccuracyTrendPoint {
  date: string
  timestamp: number
  attempts: number
  questions: number
  correct: number
  accuracy: number | null
}

export type PracticeKind = 'practice' | 'writing' | 'speaking'

export interface PracticeActivity {
  kind: PracticeKind
  at: string
}

export interface PracticeFrequencyPoint {
  date: string
  timestamp: number
  practice: number
  writing: number
  speaking: number
  total: number
}

export interface WeakQuestionType {
  tag: string
  correct: number
  total: number
  accuracy: number
}

const startOfLocalDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate())

const localDateKey = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const buildDayWindow = (days: number, now: Date): { date: Date; key: string }[] => {
  const end = startOfLocalDay(now)
  const total = Math.max(1, Math.floor(days))
  const window: { date: Date; key: string }[] = []

  for (let offset = total - 1; offset >= 0; offset -= 1) {
    const date = new Date(end)
    date.setDate(end.getDate() - offset)
    window.push({ date, key: localDateKey(date) })
  }

  return window
}

export const summarizeAttempts = (
  attempts: readonly AttemptStatSource[],
): AttemptSummaryStats => {
  if (!attempts.length) {
    return { count: 0, questions: 0, correct: 0, avgAccuracy: 0, avgBand: 0 }
  }

  let questions = 0
  let correct = 0

  attempts.forEach((attempt) => {
    questions += attempt.total
    correct += attempt.score
  })

  const avgBand =
    attempts.reduce((sum, attempt) => sum + bandFromAccuracy(attempt.accuracy), 0) /
    attempts.length

  return {
    count: attempts.length,
    questions,
    correct,
    avgAccuracy: questions > 0 ? correct / questions : 0,
    avgBand,
  }
}

/** 按本地自然日聚合正确率，并补齐没有练习的日期（accuracy 为 null）。 */
export const buildAccuracyTrend = (
  attempts: readonly AttemptStatSource[],
  days = 14,
  now: Date = new Date(),
): AccuracyTrendPoint[] => {
  const buckets = new Map<string, { attempts: number; questions: number; correct: number }>()

  attempts.forEach((attempt) => {
    const finishedAt = new Date(attempt.finishedAt)
    if (Number.isNaN(finishedAt.getTime())) return

    const key = localDateKey(finishedAt)
    const bucket = buckets.get(key) ?? { attempts: 0, questions: 0, correct: 0 }
    bucket.attempts += 1
    bucket.questions += attempt.total
    bucket.correct += attempt.score
    buckets.set(key, bucket)
  })

  return buildDayWindow(days, now).map(({ date, key }) => {
    const bucket = buckets.get(key) ?? { attempts: 0, questions: 0, correct: 0 }

    return {
      date: key,
      timestamp: date.getTime(),
      attempts: bucket.attempts,
      questions: bucket.questions,
      correct: bucket.correct,
      accuracy: bucket.questions > 0 ? bucket.correct / bucket.questions : null,
    }
  })
}

/** 按本地自然日统计练习频次，听力 / 阅读、写作、口语分开计数。 */
export const buildPracticeFrequency = (
  activities: readonly PracticeActivity[],
  days = 14,
  now: Date = new Date(),
): PracticeFrequencyPoint[] => {
  const buckets = new Map<string, { practice: number; writing: number; speaking: number }>()

  activities.forEach((activity) => {
    const at = new Date(activity.at)
    if (Number.isNaN(at.getTime())) return

    const key = localDateKey(at)
    const bucket = buckets.get(key) ?? { practice: 0, writing: 0, speaking: 0 }
    bucket[activity.kind] += 1
    buckets.set(key, bucket)
  })

  return buildDayWindow(days, now).map(({ date, key }) => {
    const bucket = buckets.get(key) ?? { practice: 0, writing: 0, speaking: 0 }

    return {
      date: key,
      timestamp: date.getTime(),
      practice: bucket.practice,
      writing: bucket.writing,
      speaking: bucket.speaking,
      total: bucket.practice + bucket.writing + bucket.speaking,
    }
  })
}

/** 按题型标签聚合正确率，从低到高排序（正确率相同则样本量大的靠前）。 */
export const rankWeakQuestionTypes = (
  attempts: readonly { answers: readonly { questionId: string; correct: boolean }[] }[],
  tagById: Readonly<Record<string, string>>,
): WeakQuestionType[] => {
  const buckets = new Map<string, { correct: number; total: number }>()

  attempts.forEach((attempt) => {
    attempt.answers.forEach((answer) => {
      const tag = tagById[answer.questionId]
      if (!tag) return

      const bucket = buckets.get(tag) ?? { correct: 0, total: 0 }
      bucket.total += 1
      if (answer.correct) bucket.correct += 1
      buckets.set(tag, bucket)
    })
  })

  return [...buckets.entries()]
    .map(([tag, bucket]) => ({
      tag,
      correct: bucket.correct,
      total: bucket.total,
      accuracy: bucket.total > 0 ? bucket.correct / bucket.total : 0,
    }))
    .sort(
      (a, b) =>
        a.accuracy - b.accuracy || b.total - a.total || a.tag.localeCompare(b.tag),
    )
}

export const gradeQuestions = (
  questions: readonly Question[],
  answers: Record<string, string | string[]>,
): GradeResult => {
  let score = 0
  const wrong: WrongAnswer[] = []

  questions.forEach((question) => {
    const given = answers[question.id]
    if (isCorrect(question, given)) {
      score += 1
    } else {
      wrong.push({
        questionId: question.id,
        index: question.index,
        stem: question.stem,
        yourAnswer: formatAnswer(given),
        answer: toList(question.answer).join(' / '),
        explanation: question.explanation,
        tag: question.tag,
      })
    }
  })

  const total = questions.length
  const accuracy = total ? score / total : 0

  return {
    score,
    total,
    accuracy,
    band: bandFromAccuracy(accuracy),
    wrong,
  }
}

export const buildAttemptRecord = (
  set: QuestionSet,
  answers: Record<string, string | string[]>,
  durationSec: number,
): AttemptRecord => {
  const result = gradeQuestions(set.questions, answers)
  return {
    id: `att-${Date.now().toString(36)}`,
    subject: set.subject,
    setId: set.id,
    title: set.title,
    score: result.score,
    total: result.total,
    accuracy: result.accuracy,
    band: result.band,
    durationSec,
    finishedAt: new Date().toISOString(),
    answers,
    wrong: result.wrong,
  }
}

const clampBand = (value: number) => Math.min(9, Math.max(3.5, Math.round(value * 2) / 2))

const bandComment = (band: number, kind: 'task' | 'coherence' | 'lexical' | 'grammar') => {
  const level = band >= 7.5 ? 'high' : band >= 6.5 ? 'mid' : 'low'
  const map = {
    task: {
      high: '任务回应充分，观点明确且有展开，读者无需猜测你的立场。',
      mid: '任务基本完成，主要观点清楚，但部分论点停留在概括层面。',
      low: '任务回应不足，论点较空泛或展开不够，建议先写清每段主题句。',
    },
    coherence: {
      high: '段落组织清晰，衔接自然，读者可以顺畅跟随论证推进。',
      mid: '整体结构可读，但段落之间的过渡偏弱，衔接词使用较单一。',
      low: '结构松散，段落边界不清，建议采用“观点—解释—例子”的三段式展开。',
    },
    lexical: {
      high: '词汇丰富，搭配准确，能使用不常见表达且基本符合语境。',
      mid: '词汇量足够表达观点，但重复较多，部分搭配不够地道。',
      low: '词汇有限，频繁使用笼统词，拼写与搭配错误影响理解。',
    },
    grammar: {
      high: '句式多样，语法错误少，复杂句使用基本准确。',
      mid: '简单句为主，能使用部分从句，但存在时态或主谓一致问题。',
      low: '句型单一，语法错误较多，影响句子可读性。',
    },
  }
  return map[kind][level]
}

const linkers = ['however', 'therefore', 'moreover', 'furthermore', 'although', 'whereas', 'in addition', 'for example', 'for instance', 'in conclusion', 'on the other hand', 'as a result']

export const buildBandReport = (
  prompt: { task: 'task1' | 'task2'; title: string; minWords: number },
  essay: string,
): BandReport => {
  const trimmed = essay.trim()
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : []
  const wordCount = words.length
  const sentences = trimmed.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean)
  const uniqueRatio = words.length
    ? new Set(words.map((w) => w.toLowerCase().replace(/[^a-z']/g, ''))).size / words.length
    : 0
  const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
  const avgSentence = sentences.length ? words.length / sentences.length : 0
  const linkerCount = linkers.filter((l) => trimmed.toLowerCase().includes(l)).length
  const shortfall = Math.max(0, prompt.minWords - wordCount) / prompt.minWords

  const taskBand = clampBand(
    (wordCount >= prompt.minWords ? 7 : 5.5) - shortfall * 2 + (paragraphs >= 3 ? 0.5 : 0),
  )
  const coherenceBand = clampBand(
    6 + (paragraphs >= 3 ? 0.5 : 0) + (paragraphs >= 4 ? 0.5 : 0) + (linkerCount >= 4 ? 0.5 : 0),
  )
  const lexicalBand = clampBand(
    6 + (uniqueRatio >= 0.58 ? 0.5 : 0) + (uniqueRatio >= 0.66 ? 0.5 : 0) + (wordCount >= 220 ? 0.5 : 0),
  )
  const grammarBand = clampBand(
    6 + (avgSentence >= 11 && avgSentence <= 24 ? 0.5 : 0) + (sentences.length >= 8 ? 0.5 : 0),
  )

  const criteria: BandCriterion[] = [
    { key: 'task', label: prompt.task === 'task1' ? '任务完成度' : '任务回应', band: taskBand, comment: bandComment(taskBand, 'task') },
    { key: 'coherence', label: '连贯与衔接', band: coherenceBand, comment: bandComment(coherenceBand, 'coherence') },
    { key: 'lexical', label: '词汇资源', band: lexicalBand, comment: bandComment(lexicalBand, 'lexical') },
    { key: 'grammar', label: '语法多样性', band: grammarBand, comment: bandComment(grammarBand, 'grammar') },
  ]

  const overall = clampBand(
    (taskBand + coherenceBand + lexicalBand + grammarBand) / 4,
  )

  const strengths: string[] = []
  if (wordCount >= prompt.minWords) strengths.push(`字数达到 ${wordCount} 词，满足 ${prompt.minWords} 词的最低要求。`)
  if (paragraphs >= 3) strengths.push(`全文分为 ${paragraphs} 段，结构层次清楚。`)
  if (linkerCount >= 4) strengths.push(`使用了 ${linkerCount} 类衔接表达，论证推进较顺畅。`)
  if (uniqueRatio >= 0.58) strengths.push('词汇重复率较低，能主动替换常用表达。')
  if (!strengths.length) strengths.push('已经完成作答，并尝试给出自己的观点，这是继续提分的基础。')

  const improvements: { quote: string; suggestion: string }[] = []
  if (wordCount < prompt.minWords) {
    improvements.push({
      quote: `当前 ${wordCount} 词，低于建议的 ${prompt.minWords} 词`,
      suggestion: '每个主体段补充一个具体例子（时间、地点、数据），通常可自然增加 30–50 词。',
    })
  }
  if (paragraphs < 3) {
    improvements.push({
      quote: '段落数量偏少',
      suggestion: '至少拆成“引言—主体—结论”三段；Task 2 建议写成四段，两个主体段各承担一个观点。',
    })
  }
  if (linkerCount < 4) {
    improvements.push({
      quote: '衔接表达偏少',
      suggestion: '在段落开头使用 However / Moreover / As a result 等衔接词，但避免每句都加。',
    })
  }
  if (avgSentence > 26) {
    improvements.push({
      quote: `平均句长约 ${Math.round(avgSentence)} 词`,
      suggestion: '长句容易失控，建议拆成两个短句，并确保每句只有一个主要谓语。',
    })
  }
  if (uniqueRatio < 0.55) {
    improvements.push({
      quote: '词汇重复率偏高',
      suggestion: '把 important / good / bad 等笼统词替换为具体表达，例如 play a crucial role、beneficial。',
    })
  }
  if (!improvements.length) {
    improvements.push({
      quote: '论证深度仍可加强',
      suggestion: '在结论前补一个反方观点并回应，能进一步体现批判性思维。',
    })
  }

  const upgradeBank = [
    {
      before: 'I think this is a very important problem.',
      after: 'This issue deserves urgent attention from both policymakers and the public.',
      reason: '用具体主语和更准确的动词替换空泛的 I think + very important。',
    },
    {
      before: 'Nowadays, many people think that technology is good.',
      after: 'Opinions on technology remain divided, yet its practical benefits are widely acknowledged.',
      reason: '避免 Nowadays 开头与 good 这类笼统评价，改用更具体的态度表达。',
    },
  ]

  const lowered = trimmed.toLowerCase()
  const upgradedSentences: BandReport['upgradedSentences'] = []
  if (lowered.includes('i think')) {
    upgradedSentences.push({
      before: 'I think ...',
      after: 'It could be argued that ... / From my perspective, ...',
      reason: '减少第一人称主观表达，让论证语气更学术。',
    })
  }
  if (lowered.includes('a lot of')) {
    upgradedSentences.push({
      before: 'a lot of people',
      after: 'a considerable number of people / a growing proportion of the population',
      reason: '用更精确的数量表达替换口语化的 a lot of。',
    })
  }
  upgradeBank.forEach((item) => {
    if (upgradedSentences.length < 2 && !upgradedSentences.some((u) => u.after === item.after)) {
      upgradedSentences.push(item)
    }
  })

  return {
    overall,
    criteria,
    summary:
      overall >= 7
        ? '整体达到较有竞争力的水平：观点清楚、结构完整。下一步重点是把论证写得更具体，并减少重复表达。'
        : overall >= 6
          ? '整体处于 6 分档：任务基本完成，读者能理解你的立场。优先补足段落展开与衔接，分数提升会最明显。'
          : '目前最大的提升空间在任务完成度与段落结构。先保证字数与“观点—解释—例子”的完整展开，再打磨语言。',
    strengths,
    improvements: improvements.slice(0, 3),
    upgradedSentences,
  }
}
