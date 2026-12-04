import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export type AuthRole = 'student' | 'admin'

export interface AuthUser {
  id: string
  email: string | null
  displayName: string | null
  role: AuthRole
  createdAt: string
}

interface ProfileRow {
  id: string
  display_name: string | null
  role: string | null
  created_at: string
}

interface AuthContextValue {
  session: Session | null
  user: AuthUser | null
  role: AuthRole | null
  loading: boolean
  signUp: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<{ needsEmailConfirmation: boolean }>
  signInWithPassword: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function translateAuthError(error: unknown): string {
  const source = error as { message?: string; code?: string } | null
  const text = `${source?.code ?? ''} ${source?.message ?? ''}`.toLowerCase()

  if (text.includes('invalid login credentials') || text.includes('invalid_credentials')) {
    return '邮箱或密码错误，请检查后重试'
  }
  if (text.includes('email not confirmed') || text.includes('email_not_confirmed')) {
    return '邮箱尚未验证，请先查收验证邮件'
  }
  if (
    text.includes('already registered') ||
    text.includes('user_already_exists') ||
    text.includes('email_exists')
  ) {
    return '该邮箱已注册，请直接登录'
  }
  if (text.includes('password should be at least') || text.includes('weak_password')) {
    return '密码强度不足，请至少使用 6 位字符'
  }
  if (text.includes('rate limit') || text.includes('too many requests')) {
    return '操作过于频繁，请稍后再试'
  }
  if (text.includes('signup') && text.includes('disabled')) {
    return '当前项目未开放注册'
  }
  if (text.includes('failed to fetch') || text.includes('network')) {
    return '网络连接失败，请检查网络后重试'
  }
  if (text.includes('invalid email') || text.includes('email_address_invalid')) {
    return '邮箱格式不正确'
  }
  return '操作失败，请稍后重试'
}

async function loadProfile(authUser: User): Promise<AuthUser> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, role, created_at')
    .eq('id', authUser.id)
    .maybeSingle()

  if (error) {
    console.error('读取用户资料失败：', error.message)
  }

  const row = (data as ProfileRow | null) ?? null
  const metadataName =
    typeof authUser.user_metadata?.display_name === 'string'
      ? authUser.user_metadata.display_name
      : null

  return {
    id: authUser.id,
    email: authUser.email ?? null,
    displayName:
      row?.display_name ?? metadataName ?? authUser.email?.split('@')[0] ?? null,
    role: row?.role === 'admin' ? 'admin' : 'student',
    createdAt: row?.created_at ?? authUser.created_at,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const applyUser = async (authUser: User) => {
      const profile = await loadProfile(authUser)
      if (active) setUser(profile)
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)

      if (!nextSession?.user) {
        setUser(null)
        return
      }

      const nextUser = nextSession.user
      window.setTimeout(() => {
        void applyUser(nextUser)
      }, 0)
    })

    void supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!active) return

        if (error) {
          console.error('恢复登录状态失败：', error.message)
          setLoading(false)
          return
        }

        setSession(data.session)
        if (data.session?.user) {
          await applyUser(data.session.user)
        }
        if (active) setLoading(false)
      })
      .catch((error: unknown) => {
        console.error('恢复登录状态失败：', error)
        if (active) setLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) {
      throw new Error(translateAuthError(error))
    }

    setSession(data.session)

    const authUser = data.session?.user ?? data.user
    if (authUser) {
      setUser(await loadProfile(authUser))
    }
  }, [])

  const signUp = useCallback(
    async (email: string, password: string, displayName: string) => {
      const trimmedName = displayName.trim()
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: trimmedName ? { data: { display_name: trimmedName } } : undefined,
      })

      if (error) {
        throw new Error(translateAuthError(error))
      }

      if (data.user && data.user.identities?.length === 0) {
        throw new Error('该邮箱已注册，请直接登录')
      }

      if (!data.session) {
        return { needsEmailConfirmation: true }
      }

      setSession(data.session)
      setUser(await loadProfile(data.session.user))
      return { needsEmailConfirmation: false }
    },
    [],
  )

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      throw new Error('退出登录失败，请稍后重试')
    }

    setSession(null)
    setUser(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      role: user?.role ?? null,
      loading,
      signUp,
      signInWithPassword,
      signOut,
    }),
    [session, user, loading, signUp, signInWithPassword, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return context
}
