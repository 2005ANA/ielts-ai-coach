import { supabase } from '../lib/supabase'
import { mapQuestionSetRow, type QuestionSetRow } from '../lib/mappers'
import type { QuestionSet } from '../types'

export { listeningSets, listeningById } from './seeds/listening'

export async function fetchListeningSets(): Promise<QuestionSet[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'listening')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载听力题库失败：', error.message)
    throw new Error('加载听力题库失败，请稍后重试')
  }

  return (data ?? []).map(mapQuestionSetRow)
}

export async function fetchListeningSetById(setId: string): Promise<QuestionSet | null> {
  const sets = await fetchListeningSets()
  return sets.find((set) => set.id === setId) ?? null
}
