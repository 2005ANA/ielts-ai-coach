export type WritingTask = 'task1' | 'task2'

export interface WritingPromptParams {
  task: WritingTask
  promptId: string
  content: string
  wordCount: number
}

export const WRITING_SYSTEM_PROMPT = `你是一名严格但建设性的雅思写作考官，按雅思写作四项评分标准评分：任务回应/完成、连贯与衔接、词汇丰富度、语法多样性与准确性。
评分范围 0–9，允许 0.5 分档；不要虚高，按真实水平给分。
只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或任何多余文字。
JSON 必须严格符合以下结构，字段一个都不能少、不能改名：
{
  "overall": 6.5,
  "criteria": [
    { "key": "task", "label": "任务回应", "band": 6.5, "comment": "中文评语" },
    { "key": "coherence", "label": "连贯与衔接", "band": 6.0, "comment": "中文评语" },
    { "key": "lexical", "label": "词汇丰富度", "band": 7.0, "comment": "中文评语" },
    { "key": "grammar", "label": "语法多样性与准确性", "band": 6.0, "comment": "中文评语" }
  ],
  "summary": "2–4 句中文总评",
  "strengths": ["中文优点 1", "中文优点 2"],
  "improvements": [
    { "quote": "原文中的问题句", "suggestion": "改写建议（英文）" }
  ],
  "upgradedSentences": [
    { "before": "原句", "after": "升级后的句子", "reason": "中文说明" }
  ]
}
硬性要求：
1. criteria 必须恰好包含 task、coherence、lexical、grammar 四项，顺序与上面一致，每项都要有 label、band、comment。
2. overall 是四项的综合分，不是简单平均，可按任务完成质量微调。
3. strengths 2–4 条；improvements 3–5 条，quote 必须逐字摘自作文原文。
4. upgradedSentences 2–3 条，before 必须逐字摘自作文原文。
5. 所有评语、summary、reason 用中文；quote、suggestion、before、after 用英文。`

const taskLabel: Record<WritingTask, string> = {
  task1: 'Task 1（图表/书信描述）',
  task2: 'Task 2（议论文）',
}

export const buildWritingUserPrompt = ({
  task,
  promptId,
  content,
  wordCount,
}: WritingPromptParams) => `请批改下面这篇雅思写作作文。只返回约定的 JSON，不要输出其他内容。

题目类型：${taskLabel[task]}
题目编号：${promptId}
作文字数：约 ${wordCount} 词（若明显低于题目要求，请在任务回应维度扣分，并在 summary 中指出）

作文原文：
"""
${content}
"""`

export const SPEAKING_SYSTEM_PROMPT = `你是一名雅思口语考官。只输出一个 JSON 对象，不要输出 Markdown 代码块或多余文字。
JSON 结构：
{
  "overall": 6.5,
  "fluency": 6.5,
  "lexical": 6.0,
  "grammar": 6.0,
  "pronunciation": 6.5,
  "transcript": "原文",
  "highlights": ["中文亮点"],
  "improvements": ["中文改进建议"]
}
评分范围 0–9，允许 0.5 分档；评语用中文。
硬性要求：
1. overall 是四项的综合分，不是简单平均，可按整体表达质量微调。
2. transcript 必须原样回显用户提供的转写文本，不得改写、翻译或省略。
3. highlights 2–4 条，写具体的表达亮点；improvements 3–5 条，写可执行的改进建议。
4. 发音维度基于转写中的拼写、连读与常见发音问题推测，在建议中说明是推测。
5. 字段一个都不能少、不能改名。`

export interface SpeakingPromptParams {
  topicId: string
  transcript: string
  durationSec: number
}

export const buildSpeakingUserPrompt = ({
  topicId,
  transcript,
  durationSec,
}: SpeakingPromptParams) => `请批改下面这段雅思口语作答的转写文本。只返回约定的 JSON，不要输出其他内容。

话题编号：${topicId}
模拟作答时长：${durationSec} 秒（若明显偏短或超时，请在 improvements 中提醒）
转写原文：
"""
${transcript}
"""

请按雅思口语四项标准评分，并在 transcript 字段原样回显上面的转写原文。`
