// Peças de tela do módulo Equipe.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Colaborador } from './tipos'

const pilha: object[] = []

export function Modal({ titulo, sub, onClose, children, rodape, largo }: {
  titulo: string; sub?: ReactNode; onClose: () => void; children: ReactNode; rodape?: ReactNode; largo?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const fechar = useRef(onClose)
  fechar.current = onClose
  useEffect(() => {
    // Janela aberta por cima de outra (ex.: nova diarista dentro do turno): o Esc fecha só a de cima.
    const eu = {}
    pilha.push(eu)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && pilha[pilha.length - 1] === eu) fechar.current() }
    document.addEventListener('keydown', esc)
    const antes = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.eq-x)')?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', esc)
      pilha.splice(pilha.indexOf(eu), 1)
      if (!pilha.length) document.body.style.overflow = ''
      antes?.focus?.()
    }
  }, [])
  // Portal no <body>: ancestrais com transform/desfoque prenderiam a janela fixa dentro deles.
  return createPortal(
    <div className="eq-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`eq-modal ${largo ? 'largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo} ref={ref}>
        <header>
          <div><h3>{titulo}</h3>{sub && <p>{sub}</p>}</div>
          <button className="eq-x" onClick={onClose} aria-label="Fechar">×</button>
        </header>
        <div className="eq-modal-corpo">{children}</div>
        {rodape && <footer>{rodape}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Pessoa({ c, sub }: { c: Pick<Colaborador, 'nome' | 'cor' | 'ativo'>; sub?: ReactNode }) {
  return (
    <span className="eq-pessoa">
      <i style={{ background: c.cor ?? 'var(--mute)' }} aria-hidden />
      <span><b>{c.nome}</b>{!c.ativo && <small> (inativo)</small>}{sub && <small className="eq-sub">{sub}</small>}</span>
    </span>
  )
}

/** Botão que copia a chave Pix (a cópia só acontece no clique). */
export function CopiarPix({ chave }: { chave: string | null }) {
  const [msg, setMsg] = useState<string>()
  if (!chave) return <span className="eq-mute">Sem chave Pix cadastrada</span>
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(chave)
      setMsg('Copiada!')
    } catch {
      setMsg('Não deu para copiar: selecione e copie à mão')
    }
    setTimeout(() => setMsg(undefined), 2500)
  }
  return (
    <span className="eq-pix">
      <code>{chave}</code>
      <button className="btn ghost eq-mini" onClick={copiar}>Copiar Pix</button>
      {msg && <small role="status">{msg}</small>}
    </span>
  )
}

/** Estado guardado neste navegador (localStorage), com valor inicial. */
export function useLocal<T>(chave: string, inicial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(chave)
      return s ? (JSON.parse(s) as T) : inicial
    } catch { return inicial }
  })
  const set = (novo: T) => {
    setV(novo)
    try { localStorage.setItem(chave, JSON.stringify(novo)) } catch { /* sem armazenamento */ }
  }
  return [v, set]
}

/** "65,50" → 65.5; vazio → null. */
export function lerNumero(s: string): number | null {
  const t = s.trim()
  if (!t) return null
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) ? n : null
}
export const mostrarNumero = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','))
