import type { ReactNode } from 'react'

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  )
}

export function Card({ title, sub, right, children, className = '' }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && (
        <header>
          <div>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export type Tone = 'bad' | 'good' | 'warn' | 'hero' | undefined
/** Indicador numérico. value já formatado; "—" quando o dado não existe. */
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function Badge({ tone = 'mute', children }: { tone?: 'red' | 'ok' | 'warn' | 'mute' | 'blue'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Notice({ tone, children }: { tone?: 'red' | 'ok' | 'info'; children: ReactNode }) {
  return <div className={`notice ${tone ?? ''}`}>{children}</div>
}

/** Use quando faltar dado. Diga qual dado falta e onde cadastrar. Nunca mostre zero no lugar. */
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

/** Rodapé que diz de onde veio o número (tabelas/visões do banco). */
export function Source({ children }: { children: ReactNode }) {
  return <div className="source">Fonte: {children}</div>
}

export function Loading() {
  return <div className="empty" role="status">Carregando…</div>
}

export function ErrorBox({ error }: { error: string }) {
  return <Notice tone="red">Não foi possível carregar os dados: {error}</Notice>
}

/** Barras horizontais: [{label, value, tone}] com valor já formatado em text. */
export function Bars({ rows, max }: { rows: { label: string; value: number; text: string; tone?: 'red' | 'ok' | 'warn' }[]; max?: number }) {
  const m = max ?? Math.max(1, ...rows.map((r) => Math.abs(r.value)))
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="row" key={r.label}>
          <span>{r.label}</span>
          <span className="track"><span className={`fill ${r.tone ?? ''}`} style={{ width: `${Math.min(100, (100 * Math.abs(r.value)) / m)}%`, display: 'block' }} /></span>
          <span className="num">{r.text}</span>
        </div>
      ))}
    </div>
  )
}
