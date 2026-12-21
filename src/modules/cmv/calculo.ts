// Regras de cálculo do CMV e do preço. Funções puras (testadas em calculo.test.ts).
// Regra do dono: estimativa nunca aparece como fato, e compra não é CMV:
// o CMV aqui é o custo dos ingredientes que a ficha técnica consome por unidade vendida.
import type { Insumo, LinhaFicha, Produto } from './tipos'

/** Ingrediente já "desmontado": quanto de cada insumo vai em 1 unidade do produto. */
export type ItemExpandido = { insumoId: string; quantidade: number }

const MAX_NIVEL = 12 // mesmo limite da visão v_ficha_expandida

export function agruparFichas(fichas: LinhaFicha[]): Map<string, LinhaFicha[]> {
  const m = new Map<string, LinhaFicha[]>()
  for (const f of fichas) {
    const l = m.get(f.produtoId)
    if (l) l.push(f)
    else m.set(f.produtoId, [f])
  }
  return m
}

/**
 * Desmonta a ficha (inclusive produtos usados como componente, ex.: molho da casa)
 * até chegar só em insumos. Soma quantidades do mesmo insumo. Detecta ciclo.
 */
export function expandirFicha(produtoId: string, porProduto: Map<string, LinhaFicha[]>): { itens: ItemExpandido[]; ciclo: boolean } {
  const soma = new Map<string, number>()
  let ciclo = false
  const visitar = (id: string, mult: number, caminho: string[]) => {
    if (caminho.includes(id) || caminho.length >= MAX_NIVEL) { ciclo = true; return }
    for (const l of porProduto.get(id) ?? []) {
      const q = l.quantidade * mult
      if (l.insumoId) soma.set(l.insumoId, (soma.get(l.insumoId) ?? 0) + q)
      else if (l.componenteId) visitar(l.componenteId, q, [...caminho, id])
    }
  }
  visitar(produtoId, 1, [])
  return { itens: [...soma].map(([insumoId, quantidade]) => ({ insumoId, quantidade })), ciclo }
}

export type StatusCusto = 'sem_ficha' | 'ciclo' | 'sem_custo' | 'incompleto' | 'estimado' | 'confiavel'

export type ResultadoCmv = {
  /** Soma das linhas com custo conhecido. null quando não há ficha ou nenhuma linha tem custo. */
  cmv: number | null
  /** true só quando todas as linhas têm custo (mesmo que alguma seja estimativa). */
  completo: boolean
  itens: number
  itensSemCusto: number
  itensEstimados: number
  /** Fração das linhas (já desmontadas) com custo conhecido. null sem ficha. */
  cobertura: number | null
  /** Parte do CMV que vem de custos marcados como estimativa. */
  valorEstimado: number
  status: StatusCusto
  linhas: { insumoId: string; quantidade: number; custoUnit: number | null; custoLinha: number | null; estimativa: boolean }[]
}

export const temCusto = (i: Pick<Insumo, 'custo'> | undefined): i is Insumo => !!i && i.custo != null && i.custo > 0

/** CMV de uma lista de ingredientes já desmontada. */
export function cmvDeItens(itens: ItemExpandido[], insumos: Map<string, Insumo>, ciclo = false): ResultadoCmv {
  if (!itens.length) {
    return { cmv: null, completo: false, itens: 0, itensSemCusto: 0, itensEstimados: 0, cobertura: null, valorEstimado: 0, status: ciclo ? 'ciclo' : 'sem_ficha', linhas: [] }
  }
  let soma = 0
  let comCusto = 0
  let estimados = 0
  let valorEstimado = 0
  const linhas = itens.map(({ insumoId, quantidade }) => {
    const ins = insumos.get(insumoId)
    if (!temCusto(ins)) return { insumoId, quantidade, custoUnit: null, custoLinha: null, estimativa: false }
    const custoLinha = quantidade * ins.custo!
    soma += custoLinha
    comCusto++
    if (ins.estimativa) { estimados++; valorEstimado += custoLinha }
    return { insumoId, quantidade, custoUnit: ins.custo, custoLinha, estimativa: ins.estimativa }
  })
  const semCusto = itens.length - comCusto
  const status: StatusCusto = ciclo ? 'ciclo' : comCusto === 0 ? 'sem_custo' : semCusto > 0 ? 'incompleto' : estimados > 0 ? 'estimado' : 'confiavel'
  return {
    cmv: comCusto === 0 ? null : arred(soma, 4),
    completo: semCusto === 0 && !ciclo,
    itens: itens.length,
    itensSemCusto: semCusto,
    itensEstimados: estimados,
    cobertura: comCusto / itens.length,
    valorEstimado: arred(valorEstimado, 4),
    status,
    linhas,
  }
}

export function cmvProduto(produtoId: string, porProduto: Map<string, LinhaFicha[]>, insumos: Map<string, Insumo>): ResultadoCmv {
  if (!porProduto.get(produtoId)?.length) return cmvDeItens([], insumos)
  const { itens, ciclo } = expandirFicha(produtoId, porProduto)
  return cmvDeItens(itens, insumos, ciclo)
}

/** CMV como fração do preço. null quando falta um dos dois. */
export function cmvPct(cmv: number | null, preco: number | null): number | null {
  if (cmv == null || preco == null || preco <= 0) return null
  return cmv / preco
}

// ───────────── Preço por canal ─────────────

export type CustosCanal = {
  /** Taxas da plataforma/meio de pagamento, em fração do preço (comissão, taxa online, cartão...). */
  taxas: number | null
  /** Impostos sobre a venda, fração do preço. */
  impostos: number | null
  /** Desconto/cupom médio dado no canal, fração do preço. */
  desconto: number
  /** Custo fixo por unidade além do CMV (ex.: embalagem), em R$. */
  extra: number
}

/**
 * Preço que entrega a margem de contribuição desejada (fração do preço de venda):
 *   preço × (1 − taxas − impostos − desconto) − CMV − extra = margem × preço
 *   preço = (CMV + extra) ÷ (1 − taxas − impostos − desconto − margem)
 * Devolve null quando falta dado ou quando a conta não fecha (taxas + margem ≥ 100%).
 */
export function precoParaMargem(cmv: number | null, margem: number | null, c: CustosCanal): number | null {
  if (cmv == null || margem == null || c.taxas == null || c.impostos == null) return null
  const den = 1 - c.taxas - c.impostos - c.desconto - margem
  if (den <= 0) return null
  return arred((cmv + c.extra) / den, 2)
}

/** Margem de contribuição (fração do preço) de um preço já praticado. */
export function margemDoPreco(preco: number | null, cmv: number | null, c: CustosCanal): number | null {
  if (preco == null || preco <= 0 || cmv == null || c.taxas == null || c.impostos == null) return null
  const sobra = preco * (1 - c.taxas - c.impostos - c.desconto) - cmv - c.extra
  return sobra / preco
}

/** Quanto sobra em R$ por unidade (margem de contribuição em reais). */
export function sobraEmReais(preco: number | null, cmv: number | null, c: CustosCanal): number | null {
  const m = margemDoPreco(preco, cmv, c)
  return m == null || preco == null ? null : arred(m * preco, 2)
}

// ───────────── Simulação de preço de insumo ─────────────

export type ImpactoProduto = {
  produto: Produto
  quantidade: number // do insumo por unidade do produto (já desmontado)
  cmvAntes: number | null
  cmvDepois: number | null
  diferenca: number | null
  pctAntes: number | null
  pctDepois: number | null
  completo: boolean
}

/** Produtos que usam o insumo (direto ou por componente) e o CMV antes/depois de um novo custo por unidade de uso. */
export function simularNovoCusto(insumoId: string, novoCusto: number | null, produtos: Produto[], porProduto: Map<string, LinhaFicha[]>, insumos: Map<string, Insumo>): ImpactoProduto[] {
  const base = insumos.get(insumoId)
  if (!base) return []
  const alterados = new Map(insumos)
  alterados.set(insumoId, { ...base, custo: novoCusto, estimativa: false })
  const out: ImpactoProduto[] = []
  for (const p of produtos) {
    if (!porProduto.has(p.id)) continue
    const { itens, ciclo } = expandirFicha(p.id, porProduto)
    const it = itens.find((i) => i.insumoId === insumoId)
    if (!it) continue
    const antes = cmvDeItens(itens, insumos, ciclo)
    const depois = cmvDeItens(itens, alterados, ciclo)
    out.push({
      produto: p,
      quantidade: it.quantidade,
      cmvAntes: antes.cmv,
      cmvDepois: depois.cmv,
      diferenca: antes.cmv != null && depois.cmv != null ? arred(depois.cmv - antes.cmv, 4) : null,
      pctAntes: cmvPct(antes.cmv, p.precoVenda),
      pctDepois: cmvPct(depois.cmv, p.precoVenda),
      completo: depois.completo,
    })
  }
  return out.sort((a, b) => Math.abs(b.diferenca ?? 0) - Math.abs(a.diferenca ?? 0))
}

/** Converte preço da unidade de compra (ex.: R$/kg) para custo por unidade de uso (R$/g). */
export function custoPorUso(precoCompra: number | null, fator: number | null): number | null {
  if (precoCompra == null || fator == null || fator <= 0) return null
  return precoCompra / fator
}

export function arred(v: number, casas = 2): number {
  const f = 10 ** casas
  return Math.round((v + Number.EPSILON) * f) / f
}

/** Soma frações; se alguma parcela é desconhecida (null), o total também é. */
export function somaOuNull(...vals: (number | null | undefined)[]): number | null {
  let s = 0
  for (const v of vals) {
    if (v == null || Number.isNaN(v)) return null
    s += v
  }
  return s
}

/** "12,5" → 0.125. Vazio ou inválido → null. */
export function lerPct(txt: string): number | null {
  const t = txt.trim().replace('%', '').replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n / 100 : null
}

/** "1.234,56" ou "12.5" → número. Vazio ou inválido → null. */
export function lerReais(txt: string): number | null {
  let t = txt.trim().replace(/^R\$\s*/, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
