// Conversão entre unidade de compra e unidade de uso de um insumo. Funções puras (conversao.test.ts).
// Regras do banco: insumos.estoque_atual e estoque_minimo ficam na UNIDADE DE COMPRA;
// insumos.custo_unitario fica por UNIDADE DE USO; fator_conversao = quantas unidades de uso vêm em 1 de compra.

export const UNIDADES_COMPRA = ['un', 'kg', 'g', 'l', 'ml', 'cx', 'pct', 'fd', 'dz', 'balde', 'frasco', 'maço', 'botijão']
export const UNIDADES_USO = ['g', 'ml', 'un']

const fmt = (n: number, casas = 3) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas })

/** Arredonda como o banco guarda (estoque numeric(10,3), custo numeric(10,4)). */
export const arred = (n: number, casas: number) => {
  const f = 10 ** casas
  return Math.round((n + Number.EPSILON * Math.sign(n)) * f) / f
}

/** "1 pct = 10 un". null quando falta unidade ou o fator não é válido. */
export function textoConversao(unidadeCompra: string | null | undefined, unidadeUso: string | null | undefined, fator: number | null | undefined): string | null {
  const c = (unidadeCompra ?? '').trim()
  const u = (unidadeUso ?? '').trim()
  if (!c || !u || fator == null || !Number.isFinite(fator) || fator <= 0) return null
  return `1 ${c} = ${fmt(fator, 4)} ${u}`
}

/** Lê número digitado com vírgula ou ponto ("1.000,5", "0,25", "10"). Vazio/ inválido → null. */
export function lerNumero(txt: string): number | null {
  let t = txt.trim().replace(/\s/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/**
 * Saldo em unidade de compra que mantém a MESMA quantidade física quando o fator muda.
 * Ex.: 2 fd de 500 un (= 1000 un) com fator novo 400 → 2,5 fd.
 */
export function converterSaldo(saldo: number, fatorAntigo: number, fatorNovo: number): number {
  if (!(fatorAntigo > 0) || !(fatorNovo > 0)) throw new Error('Fator de conversão precisa ser maior que zero.')
  return arred((saldo * fatorAntigo) / fatorNovo, 3)
}

/** Mudou algo que muda o significado do número guardado em estoque_atual? */
export function mudaSignificadoDoSaldo(antes: { unidadeCompra: string; fator: number }, depois: { unidadeCompra: string; fator: number }): boolean {
  return antes.fator !== depois.fator || antes.unidadeCompra.trim().toLowerCase() !== depois.unidadeCompra.trim().toLowerCase()
}

export type DecisaoSaldo = 'manter_quantidade' | 'manter_numero'

/**
 * Novo estoque_atual a gravar. 'manter_quantidade' (recomendado) converte pelo fator;
 * 'manter_numero' deixa o número como está (use só se o saldo já estava contado na unidade nova).
 */
export function novoSaldo(saldo: number, fatorAntigo: number, fatorNovo: number, decisao: DecisaoSaldo): number {
  return decisao === 'manter_quantidade' ? converterSaldo(saldo, fatorAntigo, fatorNovo) : saldo
}

/** Saldo em unidades de uso (quantidade física), para mostrar "antes/depois". */
export const saldoEmUso = (saldo: number, fator: number) => arred(saldo * fator, 3)

/** Preço de 1 unidade de compra a partir do custo por unidade de uso (o custo de uso não muda com o fator). */
export const precoCompra = (custoUso: number | null, fator: number | null) => (custoUso != null && fator != null && fator > 0 ? custoUso * fator : null)

export const formatarQtd = fmt
