import {
  REFERENCE_MATERIAL_SYSTEM_RULE,
  renderReferenceMaterials,
  type PlannedReferenceMaterial,
} from './materials.ts'

const SUBJECT_LABELS: { id: string; name: string }[] = [
  { id: 'listening', name: '听力' },
  { id: 'reading', name: '阅读' },
  { id: 'writing', name: '写作' },
  { id: 'speaking', name: '口语' },
]

/**
 * 内置备考方法论是规划底座；用户勾选的资料只作补充参考，不替换内置体系。
 */
const PLAN_METHODOLOGY =
  '基础期重建词汇与题型方法；强化期按薄弱项专项突破；冲刺期全真模考与错题复盘。每周至少保留一次完整模考或整篇写作，输入与输出科目交替安排。'

export const PLAN_SYSTEM_PROMPT = `你是雅思备考规划师，负责把用户的考试目标拆成“阶段 + 每周主题”的备考蓝图。

硬性要求：
1. 只输出一个 JSON 对象，不要输出 Markdown、代码块或任何解释文字。
2. JSON 结构固定为：
{"stages":[{"name":"阶段名称","goal":"阶段目标","focus":["重点一","重点二"],"weeks":2}],"weeks":[{"week":1,"theme":"本周主题"}]}
3. stages 按时间先后排列，每个阶段必须包含 name、goal、focus、weeks：
- name：阶段名称，不超过 12 个字；
- goal：阶段目标，一句中文，不超过 40 个字；
- focus：2–4 条训练重点，每条不超过 20 个字；
- weeks：该阶段持续的周数，正整数。
4. 所有阶段的 weeks 之和必须等于用户给定的总周数。
5. weeks 数组必须恰好包含总周数个元素，week 从 1 连续编号到总周数，不能重复或缺失；theme 为 6–16 个字、体现当周科目组合的中文主题，例如「听力精听+写作结构」，不要只写抽象方向词。
6. 只做周级别规划：不要输出每日任务、具体日期、星期几、题集名称或题库 ID。
7. 听力、阅读、写作、口语的权重安排要合理，薄弱项和每日可用时长必须体现在阶段重点中。
8. 阶段数规则：总周数为 1 时只输出 1 个阶段；总周数大于 1 时输出 2–5 个阶段，且阶段数不超过总周数。
9. 全部使用简体中文。
10. ${REFERENCE_MATERIAL_SYSTEM_RULE}`

export interface BlueprintPromptParams {
  examDate: string
  daysLeft: number
  totalWeeks: number
  startMonday: string
  targetBand: number
  dailyMinutes: number
  weakSubjects: string[]
  subjectSetCounts: Record<string, number>
  referenceMaterials: PlannedReferenceMaterial[]
}

export const buildBlueprintUserPrompt = (params: BlueprintPromptParams): string => {
  const weak = params.weakSubjects.length
    ? params.weakSubjects.join('、')
    : '未指定，请四项均衡安排'
  const setCounts = SUBJECT_LABELS.map(
    (subject) => `${subject.name} ${params.subjectSetCounts[subject.id] ?? 0} 套`,
  ).join('；')

  const materialCount = params.referenceMaterials.length
  const lines = [
    '请生成备考蓝图。',
    `考试日期：${params.examDate}（距今天 ${params.daysLeft} 天）。`,
    `规划起点：${params.startMonday} 所在周为第 1 周；总周数：${params.totalWeeks} 周。`,
    `目标分数：Band ${params.targetBand.toFixed(1)}。`,
    `每日可用学习时长：${params.dailyMinutes} 分钟。`,
    `薄弱项：${weak}。`,
    `现有题集数量：${setCounts}。`,
    materialCount
      ? `用户参考资料：${materialCount} 份（见下方 <reference_material> 段，只作补充参考）。`
      : '用户参考资料：本次没有，直接按内置方法论规划。',
    `内置备考方法论（规划底座）：${PLAN_METHODOLOGY}`,
    '先按内置方法论搭好阶段与周主题框架，再用用户资料补充侧重点与训练方式；资料不足或与内置方法论冲突时，以内置方法论为准。',
    '不要编造题集名称、编号或题库 ID。',
    'weeks 数组必须从 1 到总周数连续编号，主题之间不要重复。',
  ]

  if (materialCount > 0) {
    lines.push('', renderReferenceMaterials(params.referenceMaterials), '', '请严格按上述结构规则输出蓝图 JSON。')
  }

  return lines.join('\n')
}
