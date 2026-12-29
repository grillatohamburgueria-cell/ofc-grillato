// Regras de cálculo da Produção de sub-receita em lote (funções puras, testadas em producao.test.ts).
//
// Unidades (iguais às do banco, ver migração 20261228120000):
// - rendimento e quantidades das receitas: UNIDADE DE USO do insumo (g, ml, un)
// - saldo do insumo: UNIDADE DE COMPRA (kg, pct...). Saldo em uso = saldo × fator.
// - custo do insumo: R$ por UNIDADE DE USO.
import { arred } from './regras'
import type { ItemEstoque, SubReceita } from './tipos'

/** Uma linha do que vai sair do estoque ao bater o lote. */
export type ConsumoLinha = {
  insumoId: string
  /** Quantidade consumida, em unidade de USO. */
  qtdUso: number
  custoUso: number | null
  /** qtdUso × custoUso (null = insumo sem custo). */
  valor: number | null
  /** Saldo atual do insumo em unidade de USO (null = saldo desconhecido). */
  saldoUso: number | null
  /** false = o saldo não cobre o consumo deste lote. */
  suficiente: boolean
}

export type PreviaProducao = {
  consumo: ConsumoLinha[]
  /** Soma dos insumos com custo. */
  custoTotal: number
  /** Quantos insumos de entrada estão sem custo (custoTotal fica incompleto). */
  semCusto: number
  /** Quantos insumos não têm saldo suficiente para o lote. */
  insuficientes: number
  /** Rendimento esperado creditado no estoque, em unidade de USO. */
  rendimentoUso: number
  /** R$ por unidade de USO do item produzido (null = algum insumo sem custo). */
  custoUnitUso: number | null
}

/** Saldo do insumo convertido para unidade de USO (null = sem saldo ou sem fator). */
export function saldoEmUso(i: Pick<ItemEstoque, 'saldo' | 'fator'>): number | null {
  if (i.saldo == null) return null
  const fator = i.fator == null || i.fator <= 0 ? 1 : i.fator
  return i.saldo * fator
}

/**
 * Prévia do que acontece ao bater `lotes` lotes da receita `sub`.
 * `itens` = catálogo de insumos por id (para custo, saldo e fator).
 */
export function previaProducao(sub: SubReceita, lotes: number, itens: Map<string, ItemEstoque>): PreviaProducao {
  const consumo: ConsumoLinha[] = sub.insumos.map((li) => {
    const it = itens.get(li.insumoId)
    const qtdUso = arred(li.quantidadeUso * lotes, 6)
    const custoUso = it?.custoUso ?? null
    const valor = custoUso != null ? arred(qtdUso * custoUso, 4) : null
    const saldoUso = it ? saldoEmUso(it) : null
    return { insumoId: li.insumoId, qtdUso, custoUso, valor, saldoUso, suficiente: saldoUso != null && saldoUso >= qtdUso }
  })
  const semCusto = consumo.filter((l) => l.valor == null).length
  const custoTotal = arred(consumo.reduce((s, l) => s + (l.valor ?? 0), 0), 4)
  const insuficientes = consumo.filter((l) => !l.suficiente).length
  const rendimentoUso = arred(sub.rendimentoUso * lotes, 6)
  const custoUnitUso = semCusto === 0 && rendimentoUso > 0 ? arred(custoTotal / rendimentoUso, 6) : null
  return { consumo, custoTotal, semCusto, insuficientes, rendimentoUso, custoUnitUso }
}

export type Rendimento = {
  esperadoUso: number
  realUso: number
  /** esperado − real (positivo = perdeu; negativo = rendeu mais que o previsto). */
  perdaUso: number
  /** perda ÷ esperado (null quando o esperado é zero). */
  perdaPct: number | null
}

/** Rendimento/perda de um lote: compara o esperado com o que saiu de fato. */
export function rendimento(esperadoUso: number, realUso: number | null): Rendimento {
  const real = realUso ?? esperadoUso
  const perdaUso = arred(esperadoUso - real, 6)
  return { esperadoUso, realUso: real, perdaUso, perdaPct: esperadoUso > 0 ? perdaUso / esperadoUso : null }
}
