// Regras de cálculo do módulo Estoque (funções puras, testadas em regras.test.ts).
// Valor desconhecido é null, nunca zero.
import { addDays, parseYmd, ymd } from '../../lib/format'
import type { ItemContagem, ItemEstoque, LinhaFicha, Movimento } from './tipos'

const DIA = 86_400_000

/** Data local (YYYY-MM-DD) de um instante ISO. */
export const diaLocal = (iso: string) => ymd(new Date(iso))

/** Dias inteiros entre a data do instante e `hoje` (YYYY-MM-DD). */
export function diasDesde(iso: string, hoje: string): number {
  return Math.max(0, Math.round((parseYmd(hoje).getTime() - parseYmd(diaLocal(iso)).getTime()) / DIA))
}

/** Perda registrada pelo módulo (unidade de uso). Ignora saídas antigas lançadas em unidade de compra. */
const ehPerdaEmUso = (m: Movimento) => m.tipo === 'saida_perda' && (m.referenciaTipo === 'perda' || m.referenciaTipo === 'perda_estorno')

// ───────────── Saldo e cobertura ─────────────

/**
 * Consumo médio por dia (unidade de USO) nos `dias` anteriores a hoje (hoje fora da conta, pois está incompleto).
 * Soma baixas por venda (fichas técnicas) e perdas registradas.
 */
export function consumoMedioDia(insumoId: string, movimentos: Movimento[], hoje: string, dias = 28): number {
  const ini = addDays(hoje, -dias)
  let total = 0
  for (const m of movimentos) {
    if (m.insumoId !== insumoId) continue
    if (m.tipo !== 'saida_venda' && !ehPerdaEmUso(m)) continue
    const d = diaLocal(m.em)
    if (d < ini || d >= hoje) continue
    total += -m.quantidade
  }
  return Math.max(0, total) / dias
}

/**
 * Para quantos dias o saldo dá, no ritmo de consumo médio.
 * null = não dá para saber (sem saldo, sem fator ou sem consumo no período).
 */
export function coberturaDias(saldoCompra: number | null, fator: number | null, consumoUsoDia: number): number | null {
  if (saldoCompra == null || fator == null || !(fator > 0)) return null
  if (saldoCompra <= 0) return 0
  if (!(consumoUsoDia > 0)) return null
  return (saldoCompra * fator) / consumoUsoDia
}

/** Valor do saldo a preço de custo. null quando falta custo/fator ou o saldo está negativo (precisa conferir). */
export function valorSaldo(i: Pick<ItemEstoque, 'saldo' | 'fator' | 'custoUso'>): number | null {
  if (i.saldo == null || i.saldo < 0) return null
  if (i.saldo === 0) return 0
  if (i.fator == null || i.custoUso == null) return null
  return i.saldo * i.fator * i.custoUso
}

/** Último movimento de cada insumo (ISO). */
export function ultimosMovimentos(movimentos: Movimento[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of movimentos) {
    const u = out.get(m.insumoId)
    if (!u || m.em > u) out.set(m.insumoId, m.em)
  }
  return out
}

export type Situacao = 'negativo' | 'zerado' | 'abaixo_minimo' | 'parado' | 'sem_custo'

/**
 * Situações do item (pode ter mais de uma). Lista vazia = ok.
 * `diasParado` null = nenhum movimento desde o início dos dados carregados.
 */
export function situacoes(i: ItemEstoque, diasParado: number | null, limiteParado: number): Situacao[] {
  const s: Situacao[] = []
  if (i.saldo != null && i.saldo < 0) s.push('negativo')
  else if (i.saldo === 0) s.push('zerado')
  if (i.saldo != null && i.minimo != null && i.minimo > 0 && i.saldo >= 0 && i.saldo < i.minimo) s.push('abaixo_minimo')
  if (i.saldo != null && i.saldo > 0 && (diasParado == null || diasParado >= limiteParado)) s.push('parado')
  if (i.custoUso == null) s.push('sem_custo')
  return s
}

export type LinhaSaldo = {
  item: ItemEstoque
  valor: number | null
  consumoDia: number
  cobertura: number | null
  ultimoMov: string | null
  diasParado: number | null
  situacoes: Situacao[]
}

export function montarSaldo(itens: ItemEstoque[], movimentos: Movimento[], hoje: string, limiteParado = 30): LinhaSaldo[] {
  const ult = ultimosMovimentos(movimentos)
  return itens.map((item) => {
    const u = ult.get(item.id) ?? null
    const diasParado = u ? diasDesde(u, hoje) : null
    const consumoDia = consumoMedioDia(item.id, movimentos, hoje)
    return {
      item, valor: valorSaldo(item), consumoDia,
      cobertura: coberturaDias(item.saldo, item.fator, consumoDia),
      ultimoMov: u, diasParado, situacoes: situacoes(item, diasParado, limiteParado),
    }
  })
}

export type TotaisSaldo = { valor: number; itensComValor: number; itensSemValor: number; negativos: number; abaixo: number; semCusto: number }
export function totaisSaldo(linhas: LinhaSaldo[]): TotaisSaldo {
  const t: TotaisSaldo = { valor: 0, itensComValor: 0, itensSemValor: 0, negativos: 0, abaixo: 0, semCusto: 0 }
  for (const l of linhas) {
    if (l.valor == null) t.itensSemValor++
    else { t.valor += l.valor; t.itensComValor++ }
    if (l.situacoes.includes('negativo')) t.negativos++
    if (l.situacoes.includes('abaixo_minimo')) t.abaixo++
    if (l.situacoes.includes('sem_custo')) t.semCusto++
  }
  return t
}

// ───────────── Contagem ─────────────

export type Divergencia = { diferenca: number; valor: number | null }

/** Diferença contado − sistema (unidade de compra) e em R$. null = item ainda não contado. */
export function divergencia(i: Pick<ItemContagem, 'teorico' | 'contado' | 'fator' | 'custo'>): Divergencia | null {
  if (i.contado == null) return null
  const diferenca = arred(i.contado - i.teorico, 4)
  return { diferenca, valor: i.custo > 0 ? diferenca * (i.fator > 0 ? i.fator : 1) * i.custo : null }
}

export type ResumoContagem = {
  total: number
  contados: number
  divergentes: number
  /** R$ que apareceu a mais (contado > sistema). */
  sobra: number
  /** R$ que sumiu (contado < sistema), positivo. */
  falta: number
  /** sobra − falta. */
  liquido: number
  /** Itens contados com diferença mas sem custo: valor desconhecido. */
  divergentesSemCusto: number
}

export function resumoContagem(itens: ItemContagem[]): ResumoContagem {
  const r: ResumoContagem = { total: itens.length, contados: 0, divergentes: 0, sobra: 0, falta: 0, liquido: 0, divergentesSemCusto: 0 }
  for (const i of itens) {
    const d = divergencia(i)
    if (!d) continue
    r.contados++
    if (d.diferenca === 0) continue
    r.divergentes++
    if (d.valor == null) { r.divergentesSemCusto++; continue }
    if (d.valor > 0) r.sobra += d.valor
    else r.falta += -d.valor
  }
  r.liquido = r.sobra - r.falta
  return r
}

// ───────────── CMV real x teórico ─────────────

/** Foto do estoque numa contagem finalizada: quantidade contada (compra), fator e custo por uso. */
export type FotoEstoque = { em: string; itens: Map<string, { qtd: number; fator: number; custo: number }> }

export type LinhaCmv = {
  insumoId: string
  inicial: number | null
  compras: number
  comprasSemValor: number
  final: number | null
  real: number | null
  teorico: number
  vendasSemCusto: number
  perdas: number
  diferenca: number | null
}

export type ResultadoCmv = {
  linhas: LinhaCmv[]
  /** Somente itens com CMV real conhecido. */
  inicial: number
  compras: number
  final: number
  real: number
  teorico: number
  perdas: number
  diferenca: number
  /** diferença ÷ teórico. null se teórico = 0. */
  diferencaPct: number | null
  itensComparados: number
  itensSemCusto: string[]
  comprasSemValor: number
  vendasSemCusto: number
  /** true quando não há nenhuma lacuna acima. */
  completo: boolean
}

const valorFoto = (f: { qtd: number; fator: number; custo: number } | undefined) =>
  !f ? null : f.custo > 0 ? f.qtd * (f.fator > 0 ? f.fator : 1) * f.custo : f.qtd === 0 ? 0 : null

/**
 * CMV real = estoque inicial + compras − estoque final (das duas contagens);
 * CMV teórico = baixas pelas fichas técnicas (saida_venda) no mesmo intervalo.
 * Só entram itens contados nas DUAS contagens. Movimentos considerados: depois da inicial até a final.
 */
export function cmvRealTeorico(ini: FotoEstoque, fim: FotoEstoque, movimentos: Movimento[]): ResultadoCmv {
  const ids = [...ini.itens.keys()].filter((id) => fim.itens.has(id))
  const dentro = movimentos.filter((m) => m.em > ini.em && m.em <= fim.em)
  const linhas: LinhaCmv[] = ids.map((insumoId) => {
    const movs = dentro.filter((m) => m.insumoId === insumoId)
    let compras = 0, comprasSemValor = 0, teorico = 0, vendasSemCusto = 0, perdas = 0
    for (const m of movs) {
      if (m.tipo === 'entrada') {
        if (m.valor == null) comprasSemValor++
        else compras += m.valor
      } else if (m.tipo === 'saida_venda') {
        if (!(m.custoMomento && m.custoMomento > 0)) vendasSemCusto++
        teorico += Math.abs(m.valor ?? 0) // o banco grava o valor positivo e a quantidade negativa
      } else if (ehPerdaEmUso(m) && m.valor != null) {
        perdas += m.valor // positivo na perda, negativo no estorno
      }
    }
    const inicial = valorFoto(ini.itens.get(insumoId))
    const final = valorFoto(fim.itens.get(insumoId))
    const real = inicial == null || final == null ? null : inicial + compras - final
    return { insumoId, inicial, compras, comprasSemValor, final, real, teorico, vendasSemCusto, perdas, diferenca: real == null ? null : real - teorico }
  })
  const conhecidas = linhas.filter((l) => l.real != null)
  const soma = (f: (l: LinhaCmv) => number) => conhecidas.reduce((s, l) => s + f(l), 0)
  const teorico = soma((l) => l.teorico)
  const real = soma((l) => l.real ?? 0)
  const itensSemCusto = linhas.filter((l) => l.real == null).map((l) => l.insumoId)
  const comprasSemValor = linhas.reduce((s, l) => s + l.comprasSemValor, 0)
  const vendasSemCusto = linhas.reduce((s, l) => s + l.vendasSemCusto, 0)
  return {
    linhas: linhas.sort((a, b) => Math.abs(b.diferenca ?? 0) - Math.abs(a.diferenca ?? 0)),
    inicial: soma((l) => l.inicial ?? 0), compras: soma((l) => l.compras), final: soma((l) => l.final ?? 0),
    real, teorico, perdas: soma((l) => l.perdas),
    diferenca: real - teorico, diferencaPct: teorico > 0 ? (real - teorico) / teorico : null,
    itensComparados: ids.length, itensSemCusto, comprasSemValor, vendasSemCusto,
    completo: ids.length > 0 && !itensSemCusto.length && !comprasSemValor && !vendasSemCusto,
  }
}

// ───────────── Perdas: explodir produto pela ficha ─────────────

export type Explosao = { insumos: Map<string, number>; ciclo: boolean; semFicha: boolean }

/**
 * Quanto de cada insumo (unidade de uso) há em `qtd` unidades do produto, descendo pelas sub-receitas
 * (mesma regra da visão v_ficha_expandida). Ciclo = um produto usa ele mesmo.
 */
export function explodirProduto(produtoId: string, qtd: number, fichas: LinhaFicha[]): Explosao {
  const porProduto = new Map<string, LinhaFicha[]>()
  for (const f of fichas) porProduto.set(f.produtoId, [...(porProduto.get(f.produtoId) ?? []), f])
  const insumos = new Map<string, number>()
  let ciclo = false
  const descer = (pid: string, mult: number, caminho: string[]) => {
    if (caminho.includes(pid)) { ciclo = true; return }
    if (caminho.length >= 12) return
    for (const l of porProduto.get(pid) ?? []) {
      if (l.insumoId) insumos.set(l.insumoId, (insumos.get(l.insumoId) ?? 0) + l.quantidade * mult)
      else if (l.componenteId) descer(l.componenteId, l.quantidade * mult, [...caminho, pid])
    }
  }
  descer(produtoId, qtd, [])
  return { insumos, ciclo, semFicha: !(porProduto.get(produtoId)?.length) }
}

export type ValorPerda = { valor: number; semCusto: number; linhas: { insumoId: string; qtdUso: number; valor: number | null }[] }

/** Custo da perda (o que será baixado). Itens sem custo ficam fora do valor e são contados. */
export function valorPerda(qtdPorInsumo: Map<string, number>, custos: Map<string, number | null>): ValorPerda {
  const linhas = [...qtdPorInsumo].filter(([, q]) => q > 0).map(([insumoId, qtdUso]) => {
    const c = custos.get(insumoId) ?? null
    return { insumoId, qtdUso, valor: c != null && c > 0 ? qtdUso * c : null }
  })
  return { valor: linhas.reduce((s, l) => s + (l.valor ?? 0), 0), semCusto: linhas.filter((l) => l.valor == null).length, linhas }
}

/** Converte a quantidade digitada para unidade de uso. */
export function paraUso(qtd: number, unidade: 'uso' | 'compra', fator: number | null): number | null {
  if (!(qtd > 0)) return null
  if (unidade === 'uso') return qtd
  return fator && fator > 0 ? qtd * fator : null
}

// ───────────── Parados ─────────────

export type LinhaParado = { item: ItemEstoque; valor: number | null; diasParado: number | null; ultimoMov: string | null }

/** Itens com saldo positivo sem nenhum movimento há `dias` ou mais. Ordena pelo valor parado. */
export function parados(linhas: LinhaSaldo[], dias: number): LinhaParado[] {
  return linhas
    .filter((l) => l.item.saldo != null && l.item.saldo > 0 && (l.diasParado == null || l.diasParado >= dias))
    .map((l) => ({ item: l.item, valor: l.valor, diasParado: l.diasParado, ultimoMov: l.ultimoMov }))
    .sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1))
}

export function arred(v: number, casas = 2): number {
  const f = 10 ** casas
  return Math.round(v * f) / f
}

/** Converte texto digitado ("2,5", "2.5", "") em número. "" → null. NaN quando inválido. */
export function lerNumero(t: string): number | null {
  const s = t.trim().replace(/\s/g, '')
  if (!s) return null
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const v = Number(norm)
  return Number.isFinite(v) ? v : NaN
}
