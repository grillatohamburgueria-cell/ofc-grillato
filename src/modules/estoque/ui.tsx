// Peças de tela compartilhadas do módulo Estoque.
import { useMemo } from 'react'
import { Badge } from '../../ui/components'
import { number, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { carregarBase } from './api'
import { montarSaldo, type Situacao } from './regras'
import type { ItemEstoque } from './tipos'

export function useBaseEstoque(limiteParado = 30) {
  const st = useAsync(carregarBase, [])
  const linhas = useMemo(() => (st.data ? montarSaldo(st.data.itens, st.data.movimentos, today(), limiteParado) : null), [st.data, limiteParado])
  return { ...st, linhas }
}

const ROTULO: Record<Situacao, { t: string; tone: 'red' | 'ok' | 'warn' | 'mute' | 'blue' }> = {
  negativo: { t: 'Saldo negativo', tone: 'red' },
  zerado: { t: 'Zerado', tone: 'red' },
  abaixo_minimo: { t: 'Abaixo do mínimo', tone: 'warn' },
  parado: { t: 'Parado', tone: 'blue' },
  sem_custo: { t: 'Sem custo', tone: 'mute' },
}
export const textoSituacao = (s: Situacao) => ROTULO[s].t

export function Situacoes({ s, diasParado }: { s: Situacao[]; diasParado?: number | null }) {
  if (!s.length) return <Badge tone="ok">OK</Badge>
  return (
    <span className="est-selos">
      {s.map((x) => (
        <Badge key={x} tone={ROTULO[x].tone}>
          {x === 'parado' ? (diasParado == null ? 'Parado (sem movimento recente)' : `Parado há ${diasParado} dias`) : ROTULO[x].t}
        </Badge>
      ))}
    </span>
  )
}

/** Quantidade em unidade de compra (ex.: "2,5 kg"). */
export const qtdCompra = (q: number | null | undefined, i: Pick<ItemEstoque, 'unidadeCompra'>) => (q == null ? '—' : `${number(q)} ${i.unidadeCompra}`)

/** Quantidade em unidade de uso, abreviando g→kg e ml→L. */
export function qtdUso(q: number | null | undefined, unidade: string) {
  if (q == null) return '—'
  const u = unidade.toLowerCase()
  if (u === 'g' && Math.abs(q) >= 1000) return `${number(q / 1000)} kg`
  if (u === 'ml' && Math.abs(q) >= 1000) return `${number(q / 1000)} L`
  return `${number(q)} ${unidade}`
}

export const dias = (d: number | null) => (d == null ? '—' : d >= 99 ? '99+ dias' : `${number(Math.floor(d * 10) / 10)} ${d >= 1 && d < 2 ? 'dia' : 'dias'}`)

/** Converte texto digitado ("2,5", "2.5", "") em número. "" → null. NaN quando inválido. */
export function lerNumero(t: string): number | null {
  const s = t.trim().replace(/\s/g, '')
  if (!s) return null
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const v = Number(norm)
  return Number.isFinite(v) ? v : NaN
}

// Nome de quem está na cozinha: mesmo lembrete do módulo Operação (preferência que sobrevive ao sair).
const CHAVE_RESP = 'gos-operacao-responsavel'
export const lerResponsavel = () => { try { return localStorage.getItem(CHAVE_RESP) ?? '' } catch { return '' } }
export const gravarResponsavel = (n: string) => { try { localStorage.setItem(CHAVE_RESP, n.trim().slice(0, 60)) } catch { /* sem armazenamento */ } }

export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
