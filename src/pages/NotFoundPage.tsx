import { Link } from 'react-router-dom'
import { Compass, Home, ListChecks } from 'lucide-react'
import { buttonClass } from '../components/ui/Button'

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center py-10 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-soft text-brand">
        <Compass size={30} />
      </span>
      <p className="mt-5 text-4xl font-semibold tabular tracking-tight text-ink">404</p>
      <h1 className="mt-2 text-xl font-semibold text-ink">这个页面不存在</h1>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">
        链接可能已失效，或者题目 ID 不在本地假数据中。回到首页重新选择练习即可。
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link to="/" className={buttonClass('primary', 'md')}>
          <Home size={16} />
          返回首页
        </Link>
        <Link to="/bank/listening" className={buttonClass('secondary', 'md')}>
          <ListChecks size={16} />
          浏览题库
        </Link>
      </div>
    </div>
  )
}
