import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { modules } from './modules'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { exitDemo } from '../lib/demo'

export default function Shell({ children }: { children: ReactNode }) {
  const { session, demo } = useAuth()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const sections = [...new Set(modules.map((m) => m.section))]
  return (
    <>
      {demo && (
        <div className="demo-band">
          Modo demonstração: todos os números são DADOS DE EXEMPLO, não são da Grillato.
          <button onClick={exitDemo}>Sair e fazer login</button>
        </div>
      )}
      <div className="topbar">
        <button aria-label="Abrir menu" onClick={() => setOpen(true)}>☰</button>
        <strong>GRILLATO OS</strong>
      </div>
      <div className="shell">
        <aside className={`side ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          <div className="brand"><i>G</i>GRILLATO OS</div>
          {sections.map((sec) => (
            <nav key={sec} aria-label={sec}>
              <div className="nav-sec">{sec}</div>
              {modules.filter((m) => m.section === sec).flatMap((m) => m.routes.filter((r) => !r.hidden)).map((r) => (
                <NavLink key={r.path} to={`/${r.path}`} end className={({ isActive }) => (isActive ? 'active' : '')}>{r.label}</NavLink>
              ))}
            </nav>
          ))}
          <div className="foot">
            {session && <span title={session.user.email}>{session.user.email}</span>}
            {session && <button onClick={() => supabase.auth.signOut()}>Sair</button>}
          </div>
        </aside>
        <main className="main" key={loc.pathname}>{children}</main>
      </div>
    </>
  )
}
