import { useEffect, useMemo, useState } from 'react'
import { Gauge, Pause, Play, Volume2 } from 'lucide-react'
import { formatClock } from '../../lib/format'
import { cn } from '../../lib/cn'

interface AudioPlayerMockProps {
  durationSec: number
  sections: { label: string; startSec: number }[]
  activeSection?: string
  onSectionChange?: (label: string) => void
}

const rates = [0.75, 1, 1.25]

export function AudioPlayerMock({ durationSec, sections, activeSection, onSectionChange }: AudioPlayerMockProps) {
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [rate, setRate] = useState(1)

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + rate
        if (next >= durationSec) {
          setPlaying(false)
          return durationSec
        }
        return next
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [playing, rate, durationSec])

  const bars = useMemo(
    () =>
      Array.from({ length: 56 }, (_, i) => {
        const wave = Math.sin(i * 0.55) * 0.35 + Math.sin(i * 1.27) * 0.25
        return 22 + Math.abs(wave) * 70
      }),
    [],
  )

  const progress = durationSec ? (elapsed / durationSec) * 100 : 0

  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((prev) => !prev)}
            aria-label={playing ? '暂停演示音频' : '播放演示音频'}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-sm shadow-brand/25 transition-colors hover:bg-brand-dark"
          >
            {playing ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
          </button>
          <div>
            <p className="text-sm font-medium text-ink">Section 音频 · 演示模式</p>
            <p className="text-xs text-ink-muted">模拟播放进度，不加载真实音频文件</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-medium text-amber-600">
            <Volume2 size={12} />
            演示音频
          </span>
          <button
            type="button"
            onClick={() => setRate(rates[(rates.indexOf(rate) + 1) % rates.length])}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-line px-2.5 text-xs text-ink-soft hover:border-slate-300"
            aria-label="切换播放速度"
          >
            <Gauge size={13} />
            {rate}x
          </button>
        </div>
      </div>

      <button
        type="button"
        aria-label="音频波形（演示）"
        onClick={() => setElapsed(0)}
        className="mt-4 flex h-14 w-full items-center gap-[3px] overflow-hidden rounded-xl bg-slate-50 px-3"
      >
        {bars.map((height, i) => {
          const active = (i / bars.length) * 100 <= progress
          return (
            <span
              key={i}
              className={cn(
                'flex-1 rounded-full transition-colors duration-300',
                active ? 'bg-brand' : 'bg-slate-200',
              )}
              style={{ height: `${height}%` }}
            />
          )
        })}
      </button>

      <div className="mt-3 flex items-center gap-3">
        <span className="w-12 shrink-0 text-xs tabular text-ink-muted">{formatClock(elapsed)}</span>
        <input
          type="range"
          min={0}
          max={durationSec}
          step={1}
          value={Math.floor(elapsed)}
          onChange={(event) => setElapsed(Number(event.target.value))}
          aria-label="音频进度"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-brand"
        />
        <span className="w-12 shrink-0 text-right text-xs tabular text-ink-muted">{formatClock(durationSec)}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {sections.map((section) => {
          const active = activeSection === section.label
          return (
            <button
              key={section.label}
              type="button"
              onClick={() => {
                setElapsed(section.startSec)
                onSectionChange?.(section.label)
                setPlaying(true)
              }}
              className={cn(
                'inline-flex h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors',
                active
                  ? 'border-brand/30 bg-brand-soft text-brand'
                  : 'border-line text-ink-soft hover:border-slate-300 hover:text-ink',
              )}
            >
              {section.label}
              <span className="ml-1.5 text-[10px] text-ink-muted tabular">{formatClock(section.startSec)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
