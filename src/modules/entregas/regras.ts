// Regras de cálculo das entregas (funções puras, testadas em regras.test.ts).
// - Quanto pagar a cada entregador (por entrega fixa, por faixa de km, por bairro, com ou sem diária).
// - Taxa cobrada do cliente x custo pago ao motoboy.
// - Sugestão de taxa por bairro/faixa que cobre o custo (é SUGESTÃO, não preço oficial).

export type ModoRegra = 'fixo' | 'km' | 'bairro'
export type FaixaKm = { ateKm: number; valor: number }
export type ValorBairro = { bairro: string; valor: number }

export type RegraPagamento = {
  id?: string
  colaboradorId: string
  modo: ModoRegra
  /** Valor fixo por dia trabalhado (dia com ao menos uma entrega). 0 = sem diária. */
  diaria: number
  /** Modo 'fixo': valor por entrega. */
  valorEntrega: number | null
  /** Modo 'km': acima da última faixa. Modo 'bairro': bairro fora da lista. null = sem valor (fica pendente). */
  valorPadrao: number | null
  faixasKm: FaixaKm[]
  bairros: ValorBairro[]
  vigenteDesde: string
  observacao?: string | null
}

export type Entrega = {
  id: string
  data: string
  numeroPedido: string | null
  canal: string | null
  quemEntregou: 'loja' | 'plataforma'
  colaboradorId: string | null
  bairro: string | null
  distanciaKm: number | null
  taxaCobrada: number | null
  /** Valor gravado quando o pagamento foi gerado. */
  valorPago: number | null
  pagamentoId: string | null
  observacao?: string | null
  /** 'foody' = criada sozinha pelo aviso do Foody Delivery. */
  origem?: 'manual' | 'foody'
  /** Nome do entregador como veio do Foody. */
  entregadorFoody?: string | null
  coletadoEm?: string | null
  entregueEm?: string | null
}

export const round2 = (v: number) => Math.round(v * 100) / 100

/** Bairro sem acento e em minúsculas, para comparar "Centro" com "centro ". */
export function normBairro(b: string | null | undefined): string {
  return (b ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Faixas em ordem crescente, sem valores inválidos. */
export function faixasOrdenadas(f: FaixaKm[]): FaixaKm[] {
  return f.filter((x) => Number.isFinite(x.ateKm) && x.ateKm > 0 && Number.isFinite(x.valor) && x.valor >= 0).sort((a, b) => a.ateKm - b.ateKm)
}

/** Rótulo da faixa em que a distância cai: "até 3 km", "3 a 5 km", "acima de 8 km". */
export function rotuloFaixa(km: number | null, faixas: FaixaKm[]): string {
  if (km == null) return 'distância desconhecida'
  const fs = faixasOrdenadas(faixas)
  let ant = 0
  for (const f of fs) {
    if (km <= f.ateKm) return ant === 0 ? `até ${fmtKm(f.ateKm)} km` : `${fmtKm(ant)} a ${fmtKm(f.ateKm)} km`
    ant = f.ateKm
  }
  return fs.length ? `acima de ${fmtKm(ant)} km` : 'sem faixas'
}
const fmtKm = (v: number) => String(v).replace('.', ',')

/** Regra vigente do entregador numa data (a mais recente com vigente_desde <= data). */
export function regraVigente(regras: RegraPagamento[], colaboradorId: string, data: string): RegraPagamento | null {
  return regras
    .filter((r) => r.colaboradorId === colaboradorId && r.vigenteDesde <= data)
    .sort((a, b) => (a.vigenteDesde < b.vigenteDesde ? 1 : -1))[0] ?? null
}

/** Valor de UMA entrega pela regra (sem a diária). null = não dá para calcular (falta distância/bairro sem valor padrão). */
export function valorDaEntrega(regra: RegraPagamento, e: Pick<Entrega, 'bairro' | 'distanciaKm'>): number | null {
  if (regra.modo === 'fixo') return regra.valorEntrega
  if (regra.modo === 'km') {
    if (e.distanciaKm == null) return null
    for (const f of faixasOrdenadas(regra.faixasKm)) if (e.distanciaKm <= f.ateKm) return f.valor
    return regra.valorPadrao
  }
  const b = normBairro(e.bairro)
  const achou = b ? regra.bairros.find((x) => normBairro(x.bairro) === b) : undefined
  return achou ? achou.valor : regra.valorPadrao
}

export type DiaPagamento = {
  data: string
  entregas: number
  diaria: number
  valorEntregas: number
  /** Entregas sem valor calculável (somam como pendência, não como zero). */
  semValor: number
  total: number
}

export type CalculoEntregador = {
  colaboradorId: string
  dias: DiaPagamento[]
  entregas: number
  /** Total conhecido (diárias + entregas com valor). */
  total: number
  /** Entregas sem regra ou sem valor: o total fica incompleto. */
  semValor: number
  semRegra: boolean
  /** Valor por entrega (sem diária), na ordem das entregas recebidas; null = sem valor. */
  porEntrega: Map<string, number | null>
}

/**
 * Quanto pagar a um entregador por um conjunto de entregas (já filtradas: dele, feitas pela loja, ainda não pagas).
 * Diária: conta uma vez por dia com ao menos uma entrega, pela regra vigente no dia.
 */
export function calcularEntregador(colaboradorId: string, entregas: Entrega[], regras: RegraPagamento[]): CalculoEntregador {
  const minhas = entregas.filter((e) => e.colaboradorId === colaboradorId && e.quemEntregou === 'loja')
  const porData = new Map<string, Entrega[]>()
  for (const e of minhas) porData.set(e.data, [...(porData.get(e.data) ?? []), e])
  const porEntrega = new Map<string, number | null>()
  const dias: DiaPagamento[] = []
  let semRegra = false
  for (const data of [...porData.keys()].sort()) {
    const lista = porData.get(data)!
    const regra = regraVigente(regras, colaboradorId, data)
    if (!regra) {
      semRegra = true
      for (const e of lista) porEntrega.set(e.id, null)
      dias.push({ data, entregas: lista.length, diaria: 0, valorEntregas: 0, semValor: lista.length, total: 0 })
      continue
    }
    let valor = 0, semValor = 0
    for (const e of lista) {
      const v = valorDaEntrega(regra, e)
      porEntrega.set(e.id, v)
      if (v == null) semValor++
      else valor += v
    }
    const diaria = regra.diaria || 0
    dias.push({ data, entregas: lista.length, diaria, valorEntregas: round2(valor), semValor, total: round2(diaria + valor) })
  }
  return {
    colaboradorId, dias, entregas: minhas.length,
    total: round2(dias.reduce((s, d) => s + d.total, 0)),
    semValor: dias.reduce((s, d) => s + d.semValor, 0),
    semRegra, porEntrega,
  }
}

/**
 * Custo de cada entrega feita pela loja: valor da entrega + parte da diária daquele dia (diária dividida
 * igualmente entre as entregas do entregador no dia). Entrega já paga usa o valor gravado (valor_pago) + a parte da diária.
 * null = custo desconhecido (sem regra/valor).
 */
export function custoPorEntrega(entregas: Entrega[], regras: RegraPagamento[]): Map<string, number | null> {
  const out = new Map<string, number | null>()
  const loja = entregas.filter((e) => e.quemEntregou === 'loja' && e.colaboradorId)
  const grupos = new Map<string, Entrega[]>()
  for (const e of loja) {
    const k = `${e.colaboradorId}|${e.data}`
    grupos.set(k, [...(grupos.get(k) ?? []), e])
  }
  for (const lista of grupos.values()) {
    const { colaboradorId, data } = lista[0]
    const regra = regraVigente(regras, colaboradorId!, data)
    const parteDiaria = regra && regra.diaria ? regra.diaria / lista.length : 0
    for (const e of lista) {
      const base = e.valorPago != null ? e.valorPago : regra ? valorDaEntrega(regra, e) : null
      out.set(e.id, base == null ? null : round2(base + parteDiaria))
    }
  }
  return out
}

export type ComparativoTaxa = {
  entregasLoja: number
  entregasPlataforma: number
  /** Taxa de entrega cobrada dos clientes nas entregas feitas pela loja (só as com taxa conhecida). */
  taxaCobrada: number
  /** Custo conhecido com motoboy (entregas + diárias). */
  custo: number
  /** Entregas da loja sem custo calculável. */
  semCusto: number
  /** Entregas da loja sem taxa registrada. */
  semTaxa: number
  /** custo - taxa. Positivo = a loja banca a diferença; negativo = a taxa cobre e sobra. null se faltar dado. */
  diferenca: number | null
  custoMedio: number | null
  taxaMedia: number | null
}

export function comparativoTaxa(entregas: Entrega[], regras: RegraPagamento[]): ComparativoTaxa {
  const custos = custoPorEntrega(entregas, regras)
  const loja = entregas.filter((e) => e.quemEntregou === 'loja')
  let taxa = 0, custo = 0, semCusto = 0, semTaxa = 0, nCusto = 0, nTaxa = 0
  for (const e of loja) {
    if (e.taxaCobrada == null) semTaxa++
    else { taxa += e.taxaCobrada; nTaxa++ }
    const c = custos.get(e.id)
    if (c == null) semCusto++
    else { custo += c; nCusto++ }
  }
  const completo = loja.length > 0 && semCusto === 0 && semTaxa === 0
  return {
    entregasLoja: loja.length,
    entregasPlataforma: entregas.filter((e) => e.quemEntregou === 'plataforma').length,
    taxaCobrada: round2(taxa), custo: round2(custo), semCusto, semTaxa,
    diferenca: completo ? round2(custo - taxa) : null,
    custoMedio: nCusto ? round2(custo / nCusto) : null,
    taxaMedia: nTaxa ? round2(taxa / nTaxa) : null,
  }
}

export type SugestaoTaxa = {
  grupo: string // bairro ou faixa de km
  entregas: number
  custoMedio: number | null
  taxaMediaCobrada: number | null
  /** Custo médio arredondado para cima (múltiplo de `passo`). null com poucos dados. */
  sugestao: number | null
  poucosDados: boolean
}

/** Arredonda para cima no passo (ex.: 0,50 → 6,10 vira 6,50). */
export function arredondarPara(v: number, passo = 0.5): number {
  return round2(Math.ceil(round2(v / passo) - 1e-9) * passo)
}

/**
 * Sugestão de taxa por bairro (ou faixa de km): a taxa que cobre o custo médio de entrega daquele grupo.
 * Usa só entregas da loja com custo conhecido. Grupos com menos de `minimo` entregas ficam sem sugestão.
 */
export function sugerirTaxas(
  entregas: Entrega[], regras: RegraPagamento[],
  opts: { agrupar: 'bairro' | 'km'; faixas?: FaixaKm[]; minimo?: number; passo?: number } = { agrupar: 'bairro' },
): SugestaoTaxa[] {
  const minimo = opts.minimo ?? 3
  const custos = custoPorEntrega(entregas, regras)
  const grupos = new Map<string, { nome: string; custos: number[]; taxas: number[]; n: number }>()
  for (const e of entregas.filter((x) => x.quemEntregou === 'loja')) {
    const nome = opts.agrupar === 'bairro' ? (e.bairro?.trim() || 'Bairro não informado') : rotuloFaixa(e.distanciaKm, opts.faixas ?? [])
    const k = opts.agrupar === 'bairro' ? normBairro(nome) : nome
    const g = grupos.get(k) ?? { nome, custos: [], taxas: [], n: 0 }
    g.n++
    const c = custos.get(e.id)
    if (c != null) g.custos.push(c)
    if (e.taxaCobrada != null) g.taxas.push(e.taxaCobrada)
    grupos.set(k, g)
  }
  const media = (xs: number[]) => (xs.length ? round2(xs.reduce((s, x) => s + x, 0) / xs.length) : null)
  return [...grupos.values()].map((g) => {
    const custoMedio = media(g.custos)
    const poucosDados = g.custos.length < minimo
    return {
      grupo: g.nome, entregas: g.n, custoMedio, taxaMediaCobrada: media(g.taxas),
      sugestao: custoMedio == null || poucosDados ? null : arredondarPara(custoMedio, opts.passo ?? 0.5),
      poucosDados,
    }
  }).sort((a, b) => b.entregas - a.entregas || a.grupo.localeCompare(b.grupo))
}

/** Segunda-feira da semana da data (semana de pagamento segunda a domingo). */
export function inicioSemana(data: string): string {
  const [y, m, d] = data.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const dow = (dt.getDay() + 6) % 7
  dt.setDate(dt.getDate() - dow)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** Pedido entregue pela própria loja precisa de entregador; os demais ficam pendentes de marcação. */
export function pendentesDeMarcacao(pedidos: { numeroPedido: string }[], entregas: Pick<Entrega, 'numeroPedido'>[]): number {
  const marcados = new Set(entregas.map((e) => e.numeroPedido).filter(Boolean))
  return pedidos.filter((p) => !marcados.has(p.numeroPedido)).length
}
