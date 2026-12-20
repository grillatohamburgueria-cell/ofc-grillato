import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, veioDeRecuperacao } from './supabase'
import { isDemo } from './demo'
import { faltaCodigo, limparDadosLocais, marcarAtividade } from './sessao'

type Auth = {
  session: Session | null
  ready: boolean
  demo: boolean
  role: string | null
  recuperando: boolean
  /** Tem verificação em duas etapas e ainda não digitou o código nesta sessão. */
  precisaCodigo: boolean
  fimRecuperacao: () => void
}
const Ctx = createContext<Auth>({ session: null, ready: false, demo: false, role: null, recuperando: false, precisaCodigo: false, fimRecuperacao: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const demo = isDemo()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(demo)
  const [recuperando, setRecuperando] = useState(veioDeRecuperacao)
  const tinhaSessao = useRef(false)
  useEffect(() => {
    if (demo) return
    // Entrou pelo link de nova senha: conta como atividade agora.
    if (veioDeRecuperacao) marcarAtividade()
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); tinhaSessao.current = !!data.session; setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      setSession(s)
      if (s) tinhaSessao.current = true
      if (e === 'PASSWORD_RECOVERY') setRecuperando(true)
      // Saiu em outra aba ou a sessão foi encerrada em outro aparelho:
      // apaga os dados guardados e recarrega para limpar a memória desta aba.
      if (e === 'SIGNED_OUT' && tinhaSessao.current) {
        tinhaSessao.current = false
        limparDadosLocais()
        setTimeout(() => location.replace(location.pathname), 0)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [demo])
  const role = (session?.user.app_metadata?.role as string | undefined) ?? null
  return (
    <Ctx.Provider value={{ session, ready, demo, role, recuperando, precisaCodigo: faltaCodigo(session), fimRecuperacao: () => setRecuperando(false) }}>
      {children}
    </Ctx.Provider>
  )
}
export const useAuth = () => useContext(Ctx)
