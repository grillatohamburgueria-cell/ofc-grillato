// Peças visuais do diagnóstico. Usam os componentes e classes de src/ui.
import { useState, type ReactNode } from 'react'
import { useAsync } from '../../lib/useAsync'
import { money } from '../../lib/format'
import { Badge, Card, Empty, ErrorBox, Loading, PageHead, Source } from '../../ui/components'
import type { Lacuna } from '../../domain/contratos'
import { entradaComCache } from './data'
import { barrasCascata, type PassoCascata, type Severidade } from './motor'
import type { EntradaDiagnostico } from './tipos'
import './diagnostico.css'

/** Carrega a entrada do diagnóstico (com cache entre as telas) e mostra carregando/erro. */
export function ComDiagnostico({ titulo, sub, acoes, children }: { titulo: string; sub?: ReactNode; acoes?: (e: EntradaDiagnostico) => ReactNode; children: (e: EntradaDiagnostico) => ReactNode }) {
  const [n, setN] = useState(0)
  const st = useAsync(() => entradaComCache(n > 0), [n])
  const recarregar = <button className="btn ghost" onClick={() => setN((x) => x + 1)} disabled={st.loading}>Recarregar</button>
  return (
    <>
      <PageHead title={titulo} sub={sub} actions={<>{st.data && acoes?.(st.data)}{recarregar}</>} />
      {st.loading && !st.data ? <Loading /> : st.error ? <ErrorBox error={st.error} /> : st.data ? (
        <>{children(st.data)}</>
      ) : null}
    </>
  )
}

/** Bloco sem dado: diz o que falta. */
export function Lacuna({ titulo, falta, sub }: { titulo: string; falta: ReactNode; sub?: ReactNode }) {
  return (
    <Card title={titulo} sub={sub}>
      <Empty>Sem dado suficiente. Falta: {falta}</Empty>
    </Card>
  )
}

export const Fonte = ({ f }: { f: string[] }) => <Source>{f.length ? [...new Set(f)].join(', ') : '—'}</Source>

export function SelSeveridade({ s }: { s: Severidade | null }) {
  if (!s) return null
  const m = { critica: ['red', 'Crítico'], alta: ['red', 'Alta'], media: ['warn', 'Média'], baixa: ['blue', 'Baixa'] } as const
  return <Badge tone={m[s][0]}>{m[s][1]}</Badge>
}

export function Cascata({ passos }: { passos: PassoCascata[] }) {
  const bs = barrasCascata(passos)
  const min = Math.min(0, ...bs.map((b) => Math.min(b.ini, b.fim)))
  const max = Math.max(1, ...bs.map((b) => Math.max(b.ini, b.fim)))
  const pos = (v: number) => ((v - min) / (max - min)) * 100
  return (
    <div className="dg-wf" role="list">
      {bs.map((b, i) => {
        const tot = b.tipo !== 'delta'
        const cls = tot ? (b.valor < 0 ? 'neg' : '') : b.valor < 0 ? 'neg' : 'pos'
        const l = pos(Math.min(b.ini, b.fim)), w = pos(Math.max(b.ini, b.fim)) - l
        return (
          <div className={`row ${tot ? 'tot' : ''}`} role="listitem" key={i}>
            <span className="lbl">{tot ? '' : b.valor < 0 ? '− ' : '+ '}{b.rotulo}{b.nota && <span className="nota">{b.nota}</span>}</span>
            <span className="track" aria-hidden="true">
              {min < 0 && <span className="zero" style={{ left: `${pos(0)}%` }} />}
              <span className={`bar ${cls}`} style={{ left: `${l}%`, width: `${w}%` }} />
            </span>
            <span className={`val ${b.valor < 0 ? 'neg' : ''}`}>{tot ? money(b.valor) : `${b.valor < 0 ? '−' : '+'} ${money(Math.abs(b.valor))}`}</span>
          </div>
        )
      })}
    </div>
  )
}

export function ListaLacunas({ itens }: { itens: Lacuna[] }) {
  if (!itens.length) return <Empty>Nenhuma lacuna registrada.</Empty>
  return (
    <ul className="dg-lacunas">
      {itens.map((l, i) => <li key={i}><b>{l.dado}.</b> {l.impacto} <span>Como resolver: {l.comoResolver}</span></li>)}
    </ul>
  )
}
