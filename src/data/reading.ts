import { supabase } from '../lib/supabase'
import { mapQuestionSetRow, type QuestionSetRow } from '../lib/mappers'
import type { QuestionSet } from '../types'

export { readingSets, readingById } from './seeds/reading'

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

  return (data ?? []).map(mapQuestionSetRow)
}

export async function fetchReadingSetById(setId: string): Promise<QuestionSet | null> {
  const sets = await fetchReadingSets()
  return sets.find((set) => set.id === setId) ?? null
}
