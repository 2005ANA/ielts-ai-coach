import type { AttemptRecord } from '../types'
import { mapAttemptToRow } from '../lib/mappers'
import { supabase } from '../lib/supabase'

export async function createAttempt(record: AttemptRecord, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from('attempts')
    .insert(mapAttemptToRow(record, userId))
    .select('id')
    .returns<{ id: string }[]>()

  if (error) {
    console.error('保存做题记录失败：', error.message)
    throw new Error('保存做题记录失败，请稍后重试')
  }

  const created = data?.[0]
  if (!created) {
    throw new Error('保存做题记录失败：数据库未返回记录 id')
  }

  return created.id
}
