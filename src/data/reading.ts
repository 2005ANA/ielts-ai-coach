import { supabase } from '../lib/supabase'
import { mapQuestionSetRow, type QuestionSetRow } from '../lib/mappers'
import type { QuestionSet } from '../types'
import { readingById as seedReadingById, readingSets } from './seeds/reading'

export { readingSets }

// T08 前的临时兼容：结果页仍通过本地 readingById 查题，先把数据库题集登记进来
export const readingById: Record<string, QuestionSet> = { ...seedReadingById }

export async function fetchReadingSets(): Promise<QuestionSet[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'reading')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载阅读题库失败：', error.message)
    throw new Error('加载阅读题库失败，请稍后重试')
  }

  return (data ?? []).map(mapQuestionSetRow).map((set) => {
    readingById[set.id] = set
    return set
  })
}

export async function fetchReadingSetById(setId: string): Promise<QuestionSet | null> {
  const sets = await fetchReadingSets()
  return sets.find((set) => set.id === setId) ?? null
}
