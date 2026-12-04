import { supabase } from '../lib/supabase'
import { mapWritingPromptRow, type QuestionSetRow } from '../lib/mappers'
import type { WritingTaskPrompt } from '../types'

export { writingPrompts, writingPromptById, sampleEssays } from './seeds/writing'

export async function fetchWritingPrompts(): Promise<WritingTaskPrompt[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'writing')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载写作题库失败：', error.message)
    throw new Error('加载写作题库失败，请稍后重试')
  }

  return (data ?? []).map(mapWritingPromptRow)
}
