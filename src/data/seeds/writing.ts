import type { WritingTaskPrompt } from '../../types'

export const writingPrompts: WritingTaskPrompt[] = [
  {
    id: 'w-t1-energy',
    task: 'task1',
    title: '家庭能源消耗',
    prompt:
      'The bar chart below shows the average household energy consumption in four countries in 2023. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.',
    chartHint:
      '柱状图（模拟）：四个国家 × 三类能源（电力 / 供暖 / 交通），单位 kWh/户/年。Country A 电力最高，Country D 交通最低。',
    minWords: 150,
    durationMin: 20,
  },
  {
    id: 'w-t1-visitors',
    task: 'task1',
    title: '博物馆访客趋势',
    prompt:
      'The line graph below shows the number of visitors to three museums between 2010 and 2024. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.',
    chartHint:
      '折线图（模拟）：2010–2024 三家博物馆访客量。Museum 1 稳步上升，Museum 2 在 2019 年达峰后回落，Museum 3 长期平稳。',
    minWords: 150,
    durationMin: 20,
  },
  {
    id: 'w-t2-remote',
    task: 'task2',
    title: '远程办公的利与弊',
    prompt:
      'Some people believe that working from home benefits both employees and employers. Others argue that it weakens teamwork and career development. Discuss both views and give your own opinion.',
    minWords: 250,
    durationMin: 40,
  },
  {
    id: 'w-t2-funding',
    task: 'task2',
    title: '大学经费该投向哪里',
    prompt:
      'Some people think universities should invest more in research, while others believe teaching quality should be the priority. Discuss both views and give your own opinion.',
    minWords: 250,
    durationMin: 40,
  },
]

export const writingPromptById = Object.fromEntries(
  writingPrompts.map((p) => [p.id, p]),
)

export const sampleEssays: Record<'task1' | 'task2', string> = {
  task1: `The bar chart compares average household energy consumption in four countries in 2023, broken down into electricity, heating and transport.

Overall, electricity was the largest category in three of the four countries, while transport accounted for the smallest share in Country D. Country A consumed noticeably more energy per household than the other three nations.

In Country A, households used approximately 4,800 kWh of electricity each year, almost double the figure for Country B. Heating followed a similar pattern: Country A recorded around 3,200 kWh, compared with 1,900 kWh in Country C and only 900 kWh in Country D. Transport, by contrast, was relatively consistent, ranging between 700 and 1,100 kWh across all four countries.

Country B showed a more balanced profile, with electricity and heating both close to 2,400 kWh. Country C relied more heavily on heating than on electricity, which suggests a colder climate or less widespread use of electric appliances.`,
  task2: `Whether employees should work from home has become one of the most debated questions in modern employment. While remote work clearly offers flexibility, it also changes the way teams collaborate and how careers develop. In my view, the benefits outweigh the drawbacks, provided that organisations design their working practices carefully.

On the one hand, working from home saves commuting time and gives employees greater control over their schedules. Parents, for example, can arrange their day around school hours, and people with disabilities face fewer barriers to employment. Employers benefit too: office costs fall, and companies can recruit talented staff from a wider geographical area. These advantages are difficult to ignore.

On the other hand, critics argue that remote work weakens teamwork. Informal conversations, which often generate new ideas, happen less frequently when colleagues communicate only through scheduled video calls. Junior employees may also struggle to learn from experienced colleagues if they rarely share a physical workspace. Furthermore, promotion decisions can become biased towards those who are more visible online rather than those who perform best.

In conclusion, remote work is not inherently damaging to teamwork or career development; poorly managed remote work is. If companies combine home working with regular face-to-face meetings and transparent performance criteria, they can retain the flexibility that employees value while preserving the collaboration that organisations need.`,
}
