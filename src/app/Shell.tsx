import { useEffect, useState, type ReactNode } from 'react'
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
  // Grupo da tela atual: começa aberto; os outros ficam fechados até tocar na setinha.
  const secAtual = modules.find((m) => m.routes.some((r) => loc.pathname === `/${r.path}` || loc.pathname.startsWith(`/${r.path}/`)))?.section
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set(secAtual ? [secAtual] : []))
  useEffect(() => { if (secAtual) setAbertos((a) => (a.has(secAtual) ? a : new Set(a).add(secAtual))) }, [secAtual])
  const alternar = (sec: string) => setAbertos((a) => { const n = new Set(a); if (n.has(sec)) n.delete(sec); else n.add(sec); return n })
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
          {sections.map((sec) => {
            const rotas = modules.filter((m) => m.section === sec).flatMap((m) => m.routes.filter((r) => !r.hidden))
            if (!rotas.length) return null
            const aberto = abertos.has(sec)
            const id = `grupo-${sec.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`
            return (
              <nav key={sec} aria-label={sec} className={`nav-grupo ${aberto ? 'aberto' : ''} ${sec === secAtual ? 'atual' : ''}`}>
                <button type="button" className="nav-sec" aria-expanded={aberto} aria-controls={id}
                  onClick={(e) => { e.stopPropagation(); alternar(sec) }}>
                  <span>{sec}</span>
                  <svg className="seta" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                {aberto && (
                  <div id={id} className="nav-itens">
                    {rotas.map((r) => (
                      <NavLink key={r.path} to={`/${r.path}`} end className={({ isActive }) => (isActive ? 'active' : '')}>{r.label}</NavLink>
                    ))}
                  </div>
                )}
              </nav>
            )
          })}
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
