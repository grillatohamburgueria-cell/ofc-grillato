// Regras de cálculo da conciliação (funções puras, sem banco).
// Testadas em regras.test.ts.
import type { Canal, Periodo, Repasse } from '../../domain/contratos'
import { addDays, parseYmd, ymd } from '../../lib/format'
import { CONFIG_RECEBIMENTO, type ConfigRecebimento } from './config'

// ───────────── Tipos ─────────────

export type MeioPagamento = 'online_plataforma' | 'cartao_entrega' | 'dinheiro' | 'nao_informado'

export type Pagamento = { meio: MeioPagamento; valor: number }

/** Pedido normalizado, independente da origem (payload do Anota Aí, pedidos, demo). */
export type PedidoVenda = {
  id: string
  canal: Canal
  data: string // YYYY-MM-DD local
  itens: number // valor dos itens (antes dos descontos)
  entregaCobrada: number // taxa de entrega cobrada do cliente
  descontos: number
  taxasServicoCliente: number // taxa de serviço paga pelo cliente e retida pela plataforma
  totalPago: number // itens + entrega - descontos + taxas de serviço
  pagamentos: Pagamento[]
  /** CMV do pedido (produtos + embalagem). null = sem CMV. */
  cmv: number | null
  /** true só quando o CMV é confiável (ficha técnica com custo). */
  cmvConfiavel: boolean
}

/** Premissas do plano (plano_premissas). null = premissa não cadastrada. */
export type Premissas = {
  taxaIfood: number | null
  comissaoIfood: number | null
  taxaOnlineIfood: number | null
  promocoesIfood: number | null
  anunciosIfood: number | null
  taxaDireto: number | null
  taxaCartaoDireto: number | null
  metaMcIfood: number | null
  metaMcDireto: number | null
}

export const CHAVES_PREMISSAS: Record<keyof Premissas, string> = {
  taxaIfood: 'taxa_ifood',
  comissaoIfood: 'comissao_ifood',
  taxaOnlineIfood: 'taxa_online_ifood',
  promocoesIfood: 'promocoes_ifood',
  anunciosIfood: 'anuncios_ifood',
  taxaDireto: 'taxa_direto',
  taxaCartaoDireto: 'taxa_cartao_direto',
  metaMcIfood: 'meta_mc_ifood',
  metaMcDireto: 'meta_mc_direto',
}

export function premissasDeLinhas(rows: { chave: string; valor: number | string | null }[]): Premissas {
  const map = new Map(rows.map((r) => [r.chave, r.valor == null ? null : Number(r.valor)]))
  const out = {} as Premissas
  for (const k of Object.keys(CHAVES_PREMISSAS) as (keyof Premissas)[]) {
    const v = map.get(CHAVES_PREMISSAS[k])
    out[k] = v == null || Number.isNaN(v) ? null : v
  }
  return out
}

export const CANAIS_INTEGRADOS: Canal[] = ['ifood', 'anotaai']
export const CANAIS_SEM_INTEGRACAO: Canal[] = ['keeta', 'whatsapp', 'stone']
export const NOME_CANAL: Record<Canal, string> = {
  ifood: 'iFood', anotaai: 'Anota Aí', whatsapp: 'WhatsApp', keeta: 'Keeta', stone: 'Stone', balcao: 'Balcão', outro: 'Outro',
}
export const ehDireto = (c: Canal) => c !== 'ifood' && c !== 'keeta'

// ───────────── Leitura do payload do Anota Aí ─────────────

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : 0
}
const soma = (arr: unknown, campo: string) =>
  Array.isArray(arr) ? arr.reduce((s: number, x) => s + n((x as Record<string, unknown>)?.[campo]), 0) : 0

export function meioDoCodigo(code: string | null | undefined, prepaid: boolean | null | undefined): MeioPagamento {
  if (prepaid) return 'online_plataforma'
  if (code === 'money') return 'dinheiro'
  if (code === 'card') return 'cartao_entrega'
  return 'nao_informado'
}

/** Linha de anotaai_eventos já recortada (só os campos de valor; nada de dados do cliente). */
export type EventoAnotaai = {
  ref: string | null
  canal: string | null
  criado: string | null // ISO UTC
  total: unknown
  entrega: unknown
  descontos: unknown
  taxas: unknown
  pagamentos: unknown
}

/** Converte o payload do Anota Aí em PedidoVenda. Devolve null se o evento não for um pedido válido. */
export function pedidoDeEvento(e: EventoAnotaai): PedidoVenda | null {
  if (!e.ref || !e.criado || !Array.isArray(e.pagamentos)) return null
  const canal: Canal = e.canal === 'ifood' ? 'ifood' : e.canal === 'anotaai' ? 'anotaai' : 'outro'
  const totalPago = n(e.total)
  const entregaCobrada = n(e.entrega)
  const descontos = soma(e.descontos, 'amount')
  const taxasServicoCliente = soma(e.taxas, 'value')
  // total = itens + entrega - descontos + taxas de serviço  →  itens = total - entrega + descontos - taxas
  const itens = round2(totalPago - entregaCobrada + descontos - taxasServicoCliente)
  const pagamentos: Pagamento[] = (e.pagamentos as Record<string, unknown>[]).map((p) => ({
    meio: meioDoCodigo(p?.code as string, p?.prepaid as boolean),
    valor: n(p?.value),
  }))
  const d = new Date(e.criado)
  if (Number.isNaN(d.getTime())) return null
  return { id: e.ref, canal, data: ymd(d), itens, entregaCobrada, descontos, taxasServicoCliente, totalPago, pagamentos, cmv: null, cmvConfiavel: false }
}

export const round2 = (v: number) => Math.round(v * 100) / 100

// ───────────── Cascata ─────────────

export const valorMeio = (p: PedidoVenda, meio: MeioPagamento) =>
  p.pagamentos.filter((x) => x.meio === meio).reduce((s, x) => s + x.valor, 0)

/** Comissão + taxa online do iFood (descontadas do repasse semanal). null se faltar premissa. */
export function taxasIfoodNoRepasse(p: PedidoVenda, pr: Premissas, cfg: ConfigRecebimento = CONFIG_RECEBIMENTO): number | null {
  if (pr.comissaoIfood == null || pr.taxaOnlineIfood == null) return null
  const base = cfg.ifood.baseComissao === 'itens' ? p.itens : p.itens - p.descontos
  return pr.comissaoIfood * base + pr.taxaOnlineIfood * valorMeio(p, 'online_plataforma')
}

/** Taxas da plataforma/meio de pagamento ESTIMADAS pelas premissas. null se faltar premissa. */
export function taxasEstimadasPedido(p: PedidoVenda, pr: Premissas, cfg: ConfigRecebimento = CONFIG_RECEBIMENTO): number | null {
  if (p.canal === 'ifood') {
    const plat = taxasIfoodNoRepasse(p, pr, cfg)
    const cartao = valorMeio(p, 'cartao_entrega')
    if (plat == null || (cartao && pr.taxaCartaoDireto == null)) return null
    return plat + (cartao ? cartao * (pr.taxaCartaoDireto ?? 0) : 0)
  }
  if (pr.taxaCartaoDireto == null) return null
  return pr.taxaCartaoDireto * (valorMeio(p, 'online_plataforma') + valorMeio(p, 'cartao_entrega'))
}

export type Cascata = {
  pedidos: number
  itens: number
  entregaCobrada: number
  bruto: number // itens + entrega cobrada
  descontos: number
  taxasPlataforma: number | null // estimadas pelas premissas enquanto não houver extrato
  frete: number | null // custo de entrega da operação; null = não medido
  cancelamentos: number | null // null = não medido
  liquido: number | null // bruto - descontos - taxas - frete conhecido - cancelamentos conhecidos
  taxasServicoCliente: number // repassadas à plataforma, fora do faturamento
}

/** Soma a cascata de um conjunto de pedidos. Frete e cancelamentos desconhecidos ficam null e não são descontados. */
export function cascata(pedidos: PedidoVenda[], pr: Premissas, opts: { frete?: number | null; cancelamentos?: number | null } = {}, cfg = CONFIG_RECEBIMENTO): Cascata {
  let itens = 0, entrega = 0, desc = 0, serv = 0
  let taxas: number | null = 0
  for (const p of pedidos) {
    itens += p.itens; entrega += p.entregaCobrada; desc += p.descontos; serv += p.taxasServicoCliente
    const t = taxasEstimadasPedido(p, pr, cfg)
    taxas = taxas == null || t == null ? null : taxas + t
  }
  const frete = opts.frete ?? null
  const cancel = opts.cancelamentos ?? null
  const bruto = itens + entrega
  const liquido = taxas == null ? null : bruto - desc - taxas - (frete ?? 0) - (cancel ?? 0)
  return {
    pedidos: pedidos.length, itens: round2(itens), entregaCobrada: round2(entrega), bruto: round2(bruto), descontos: round2(desc),
    taxasPlataforma: taxas == null ? null : round2(taxas), frete, cancelamentos: cancel,
    liquido: liquido == null ? null : round2(liquido), taxasServicoCliente: round2(serv),
  }
}

/** Taxa efetiva = (bruto - líquido) / bruto. Inclui descontos, taxas, frete e cancelamentos conhecidos. */
export function taxaEfetiva(c: Pick<Cascata, 'bruto' | 'liquido'>): number | null {
  if (c.liquido == null || c.bruto <= 0) return null
  return (c.bruto - c.liquido) / c.bruto
}

export const ticketMedio = (c: Pick<Cascata, 'bruto' | 'pedidos'>) => (c.pedidos > 0 ? c.bruto / c.pedidos : null)

// ───────────── CMV e margem ─────────────

export type MargemCanal = {
  pedidos: number
  comCmv: number
  cobertura: number | null // fração dos pedidos com CMV confiável
  cmv: number | null // CMV dos pedidos com CMV confiável
  cmvPct: number | null // CMV / bruto dos pedidos cobertos
  margem: number | null // (líquido - CMV) / bruto, só dos pedidos com CMV confiável
}

export function margemCanal(pedidos: PedidoVenda[], pr: Premissas, cfg = CONFIG_RECEBIMENTO): MargemCanal {
  const cob = pedidos.filter((p) => p.cmvConfiavel && p.cmv != null)
  const base = {
    pedidos: pedidos.length,
    comCmv: cob.length,
    cobertura: pedidos.length ? cob.length / pedidos.length : null,
  }
  if (!cob.length) return { ...base, cmv: null, cmvPct: null, margem: null }
  const c = cascata(cob, pr, {}, cfg)
  const cmv = cob.reduce((s, p) => s + (p.cmv ?? 0), 0)
  return {
    ...base,
    cmv: round2(cmv),
    cmvPct: c.bruto > 0 ? cmv / c.bruto : null,
    margem: c.liquido == null || c.bruto <= 0 ? null : (c.liquido - cmv) / c.bruto,
  }
}

// ───────────── Comparação com o plano ─────────────

export type Desvio = {
  canal: Canal
  indicador: string
  real: number | null
  plano: number | null
  /** real - plano (pontos percentuais em fração). */
  desvio: number | null
  /** 'ruim' quando o desvio prejudica a margem além da tolerância. */
  tom: 'ruim' | 'bom' | 'neutro' | 'sem_dado'
  nota?: string
}

/** Classifica o desvio. maiorEhPior: para taxas (true) e margens (false). Tolerância em fração (0,01 = 1 p.p.). */
export function classificarDesvio(real: number | null, plano: number | null, maiorEhPior: boolean, tol = 0.01): Desvio['tom'] {
  if (real == null || plano == null) return 'sem_dado'
  const d = real - plano
  if (Math.abs(d) <= tol) return 'neutro'
  return (d > 0) === maiorEhPior ? 'ruim' : 'bom'
}

const soma2 = (...v: (number | null)[]) => (v.some((x) => x == null) ? null : (v as number[]).reduce((a, b) => a + b, 0))

export function compararComPlano(canal: Canal, c: Cascata, m: MargemCanal, pr: Premissas): Desvio[] {
  const mk = (indicador: string, real: number | null, plano: number | null, maiorEhPior: boolean, nota?: string): Desvio => ({
    canal, indicador, real, plano, desvio: real == null || plano == null ? null : real - plano, tom: classificarDesvio(real, plano, maiorEhPior), nota,
  })
  const pctDesc = c.bruto > 0 ? c.descontos / c.bruto : null
  const pctTaxa = c.bruto > 0 && c.taxasPlataforma != null ? c.taxasPlataforma / c.bruto : null
  if (canal === 'ifood') {
    return [
      mk('Taxa efetiva (descontos + taxas)', taxaEfetiva(c), soma2(pr.comissaoIfood, pr.taxaOnlineIfood, pr.promocoesIfood), true, 'Plano = comissão + taxa online + promoções.'),
      mk('Taxa efetiva x "Taxa do iFood" do plano', taxaEfetiva(c), pr.taxaIfood, true),
      mk('Descontos sobre o bruto', pctDesc, pr.promocoesIfood, true, 'Não sabemos ainda quanto do desconto é bancado pelo iFood.'),
      mk('Comissão + taxa online', pctTaxa, soma2(pr.comissaoIfood, pr.taxaOnlineIfood), true, 'Estimado pelas próprias premissas: só muda quando houver extrato.'),
      mk('Margem de contribuição', m.margem, pr.metaMcIfood, false),
    ]
  }
  return [
    mk('Taxa efetiva (descontos + taxas)', taxaEfetiva(c), pr.taxaDireto, true, 'Plano = taxa do canal direto.'),
    mk('Taxa de cartão/Pix', pctTaxa, pr.taxaCartaoDireto, true, 'Estimado pelas próprias premissas: só muda quando houver extrato.'),
    mk('Margem de contribuição', m.margem, pr.metaMcDireto, false),
  ]
}

// ───────────── Calendário de recebimento ─────────────

/** Segunda-feira da semana da data (semana seg–dom). */
export function inicioSemana(data: string): string {
  const d = parseYmd(data)
  const dow = d.getDay() // 0 = domingo
  return addDays(data, dow === 0 ? -6 : 1 - dow)
}

/** Data do repasse do iFood para uma venda feita em `data`. */
export function dataRepasseIfood(data: string, cfg: ConfigRecebimento = CONFIG_RECEBIMENTO): string {
  const fechamento = addDays(inicioSemana(data), 6) // domingo
  const segundaSeguinte = addDays(fechamento, 1 + 7 * (cfg.ifood.semanasAposFechamento - 1))
  const offset = (cfg.ifood.diaPagamento + 6) % 7 // segunda = 0
  return addDays(segundaSeguinte, offset)
}

export type Destino = 'repasse_ifood' | 'online_anotaai' | 'cartao' | 'dinheiro' | 'nao_informado'
export const NOME_DESTINO: Record<Destino, string> = {
  repasse_ifood: 'Repasse semanal iFood',
  online_anotaai: 'Online (Pix/link)',
  cartao: 'Cartão na entrega',
  dinheiro: 'Dinheiro na loja',
  nao_informado: 'Forma não informada',
}

export type Fluxo = { pedidoId: string; canal: Canal; destino: Destino; dataVenda: string; dataPrevista: string; valor: number }

/**
 * Quebra um pedido nos valores que devem entrar na conta e quando.
 * A soma dos fluxos é igual ao líquido do pedido (sem frete/cancelamentos).
 * Devolve null se faltar premissa de taxa.
 */
export function fluxosDoPedido(p: PedidoVenda, pr: Premissas, cfg: ConfigRecebimento = CONFIG_RECEBIMENTO): Fluxo[] | null {
  const f = (destino: Destino, dataPrevista: string, valor: number): Fluxo => ({ pedidoId: p.id, canal: p.canal, destino, dataVenda: p.data, dataPrevista, valor })
  const out: Fluxo[] = []
  if (p.canal === 'ifood') {
    const plat = taxasIfoodNoRepasse(p, pr, cfg)
    const online = valorMeio(p, 'online_plataforma')
    const cartao = valorMeio(p, 'cartao_entrega')
    const dinheiro = valorMeio(p, 'dinheiro')
    const semForma = valorMeio(p, 'nao_informado')
    if (plat == null || (cartao && pr.taxaCartaoDireto == null)) return null
    // comissão, taxa online e taxa de serviço saem do repasse, mesmo em pedido pago na entrega
    out.push(f('repasse_ifood', dataRepasseIfood(p.data, cfg), online - plat - p.taxasServicoCliente))
    if (cartao) out.push(f('cartao', addDays(p.data, cfg.cartaoDias), cartao * (1 - (pr.taxaCartaoDireto ?? 0))))
    if (dinheiro) out.push(f('dinheiro', p.data, dinheiro))
    if (semForma) out.push(f('nao_informado', p.data, semForma))
    return out.map((x) => ({ ...x, valor: round2(x.valor) }))
  }
  if (pr.taxaCartaoDireto == null) return null
  let servico = p.taxasServicoCliente
  for (const pg of p.pagamentos) {
    if (!pg.valor) continue
    const tira = Math.min(servico, pg.valor)
    servico -= tira
    if (pg.meio === 'online_plataforma') out.push(f('online_anotaai', addDays(p.data, cfg.onlineAnotaaiDias), pg.valor * (1 - pr.taxaCartaoDireto) - tira))
    else if (pg.meio === 'cartao_entrega') out.push(f('cartao', addDays(p.data, cfg.cartaoDias), pg.valor * (1 - pr.taxaCartaoDireto) - tira))
    else if (pg.meio === 'dinheiro') out.push(f('dinheiro', p.data, pg.valor - tira))
    else out.push(f('nao_informado', p.data, pg.valor - tira))
  }
  return out.map((x) => ({ ...x, valor: round2(x.valor) }))
}

// ───────────── Repasses e status ─────────────

export type LinhaExtrato = { canal: Canal; destino: Destino; dataPrevista: string; valor: number; dataRecebida: string }

export function statusRepasse(
  r: { previsto: number; dataPrevista: string; recebido: number | null },
  hoje: string,
  temExtrato: boolean,
  cfg: ConfigRecebimento = CONFIG_RECEBIMENTO,
): Repasse['status'] {
  if (!temExtrato) return 'sem_dados'
  if (r.recebido == null) return r.dataPrevista < hoje ? 'atrasado' : 'pendente'
  const tol = Math.max(cfg.tolerancia.reais, Math.abs(r.previsto) * cfg.tolerancia.fracao)
  return Math.abs(r.recebido - r.previsto) <= tol ? 'ok' : 'divergente'
}

export type RepasseDetalhe = Repasse & {
  destino: Destino; pedidos: number; vendasDe: string; vendasAte: string
  /** De onde vem o previsto: relatório mensal do iFood (real) ou estimado pelos pedidos e premissas. */
  fonte?: 'relatorio' | 'estimado' | 'misto'
}

const fmtDM = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

/** Agrupa os fluxos em repasses (um por canal, destino e data prevista). Dinheiro fica de fora: não passa por repasse. */
export function agruparRepasses(fluxos: Fluxo[], hoje: string, extrato: LinhaExtrato[] | null, cfg = CONFIG_RECEBIMENTO): RepasseDetalhe[] {
  const grupos = new Map<string, { canal: Canal; destino: Destino; data: string; valor: number; ids: Set<string>; de: string; ate: string }>()
  for (const f of fluxos) {
    if (f.destino === 'dinheiro' || f.destino === 'nao_informado') continue
    const k = `${f.canal}|${f.destino}|${f.dataPrevista}`
    const g = grupos.get(k) ?? { canal: f.canal, destino: f.destino, data: f.dataPrevista, valor: 0, ids: new Set<string>(), de: f.dataVenda, ate: f.dataVenda }
    g.valor += f.valor
    g.ids.add(f.pedidoId)
    if (f.dataVenda < g.de) g.de = f.dataVenda
    if (f.dataVenda > g.ate) g.ate = f.dataVenda
    grupos.set(k, g)
  }
  const temExtrato = extrato != null
  const out: RepasseDetalhe[] = []
  for (const g of grupos.values()) {
    const linhas = (extrato ?? []).filter((e) => e.canal === g.canal && e.destino === g.destino && e.dataPrevista === g.data)
    const recebido = linhas.length ? round2(linhas.reduce((s, e) => s + e.valor, 0)) : null
    const dataRecebida = linhas.length ? linhas.map((e) => e.dataRecebida).sort().at(-1)! : null
    const previsto = round2(g.valor)
    const referencia = g.destino === 'repasse_ifood'
      ? `Semana ${fmtDM(inicioSemana(g.de))} a ${fmtDM(addDays(inicioSemana(g.de), 6))}`
      : g.de === g.ate ? `Vendas de ${fmtDM(g.de)}` : `Vendas de ${fmtDM(g.de)} a ${fmtDM(g.ate)}`
    out.push({
      canal: g.canal, destino: g.destino, referencia, previsto, dataPrevista: g.data, recebido, dataRecebida,
      status: statusRepasse({ previsto, dataPrevista: g.data, recebido }, hoje, temExtrato, cfg),
      diferenca: recebido == null ? null : round2(recebido - previsto),
      pedidos: g.ids.size, vendasDe: g.de, vendasAte: g.ate,
    })
  }
  return out.sort((a, b) => (a.dataPrevista === b.dataPrevista ? a.canal.localeCompare(b.canal) : a.dataPrevista < b.dataPrevista ? -1 : 1))
}

// ───────────── Relatório mensal do iFood (dados reais) ─────────────
// Quando o dono envia o relatório do iFood (Financeiro → Relatório do iFood), os repasses do iFood
// das vendas cobertas pelo relatório deixam de ser estimados: vale a data e o valor do relatório.

export type RepasseRelatorio = { data: string; valor: number; apuracaoInicio: string | null; apuracaoFim: string | null; pedidos: number }
export type RelatorioIfood = { repasses: RepasseRelatorio[]; coberturas: { inicio: string; fim: string }[] }

export const vendaCoberta = (data: string, rel: RelatorioIfood | null) => !!rel && rel.coberturas.some((c) => data >= c.inicio && data <= c.fim)

/** Tira os fluxos de repasse do iFood de vendas que o relatório já cobre (para não contar duas vezes). */
export function semFluxosCobertos(fluxos: Fluxo[], rel: RelatorioIfood | null): Fluxo[] {
  if (!rel || !rel.coberturas.length) return fluxos
  return fluxos.filter((f) => !(f.canal === 'ifood' && f.destino === 'repasse_ifood' && vendaCoberta(f.dataVenda, rel)))
}

/** Repasses do relatório como linhas da tabela de repasses (só os de vendas entre `de` e `ate`). */
export function repassesDoRelatorio(rel: RelatorioIfood | null, de: string, ate: string, hoje: string, extrato: LinhaExtrato[] | null, cfg = CONFIG_RECEBIMENTO): RepasseDetalhe[] {
  if (!rel) return []
  return rel.repasses
    .filter((r) => (r.apuracaoInicio ?? r.data) <= ate && (r.apuracaoFim ?? r.data) >= de)
    .map((r) => {
      const vendasDe = r.apuracaoInicio ?? r.data, vendasAte = r.apuracaoFim ?? r.data
      // Recebido: o que o extrato mostra de repasse do iFood nessa data.
      const linhas = (extrato ?? []).filter((e) => e.canal === 'ifood' && e.destino === 'repasse_ifood' && (e.dataPrevista === r.data || e.dataRecebida === r.data))
      const recebido = linhas.length ? round2(linhas.reduce((t, e) => t + e.valor, 0)) : null
      return {
        canal: 'ifood' as Canal, destino: 'repasse_ifood' as Destino, referencia: `Semana ${fmtDM(vendasDe)} a ${fmtDM(vendasAte)}`,
        previsto: round2(r.valor), dataPrevista: r.data, recebido, dataRecebida: linhas.length ? linhas.map((e) => e.dataRecebida).sort().at(-1)! : null,
        status: statusRepasse({ previsto: r.valor, dataPrevista: r.data, recebido }, hoje, extrato != null, cfg),
        diferenca: recebido == null ? null : round2(recebido - r.valor), pedidos: r.pedidos, vendasDe, vendasAte, fonte: 'relatorio' as const,
      }
    })
}

/**
 * Junta os repasses estimados com os do relatório. Uma semana que vira o mês (parte no relatório,
 * parte ainda estimada) cai na mesma data: vira uma linha só ("misto"), para o recebido não contar duas vezes.
 */
export function juntarComRelatorio(estimados: RepasseDetalhe[], doRelatorio: RepasseDetalhe[], hoje: string, temExtrato: boolean, cfg = CONFIG_RECEBIMENTO): RepasseDetalhe[] {
  const out: RepasseDetalhe[] = estimados.map((x) => ({ ...x, fonte: x.fonte ?? 'estimado' }))
  for (const r of doRelatorio) {
    const i = out.findIndex((x) => x.canal === r.canal && x.destino === r.destino && x.dataPrevista === r.dataPrevista)
    if (i < 0) { out.push(r); continue }
    const e = out[i]
    const previsto = round2(e.previsto + r.previsto)
    const recebido = r.recebido ?? e.recebido
    const de = e.vendasDe < r.vendasDe ? e.vendasDe : r.vendasDe
    const ate = e.vendasAte > r.vendasAte ? e.vendasAte : r.vendasAte
    out[i] = {
      ...e, previsto, recebido, dataRecebida: r.dataRecebida ?? e.dataRecebida, pedidos: e.pedidos + r.pedidos, vendasDe: de, vendasAte: ate,
      referencia: `Semana ${fmtDM(de)} a ${fmtDM(ate)}`, fonte: 'misto',
      status: statusRepasse({ previsto, dataPrevista: e.dataPrevista, recebido }, hoje, temExtrato, cfg),
      diferenca: recebido == null ? null : round2(recebido - previsto),
    }
  }
  return out.sort((a, c) => (a.dataPrevista === c.dataPrevista ? a.canal.localeCompare(c.canal) : a.dataPrevista < c.dataPrevista ? -1 : 1))
}

/**
 * Regra de pagamento que o relatório mostra (dia da semana e semanas depois do domingo que fecha a semana).
 * Usada para estimar as semanas que o relatório ainda não cobre. null se não der para saber.
 */
export function regraDoRelatorio(rel: RelatorioIfood | null): { diaPagamento: number; semanasAposFechamento: number } | null {
  if (!rel) return null
  const cont = new Map<string, number>()
  for (const r of rel.repasses) {
    if (!r.apuracaoFim) continue
    const fechamento = addDays(inicioSemana(r.apuracaoFim), 6)
    const dias = Math.round((parseYmd(r.data).getTime() - parseYmd(fechamento).getTime()) / 86400000)
    const dia = parseYmd(r.data).getDay()
    const offset = (dia + 6) % 7
    const semanas = (dias - 1 - offset) / 7 + 1
    if (!Number.isInteger(semanas) || semanas < 1 || semanas > 8) continue
    const k = `${dia}|${semanas}`
    cont.set(k, (cont.get(k) ?? 0) + 1)
  }
  const melhor = [...cont.entries()].sort((a, b) => b[1] - a[1])[0]
  if (!melhor) return null
  const [dia, semanas] = melhor[0].split('|').map(Number)
  return { diaPagamento: dia, semanasAposFechamento: semanas }
}

/** Configuração de recebimento com a regra do relatório (se houver). */
export function configComRelatorio(rel: RelatorioIfood | null, cfg: ConfigRecebimento = CONFIG_RECEBIMENTO): ConfigRecebimento {
  const r = regraDoRelatorio(rel)
  return r ? { ...cfg, ifood: { ...cfg.ifood, ...r } } : cfg
}

/** Recebíveis futuros (data >= hoje e <= hoje + dias), somados por data e canal. Inclui dinheiro só se a data for futura. */
export function recebiveisFuturos(fluxos: Fluxo[], hoje: string, dias: number): { data: string; valor: number; canal: Canal }[] {
  const fim = addDays(hoje, dias)
  const m = new Map<string, { data: string; valor: number; canal: Canal }>()
  for (const f of fluxos) {
    if (f.dataPrevista < hoje || f.dataPrevista > fim) continue
    const k = `${f.dataPrevista}|${f.canal}`
    const g = m.get(k) ?? { data: f.dataPrevista, valor: 0, canal: f.canal }
    g.valor += f.valor
    m.set(k, g)
  }
  return [...m.values()].map((x) => ({ ...x, valor: round2(x.valor) })).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.canal.localeCompare(b.canal)))
}

// ───────────── Períodos e séries ─────────────

export type TipoPeriodo = '7d' | '30d' | '90d' | 'mes' | 'mes_anterior' | 'livre'

export function periodoPreset(tipo: Exclude<TipoPeriodo, 'livre'>, hoje: string): Periodo {
  switch (tipo) {
    case '7d': return { inicio: addDays(hoje, -6), fim: hoje }
    case '30d': return { inicio: addDays(hoje, -29), fim: hoje }
    case '90d': return { inicio: addDays(hoje, -89), fim: hoje }
    case 'mes': return { inicio: `${hoje.slice(0, 7)}-01`, fim: hoje }
    case 'mes_anterior': {
      const d = parseYmd(`${hoje.slice(0, 7)}-01`)
      const fim = addDays(ymd(d), -1)
      return { inicio: `${fim.slice(0, 7)}-01`, fim }
    }
  }
}

export const dentro = (data: string, p: Periodo) => data >= p.inicio && data <= p.fim

export function diasNoPeriodo(p: Periodo): number {
  return Math.round((parseYmd(p.fim).getTime() - parseYmd(p.inicio).getTime()) / 86400000) + 1
}

export type PontoSerie = { chave: string; rotulo: string; bruto: number; liquido: number | null; previstoConta: number; recebido: number | null }

/**
 * Série para o gráfico faturamento x recebimentos.
 * bruto e líquido pela data da venda; previsto na conta pela data prevista; recebido pela data em que caiu.
 */
export function serieFaturamento(
  p: Periodo, pedidos: PedidoVenda[], fluxos: Fluxo[], extrato: LinhaExtrato[] | null, pr: Premissas, cfg = CONFIG_RECEBIMENTO,
): { granularidade: 'dia' | 'semana'; pontos: PontoSerie[] } {
  const semana = diasNoPeriodo(p) > cfg.diasParaAgruparSemana
  const chave = (d: string) => (semana ? inicioSemana(d) : d)
  const pts = new Map<string, PontoSerie>()
  for (let d = chave(p.inicio); d <= p.fim; d = addDays(d, semana ? 7 : 1)) {
    pts.set(d, { chave: d, rotulo: semana ? `sem. ${fmtDM(d)}` : fmtDM(d), bruto: 0, liquido: 0, previstoConta: 0, recebido: extrato ? 0 : null })
  }
  for (const pe of pedidos) {
    if (!dentro(pe.data, p)) continue
    const pt = pts.get(chave(pe.data))
    if (!pt) continue
    pt.bruto += pe.itens + pe.entregaCobrada
    const t = taxasEstimadasPedido(pe, pr, cfg)
    pt.liquido = pt.liquido == null || t == null ? null : pt.liquido + pe.itens + pe.entregaCobrada - pe.descontos - t
  }
  for (const f of fluxos) {
    if (!dentro(f.dataPrevista, p)) continue
    const pt = pts.get(chave(f.dataPrevista))
    if (pt) pt.previstoConta += f.valor
  }
  for (const e of extrato ?? []) {
    if (!dentro(e.dataRecebida, p)) continue
    const pt = pts.get(chave(e.dataRecebida))
    if (pt) pt.recebido = (pt.recebido ?? 0) + e.valor
  }
  const pontos = [...pts.values()].map((x) => ({
    ...x, bruto: round2(x.bruto), liquido: x.liquido == null ? null : round2(x.liquido), previstoConta: round2(x.previstoConta), recebido: x.recebido == null ? null : round2(x.recebido),
  }))
  return { granularidade: semana ? 'semana' : 'dia', pontos }
}

const GRAVIDADE: Repasse['status'][] = ['atrasado', 'divergente', 'pendente', 'sem_dados', 'ok']

/** Status mais grave de um conjunto (atrasado > divergente > pendente > sem dados > ok). */
export function piorStatus(ss: Repasse['status'][]): Repasse['status'] {
  for (const g of GRAVIDADE) if (ss.includes(g)) return g
  return 'sem_dados'
}

export type GrupoSemanal = {
  canal: Canal
  destino: Destino
  semana: string // segunda-feira da semana da data prevista
  itens: number
  previsto: number
  recebido: number | null
  diferenca: number | null
  status: Repasse['status']
  pedidos: number
}

/** Junta repasses diários (cartão, online) por semana da data prevista, para leitura rápida. */
export function agruparPorSemana(rs: RepasseDetalhe[]): GrupoSemanal[] {
  const m = new Map<string, RepasseDetalhe[]>()
  for (const r of rs) {
    const k = `${inicioSemana(r.dataPrevista)}|${r.canal}|${r.destino}`
    m.set(k, [...(m.get(k) ?? []), r])
  }
  return [...m.entries()].map(([k, g]) => {
    const algumRecebido = g.some((x) => x.recebido != null)
    const recebido = algumRecebido ? round2(g.reduce((s, x) => s + (x.recebido ?? 0), 0)) : null
    const previsto = round2(g.reduce((s, x) => s + x.previsto, 0))
    return {
      canal: g[0].canal, destino: g[0].destino, semana: k.split('|')[0], itens: g.length, previsto, recebido,
      diferenca: g.some((x) => x.diferenca != null) ? round2(g.reduce((s, x) => s + (x.diferenca ?? 0), 0)) : null,
      status: piorStatus(g.map((x) => x.status)), pedidos: g.reduce((s, x) => s + x.pedidos, 0),
    }
  }).sort((a, b) => (a.semana === b.semana ? (a.canal + a.destino).localeCompare(b.canal + b.destino) : a.semana < b.semana ? -1 : 1))
}
