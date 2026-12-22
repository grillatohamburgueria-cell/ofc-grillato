// Regras da Entrada rápida (mercadoria sem nota fiscal importada). Funções puras, testadas em entrada.test.ts.
//
// Unidades (iguais às do banco, ver migração 20261222010000):
// - quantidade da linha: UNIDADE DE COMPRA (a do saldo: kg, fardo, pct...)
// - cada bipe soma o "fator" do código (quantas unidades de compra vêm na embalagem bipada)
// - preço digitado: total pago pela linha OU preço por unidade de COMPRA
// - custo do insumo: R$ por UNIDADE DE USO (g, ml, un) = total ÷ (quantidade × fator de conversão)
// - custo médio ponderado igual ao do banco (fn_entrada_rapida / fn_entrada_nota_fiscal)
import { lerNumero } from './regras'

export type ModoPreco = 'total' | 'unitario'

export type LinhaEntrada = {
  insumoId: string
  /** Quantidade em unidade de compra (vale quando qtdTxt é null). */
  qtd: number
  /** Texto digitado no campo; null = mostra `qtd` formatada (depois de um bipe). */
  qtdTxt: string | null
  modo: ModoPreco
  valorTxt: string
  /** Quantos bipes somaram nesta linha. */
  bipes: number
}

/** Insumo como a entrada precisa (custo por unidade de uso, saldo e fator). */
export type InsumoEntrada = { id: string; fator: number | null; custoUso: number | null; saldo: number | null }

/** Limite de desvio do preço novo para o custo atual antes de avisar. */
export const LIMITE_DESVIO = 0.3

const arred = (v: number, casas: number) => Math.round(v * 10 ** casas) / 10 ** casas

/** "2,5" para mostrar no campo (até 4 casas, sem separador de milhar). */
export const fmtQtd = (n: number) => String(arred(n, 4)).replace('.', ',')

/** Quantidade atual da linha (null = texto inválido ou vazio). */
export function qtdDaLinha(l: Pick<LinhaEntrada, 'qtd' | 'qtdTxt'>): number | null {
  if (l.qtdTxt == null) return l.qtd
  const v = lerNumero(l.qtdTxt)
  return v == null || Number.isNaN(v) ? null : v
}

const linhaNova = (insumoId: string, qtd: number, bipes: number): LinhaEntrada => ({ insumoId, qtd, qtdTxt: null, modo: 'total', valorTxt: '', bipes })

/**
 * Um bipe: soma o fator do código na linha do insumo (ou cria a linha). A linha bipada vai para o topo.
 * Se o campo estava inválido/vazio, começa do zero.
 */
export function somarBipe(linhas: LinhaEntrada[], insumoId: string, fator: number): LinhaEntrada[] {
  const f = fator > 0 && Number.isFinite(fator) ? fator : 1
  const atual = linhas.find((l) => l.insumoId === insumoId)
  const resto = linhas.filter((l) => l.insumoId !== insumoId)
  if (!atual) return [linhaNova(insumoId, f, 1), ...resto]
  const base = qtdDaLinha(atual) ?? 0
  return [{ ...atual, qtd: Math.max(0, base) + f, qtdTxt: null, bipes: atual.bipes + 1 }, ...resto]
}

/** Escolheu pela busca: cria a linha com 1 (ou só leva para o topo se já existe). */
export function adicionarInsumo(linhas: LinhaEntrada[], insumoId: string): LinhaEntrada[] {
  const atual = linhas.find((l) => l.insumoId === insumoId)
  if (atual) return [atual, ...linhas.filter((l) => l !== atual)]
  return [linhaNova(insumoId, 1, 0), ...linhas]
}

/** Valor digitado: null = vazio; NaN = inválido. */
function valorDigitado(l: Pick<LinhaEntrada, 'valorTxt'>): number | null {
  return lerNumero(l.valorTxt)
}

/** Total em R$ da linha. null = sem valor (vazio ou zero). NaN = número inválido. */
export function totalDaLinha(l: LinhaEntrada): number | null {
  const v = valorDigitado(l)
  if (v == null) return null
  if (Number.isNaN(v) || v < 0) return NaN
  if (v === 0) return null
  if (l.modo === 'total') return v
  const q = qtdDaLinha(l)
  return q == null || q <= 0 ? NaN : arred(v * q, 4)
}

/** R$ por unidade de USO desta compra. Sem fator de conversão cadastrado, vale 1 (igual ao banco). */
export function custoPorUso(total: number, qtdCompra: number, fator: number | null): number | null {
  const qUso = qtdCompra * (fator && fator > 0 ? fator : 1)
  return qUso > 0 && total >= 0 ? total / qUso : null
}

/** R$ por unidade de COMPRA desta compra. */
export const precoPorCompra = (total: number, qtdCompra: number) => (qtdCompra > 0 ? total / qtdCompra : null)

/**
 * Custo médio ponderado por unidade de USO depois da entrada (mesma conta do banco):
 * saldo negativo conta como zero; sem valor não mexe no custo; sem custo/saldo anterior vale o preço novo.
 */
export function custoMedio(i: Omit<InsumoEntrada, 'id'>, qtdCompra: number, total: number | null): number | null {
  const custo = i.custoUso && i.custoUso > 0 ? i.custoUso : 0
  const fator = i.fator && i.fator > 0 ? i.fator : 1
  if (total == null) return custo || null
  const qUso = qtdCompra * fator
  if (!(qUso > 0)) return custo || null
  const vu = total / qUso
  const saldoUso = Math.max(i.saldo ?? 0, 0) * fator
  if (saldoUso > 0 && custo > 0) return arred((saldoUso * custo + qUso * vu) / (saldoUso + qUso), 6)
  return arred(vu, 6)
}

/** Quanto o preço novo (por uso) se afasta do custo atual: 0,45 = 45% acima; -0,2 = 20% abaixo. null = sem custo atual. */
export function desvio(novoUso: number | null, atualUso: number | null): number | null {
  if (novoUso == null || !(atualUso && atualUso > 0)) return null
  return novoUso / atualUso - 1
}
export const desvioAlto = (d: number | null) => d != null && Math.abs(d) > LIMITE_DESVIO

export type Analise = {
  insumoId: string
  qtd: number | null
  total: number | null
  /** R$ por unidade de uso desta compra. */
  custoUsoNovo: number | null
  /** Custo médio que o insumo vai ficar. */
  custoMedio: number | null
  desvio: number | null
  erro: string | null
  semValor: boolean
}

export function analisarLinha(l: LinhaEntrada, i: InsumoEntrada | undefined): Analise {
  const qtd = qtdDaLinha(l)
  const total = totalDaLinha(l)
  let erro: string | null = null
  if (!i) erro = 'Insumo não encontrado (pode ter sido desativado).'
  else if (qtd == null || qtd <= 0) erro = 'Quantidade precisa ser maior que zero.'
  else if (qtd > 100000) erro = 'Quantidade grande demais. Confira.'
  else if (total != null && Number.isNaN(total)) erro = 'Valor inválido.'
  else if (total != null && total > 1000000) erro = 'Valor grande demais. Confira.'
  const ok = !erro && qtd != null && i
  const totalOk = ok && total != null && !Number.isNaN(total) ? total : null
  const custoUsoNovo = ok && totalOk != null ? custoPorUso(totalOk, qtd!, i!.fator) : null
  return {
    insumoId: l.insumoId, qtd, total: totalOk, custoUsoNovo,
    custoMedio: ok ? custoMedio(i!, qtd!, totalOk) : null,
    desvio: desvio(custoUsoNovo, i?.custoUso ?? null),
    erro, semValor: !erro && totalOk == null,
  }
}

export type Resumo = { itens: number; total: number; semValor: number; comErro: number; comAviso: number }
export function resumir(a: Analise[]): Resumo {
  return {
    itens: a.length,
    total: arred(a.reduce((s, x) => s + (x.total ?? 0), 0), 2),
    semValor: a.filter((x) => x.semValor).length,
    comErro: a.filter((x) => x.erro).length,
    comAviso: a.filter((x) => desvioAlto(x.desvio)).length,
  }
}

export type ItemEnvio = { insumo_id: string; quantidade: number; valor_total: number | null }
/** O que vai para o banco (só chame sem erros). Uma linha por item: o banco aplica em ordem, então o custo médio fica certo. */
export function paraEnvio(a: Analise[]): ItemEnvio[] {
  return a.filter((x) => !x.erro && x.qtd != null).map((x) => ({ insumo_id: x.insumoId, quantidade: arred(x.qtd!, 6), valor_total: x.total }))
}

/** Id do lote (trava de envio duplicado no banco). */
export function novoLote(): string {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  if (c?.getRandomValues) c.getRandomValues(b); else for (let k = 0; k < 16; k++) b[k] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
