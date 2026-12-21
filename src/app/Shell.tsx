import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { modules } from './modules'
import { useAuth } from '../lib/auth'
import { exitDemo } from '../lib/demo'
import { sair, useInatividade } from '../lib/sessao'
import ErroTela from './ErroTela'
import Suporte from './suporte/Suporte'

export default function Shell({ children }: { children: ReactNode }) {
  const { session, demo } = useAuth()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const sections = [...new Set(modules.map((m) => m.section))]
  const { segundos, continuar } = useInatividade(!!session && !demo)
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
            {session && <button onClick={() => void sair()}>Sair</button>}
          </div>
        </aside>
        <main className="main" key={loc.pathname}><ErroTela>{children}</ErroTela></main>
      </div>
      {/* Chat de suporte (botão flutuante em todas as telas). */}
      <ErroTela><Suporte /></ErroTela>
      {segundos !== null && (
        <div className="aviso-inatividade" role="alertdialog" aria-modal="true" aria-labelledby="aviso-inatividade-titulo">
          <div className="card">
            <h3 id="aviso-inatividade-titulo">Você ainda está aí?</h3>
            <p>Por segurança, o sistema vai sair sozinho em <b>{segundos} s</b> por falta de uso.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" autoFocus onClick={continuar}>Continuar conectado</button>
              <button className="btn ghost" onClick={() => void sair()}>Sair agora</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
