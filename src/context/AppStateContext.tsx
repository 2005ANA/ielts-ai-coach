import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { AttemptRecord, SpeakingAttempt, UserProfile, WritingSubmission } from '../types'
import { demoUser, seedAttempts, seedSpeakingAttempts, seedWritingSubmissions } from '../data/records'
import { useLocalStorage } from '../hooks/useLocalStorage'

const STORAGE_KEY = 'ielts-studio-demo-v1'

interface PersistedState {
  user: UserProfile | null
  attempts: AttemptRecord[]
  writingSubmissions: WritingSubmission[]
  speakingAttempts: SpeakingAttempt[]
}

const initialState: PersistedState = {
  user: null,
  attempts: seedAttempts,
  writingSubmissions: seedWritingSubmissions,
  speakingAttempts: seedSpeakingAttempts,
}

interface AppStateValue extends PersistedState {
  login: (email: string, name?: string) => void
  logout: () => void
  addAttempt: (attempt: AttemptRecord) => void
  addWritingSubmission: (submission: WritingSubmission) => void
  addSpeakingAttempt: (attempt: SpeakingAttempt) => void
  resetDemoData: () => void
}

const AppStateContext = createContext<AppStateValue | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useLocalStorage<PersistedState>(STORAGE_KEY, initialState)

  const value = useMemo<AppStateValue>(
    () => ({
      ...state,
      login: (email, name) =>
        setState((prev) => ({
          ...prev,
          user: {
            ...demoUser,
            email,
            name: name?.trim() || demoUser.name,
            joinedAt: new Date().toISOString(),
          },
        })),
      logout: () => setState((prev) => ({ ...prev, user: null })),
      addAttempt: (attempt) =>
        setState((prev) => ({ ...prev, attempts: [attempt, ...prev.attempts].slice(0, 60) })),
      addWritingSubmission: (submission) =>
        setState((prev) => ({
          ...prev,
          writingSubmissions: [submission, ...prev.writingSubmissions].slice(0, 40),
        })),
      addSpeakingAttempt: (attempt) =>
        setState((prev) => ({
          ...prev,
          speakingAttempts: [attempt, ...prev.speakingAttempts].slice(0, 40),
        })),
      resetDemoData: () =>
        setState((prev) => ({
          ...initialState,
          user: prev.user,
        })),
    }),
    [state, setState],
  )

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState() {
  const context = useContext(AppStateContext)
  if (!context) throw new Error('useAppState 必须在 AppStateProvider 内使用')
  return context
}
