import { supabase } from '../lib/supabase'
import { mapQuestionSetRow, type QuestionSetRow } from '../lib/mappers'
import type { QuestionSet } from '../types'
import { listeningById as seedListeningById, listeningSets } from './seeds/listening'

export { listeningSets }

// T08 前的临时兼容：结果页仍通过本地 listeningById 查题，先把数据库题集登记进来
export const listeningById: Record<string, QuestionSet> = { ...seedListeningById }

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

  return (data ?? []).map(mapQuestionSetRow).map((set) => {
    listeningById[set.id] = set
    return set
  })
}

export async function fetchListeningSetById(setId: string): Promise<QuestionSet | null> {
  const sets = await fetchListeningSets()
  return sets.find((set) => set.id === setId) ?? null
}
