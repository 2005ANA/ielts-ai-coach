import { useCallback, useEffect, useRef, useState } from 'react'

interface CountdownOptions {
  autoStart?: boolean
  onComplete?: () => void
}

export const useCountdown = (totalSeconds: number, options: CountdownOptions = {}) => {
  const [remaining, setRemaining] = useState(totalSeconds)
  const [running, setRunning] = useState(Boolean(options.autoStart))
  const completed = useRef(false)
  const onCompleteRef = useRef(options.onComplete)

  useEffect(() => {
    onCompleteRef.current = options.onComplete
  }, [options.onComplete])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer)
          setRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [running])

  useEffect(() => {
    if (remaining === 0 && !completed.current) {
      completed.current = true
      onCompleteRef.current?.()
    }
  }, [remaining])

  const start = useCallback(() => setRunning(true), [])
  const pause = useCallback(() => setRunning(false), [])
  const toggle = useCallback(() => setRunning((prev) => !prev), [])

  const reset = useCallback(
    (next?: number) => {
      completed.current = false
      setRemaining(next ?? totalSeconds)
      setRunning(false)
    },
    [totalSeconds],
  )

  return {
    remaining,
    running,
    elapsed: totalSeconds - remaining,
    isUrgent: remaining > 0 && remaining <= 60,
    isFinished: remaining === 0,
    start,
    pause,
    toggle,
    reset,
  }
}
