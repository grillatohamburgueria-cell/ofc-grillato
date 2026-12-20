import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../lib/auth'
import { modules } from './modules'
import Shell from './Shell'
import Login from './Login'
import NovaSenha from './NovaSenha'

function Gate() {
  const { session, ready, demo, recuperando } = useAuth()
  if (!ready) return <div className="login"><div style={{ color: '#fff' }}>Carregando…</div></div>
  if (session && recuperando) return <NovaSenha />
  if (!session && !demo) return <Login />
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
    <AuthProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </AuthProvider>
  )
}
