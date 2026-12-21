// Peças de tela compartilhadas do módulo CMV.
import { useMemo } from 'react'
import { Badge } from '../../ui/components'
import { number } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { carregarBase } from './api'
import { agruparFichas, type StatusCusto } from './calculo'
import type { BaseCmv, Insumo } from './tipos'

export function useBaseCmv() {
  const st = useAsync(carregarBase, [])
  const idx = useMemo(() => (st.data ? indexar(st.data) : null), [st.data])
  return { ...st, idx }
}

export type Indice = ReturnType<typeof indexar>
export function indexar(b: BaseCmv) {
  return {
    base: b,
    porProduto: agruparFichas(b.fichas),
    insumos: new Map(b.insumos.map((i) => [i.id, i])),
    produtos: new Map(b.produtos.map((p) => [p.id, p])),
    versao: new Map(b.versoes.map((v) => [v.produtoId, v])),
  }
}

const ROTULO: Record<StatusCusto, { t: string; tone: 'red' | 'ok' | 'warn' | 'mute' | 'blue' }> = {
  sem_ficha: { t: 'Sem ficha', tone: 'red' },
  ciclo: { t: 'Ficha em ciclo', tone: 'red' },
  sem_custo: { t: 'Sem custo', tone: 'red' },
  incompleto: { t: 'Custo incompleto', tone: 'warn' },
  estimado: { t: 'Tem estimativa', tone: 'warn' },
  confiavel: { t: 'Custo completo', tone: 'ok' },
}
export function StatusBadge({ s }: { s: StatusCusto }) {
  const r = ROTULO[s]
  return <Badge tone={r.tone}>{r.t}</Badge>
}
export const textoStatus = (s: StatusCusto) => ROTULO[s].t

export function qtd(q: number | null | undefined, unidade: string | null | undefined) {
  if (q == null) return '—'
  const u = (unidade ?? '').toLowerCase()
  if (u === 'g' && q >= 1000) return `${number(q / 1000)} kg`
  if (u === 'ml' && q >= 1000) return `${number(q / 1000)} L`
  return `${number(q)} ${unidade ?? ''}`.trim()
}

/** Custo por unidade de uso com 4 casas (ex.: R$ 0,0420/g). */
export function custoUnit(i: Pick<Insumo, 'custo' | 'unidadeUso'> | undefined) {
  if (!i || i.custo == null) return '—'
  return `R$ ${i.custo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}/${i.unidadeUso}`
}

export function AvisoEstimativa() {
  return (
    <span className="cmv-estim" title="O último preço registrado deste insumo foi marcado como estimativa">estimativa</span>
  )
}
