// Peças de tela usadas só pelo financeiro (montadas com os componentes compartilhados).
import type { ReactNode } from 'react'
import type { Compromisso, Lacuna } from '../../domain/contratos'
import { Badge, Card, Notice, Source } from '../../ui/components'
import { isDemo } from '../../lib/demo'

/** Lista "o que falta" para o número ser confiável. */
export function Lacunas({ itens }: { itens: Lacuna[] }) {
  if (!itens.length) return null
  return (
    <Card title="O que falta para este número ser confiável" sub="Lacunas de dados encontradas no banco" className="fin-lacunas">
      <ul className="fin-lac">
        {itens.map((l) => (
          <li key={l.dado}>
            <strong>{l.dado}</strong>
            <span>{l.impacto}</span>
            <span className="fin-como">Como resolver: {l.comoResolver}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Rodapé com fontes e aviso de dados de exemplo. */
export function Rodape({ fontes, children }: { fontes: string[]; children?: ReactNode }) {
  return (
    <Source>
      {fontes.join(', ')}.{isDemo() && ' Modo demonstração: números de exemplo, não são da Grillato.'} {children}
    </Source>
  )
}

export function AvisoDemo() {
  if (!isDemo()) return null
  return <Notice tone="info">Dados de exemplo para demonstração. Faça login para ver os números reais.</Notice>
}

export function StatusBadge({ c }: { c: Compromisso }) {
  if (c.origem === 'plano_custos_fixos') return <Badge tone="blue">previsto pelo plano</Badge>
  if (c.status === 'atrasado') return <Badge tone="red">atrasada</Badge>
  if (c.status === 'pago') return <Badge tone="ok">{c.tipo === 'pagar' ? 'paga' : 'recebida'}</Badge>
  if (c.status === 'cancelado') return <Badge>cancelada</Badge>
  return <Badge tone="warn">em aberto</Badge>
}

export const ORIGEM_LABEL: Record<string, string> = {
  lancamentos: 'Lançamentos',
  bi_caixa: 'Caixa (BI)',
  contas_a_pagar: 'Contas a pagar',
  contas_a_receber: 'Contas a receber',
  plano_custos_fixos: 'Plano de custos fixos',
}

/** Estilos próprios do financeiro (poucos; o resto vem de ui/styles.css). */
export const FinCss = () => (
  <style>{`
.fin-lac { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.fin-lac li { display: grid; gap: 2px; font-size: 14px; padding-left: 12px; border-left: 3px solid var(--warn); }
.fin-lac li span { color: var(--mute); }
.fin-como { font-size: 13px; }
.fin-filtros { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin-bottom: 14px; }
.fin-filtros .field { min-width: 150px; flex: 1 1 150px; max-width: 240px; }
.fin-stack { display: grid; gap: 14px; }
.fin-neg { color: var(--red); font-weight: 600; }
.fin-pos { color: var(--ok); }
.fin-chart { width: 100%; height: 300px; }
.fin-sub { color: var(--mute); font-size: 13px; }
.fin-flags { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 2px; }
tr.fin-dup, tr.fin-dup td { background: var(--red-soft); }
tr.fin-hoje td { background: var(--warn-soft); }
.fin-input-saldo { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
.fin-input-saldo .field { width: 220px; }
table.fin-wide { min-width: 980px; }
table.fin-wide td.nw { white-space: nowrap; }
.fin-hero-neg { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: baseline; }
.fin-hero-neg .value { font-size: clamp(28px, 4vw, 40px); }
@media (max-width: 640px) {
  table.fin-resp, table.fin-resp tbody, table.fin-resp tfoot, table.fin-resp tr, table.fin-resp td { display: block; min-width: 0; }
  table.fin-resp thead { display: none; }
  table.fin-resp tr { padding: 10px 0; border-bottom: 1px solid var(--line); display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; }
  table.fin-resp td { border: 0; padding: 0; }
  table.fin-resp td[data-l]::before { content: attr(data-l) ': '; color: var(--mute); font-size: 12px; }
  table.fin-resp td.r { grid-column: 2; grid-row: 1; font-weight: 600; font-size: 15px; }
  table.fin-resp td.main { grid-column: 1; grid-row: 1; font-weight: 600; }
  table.fin-resp td:not(.main):not(.r) { grid-column: 1 / -1; font-size: 13px; }
  table.fin-resp tfoot tr { display: flex; justify-content: space-between; }
  table.fin-resp tfoot th { border: 0; }
  table.fin-wide.fin-resp { min-width: 0; }
  table.fin-resp td.fin-opt { display: none; }
  table.fin-resp tr { grid-template-columns: 1fr auto; }
  table.fin-resp td.nw[data-l="Data"], table.fin-resp td[data-l="Categoria"], table.fin-resp td[data-l="Conta"] { display: inline; }
}
td .fin-nota { display: block; font-size: 12px; color: var(--warn); margin-top: 2px; }
`}</style>
)
