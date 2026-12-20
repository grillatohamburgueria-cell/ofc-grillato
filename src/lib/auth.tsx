import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, veioDeRecuperacao } from './supabase'
import { isDemo } from './demo'

type Auth = { session: Session | null; ready: boolean; demo: boolean; role: string | null; recuperando: boolean; fimRecuperacao: () => void }
const Ctx = createContext<Auth>({ session: null, ready: false, demo: false, role: null, recuperando: false, fimRecuperacao: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const demo = isDemo()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(demo)
  const [recuperando, setRecuperando] = useState(veioDeRecuperacao)
  useEffect(() => {
    if (demo) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'PASSWORD_RECOVERY') setRecuperando(true) })
    return () => data.subscription.unsubscribe()
  }, [demo])
  const role = (session?.user.app_metadata?.role as string | undefined) ?? null
  return <Ctx.Provider value={{ session, ready, demo, role, recuperando, fimRecuperacao: () => setRecuperando(false) }}>{children}</Ctx.Provider>
}
export const useAuth = () => useContext(Ctx)
