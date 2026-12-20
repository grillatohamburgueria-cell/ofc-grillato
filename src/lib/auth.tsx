import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { isDemo } from './demo'

type Auth = { session: Session | null; ready: boolean; demo: boolean; role: string | null }
const Ctx = createContext<Auth>({ session: null, ready: false, demo: false, role: null })

export function AuthProvider({ children }: { children: ReactNode }) {
  const demo = isDemo()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(demo)
  useEffect(() => {
    if (demo) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [demo])
  const role = (session?.user.app_metadata?.role as string | undefined) ?? null
  return <Ctx.Provider value={{ session, ready, demo, role }}>{children}</Ctx.Provider>
}
export const useAuth = () => useContext(Ctx)
