import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../lib/auth'
import { modules } from './modules'
import Shell from './Shell'
import Login from './Login'
import NovaSenha from './NovaSenha'
import VerificarCodigo from './VerificarCodigo'
import ErroTela from './ErroTela'
import { inativoDemais, sair } from '../lib/sessao'

let saindo = false

function Gate() {
  const { session, ready, demo, recuperando, precisaCodigo } = useAuth()
  if (!ready) return <div className="login"><div style={{ color: '#fff' }}>Carregando…</div></div>
  // Quem tem verificação em duas etapas só vê dados depois do código (inclusive ao trocar a senha).
  if (session && precisaCodigo) return <VerificarCodigo />
  if (session && recuperando) return <NovaSenha />
  if (!session && !demo) return <Login />
  // Sessão guardada de muito tempo atrás sem uso: sai antes de carregar qualquer dado.
  if (session && !demo && !recuperando && (saindo || inativoDemais())) {
    if (!saindo) { saindo = true; void sair({ motivo: 'inatividade' }) }
    return <div className="login"><div style={{ color: '#fff' }}>Saindo…</div></div>
  }
  const routes = modules.flatMap((m) => m.routes)
  return (
    <Shell>
      <Routes>
        {routes.map((r) => <Route key={r.path} path={`/${r.path}`} element={r.element} />)}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}

export default function App() {
  return (
    <ErroTela>
      <AuthProvider>
        <HashRouter>
          <Gate />
        </HashRouter>
      </AuthProvider>
    </ErroTela>
  )
}
