import { supabase } from '../lib/supabase'
import { mapSpeakingTopicRow, type QuestionSetRow } from '../lib/mappers'
import type { SpeakingTopic } from '../types'

export { speakingTopics, speakingTopicById } from './seeds/speaking'

export async function fetchSpeakingTopics(): Promise<SpeakingTopic[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'speaking')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载口语题库失败：', error.message)
    throw new Error('加载口语题库失败，请稍后重试')
  }

  return (data ?? []).map(mapSpeakingTopicRow)
}
