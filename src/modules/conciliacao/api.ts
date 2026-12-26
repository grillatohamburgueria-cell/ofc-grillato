// Implementação do contrato ConciliacaoApi (ver src/domain/contratos.ts) e do painel de vendas.
// Responsável: agente de conciliação.
//
// Fonte das vendas: anotaai_eventos (payload do Anota Aí, que traz iFood e Anota Aí com
// descontos, taxas de serviço e formas de pagamento). A tabela `pedidos` é usada para o CMV
// (via v_cmv_pedido) e para mostrar até quando a importação está em dia.
import type { Canal, ConciliacaoApi, Lacuna, Periodo, ResumoCanal } from '../../domain/contratos'
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, money, parseYmd, percent, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { dadosRelatorioIfood } from '../financeiro/ifood/api'
import type { ConfigRecebimento } from './config'
import { baseDemo } from './demo'
import {
  agruparRepasses, CANAIS_SEM_INTEGRACAO, cascata, compararComPlano, configComRelatorio, dentro, fluxosDoPedido, inicioSemana, juntarComRelatorio, margemCanal,
  NOME_CANAL, pedidoDeEvento, premissasDeLinhas, recebiveisFuturos, repassesDoRelatorio, semFluxosCobertos, serieFaturamento, taxaEfetiva, ticketMedio,
  type RelatorioIfood,
  type Cascata, type Desvio, type EventoAnotaai, type Fluxo, type LinhaExtrato, type MargemCanal, type PedidoVenda,
  type PontoSerie, type Premissas, type RepasseDetalhe,
} from './regras'

// ───────────── Base de dados (banco ou demonstração) ─────────────

export type Base = {
  demo: boolean
  pedidos: PedidoVenda[]
  premissas: Premissas
  extrato: LinhaExtrato[] | null // null = não há extrato importado
  fontes: string[]
  lacunas: Lacuna[]
  /** Último pedido gravado na tabela pedidos (YYYY-MM-DD) e último evento do Anota Aí. */
  ultimoPedidoRegistrado: string | null
  ultimoEvento: string | null
  /** Pedidos com forma de pagamento não informada. */
  semFormaPagamento: number
}

const PAGINA = 1000

async function paginar<T>(fn: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += PAGINA) {
    const linhas = must(await fn(de, de + PAGINA - 1)) as T[]
    out.push(...linhas)
    if (linhas.length < PAGINA) return out
  }
}

const isoLocal = (d: string) => parseYmd(d).toISOString()

async function carregarBanco(inicio: string, fim: string, hoje: string): Promise<Base> {
  // Só os campos de valor do payload. Nada de nome, telefone ou endereço do cliente.
  const sel = 'ref:pedido_ref,canal:payload->>salesChannel,criado:payload->>createdAt,total:payload->total,entrega:payload->deliveryFee,descontos:payload->discounts,taxas:payload->additionalFees,pagamentos:payload->payments'
  const [eventos, premissasRows, ultimoPed, ultimoEv] = await Promise.all([
    paginar<EventoAnotaai>((de, ate) =>
      supabase.from('anotaai_eventos').select(sel)
        .gte('payload->>createdAt', isoLocal(inicio))
        .lt('payload->>createdAt', isoLocal(addDays(fim, 1)))
        .order('id').range(de, ate) as unknown as PromiseLike<{ data: EventoAnotaai[] | null; error: { message: string } | null }>),
    supabase.from('plano_premissas').select('chave,valor'),
    supabase.from('pedidos').select('data_pedido').order('data_pedido', { ascending: false, nullsFirst: false }).limit(1),
    supabase.from('anotaai_eventos').select('criado:payload->>createdAt').not('payload->payments', 'is', null)
      .order('recebido_em', { ascending: false }).limit(1) as unknown as PromiseLike<{ data: { criado: string | null }[] | null; error: { message: string } | null }>,
  ])
  const premissas = premissasDeLinhas(must(premissasRows))
  const vistos = new Set<string>()
  const pedidos: PedidoVenda[] = []
  for (const e of eventos) {
    const p = pedidoDeEvento(e)
    if (!p || vistos.has(p.id)) continue
    vistos.add(p.id)
    if (p.data >= inicio && p.data <= fim) pedidos.push(p)
  }
  // CMV: v_cmv_pedido liga pelo numero_pedido (= id do pedido no Anota Aí)
  const cmvRows = await paginar<{ numero_pedido: string | null; cmv_total: number | null; custo_confiavel: boolean | null }>((de, ate) =>
    supabase.from('v_cmv_pedido').select('numero_pedido,cmv_total,custo_confiavel')
      .gte('data_pedido', isoLocal(addDays(inicio, -1))).lt('data_pedido', isoLocal(addDays(fim, 2)))
      .order('pedido_id').range(de, ate))
  const cmv = new Map(cmvRows.filter((r) => r.numero_pedido).map((r) => [r.numero_pedido!, r]))
  for (const p of pedidos) {
    const c = cmv.get(p.id)
    if (c) { p.cmv = c.cmv_total == null ? null : Number(c.cmv_total); p.cmvConfiavel = !!c.custo_confiavel && c.cmv_total != null }
  }
  const ultPedRaw = must(ultimoPed)[0]?.data_pedido ?? null
  const ultEvRaw = must(ultimoEv)[0]?.criado ?? null
  const ultimoPedidoRegistrado = ultPedRaw ? toYmdLocal(ultPedRaw) : null
  const ultimoEvento = ultEvRaw ? toYmdLocal(ultEvRaw) : null
  const semFormaPagamento = pedidos.filter((p) => p.pagamentos.some((x) => x.meio === 'nao_informado')).length

  const lacunas: Lacuna[] = [
    { dado: 'Extrato de repasses do iFood e recebimentos da maquininha/Pix', impacto: 'Sem ele não dá para saber o que de fato caiu na conta: "recebido" fica em branco e todo repasse aparece como "sem dados".', comoResolver: 'Enviar o relatório mensal do iFood em Financeiro → Relatório do iFood e importar o extrato da conta/maquininha (Stone) ou cadastrar lançamentos em `lancamentos`.' },
    { dado: 'Comissão e taxas cobradas pelo iFood por pedido', impacto: 'O pedido do Anota Aí não traz a comissão. As taxas da plataforma são ESTIMADAS pelas premissas do plano (comissão e taxa online).', comoResolver: 'Enviar o relatório mensal do iFood (Financeiro → Relatório do iFood), que traz comissão, taxa de transação e promoções reais do mês.' },
    { dado: 'Quem paga os descontos do iFood', impacto: 'O pedido mostra só o "Total de descontos - iFood". Se parte for bancada pelo iFood, o líquido real é maior do que o mostrado.', comoResolver: 'Usar o relatório de promoções do iFood (custo loja x custo iFood).' },
    { dado: 'Cancelamentos', impacto: 'Os eventos do Anota Aí registram pedidos aceitos, não cancelados. Cancelamentos ficam "—" e não são descontados.', comoResolver: 'Registrar o status de cancelamento na importação do Anota Aí ou importar o relatório de cancelamentos do iFood.' },
    { dado: 'Custo de entrega (motoboy/frete)', impacto: 'Não há registro do custo de entrega por pedido; a cascata mostra "—" em frete.', comoResolver: 'Lançar o pagamento dos entregadores por dia ou por pedido.' },
  ]
  if (ultimoPedidoRegistrado && ultimoPedidoRegistrado < addDays(hoje, -2)) {
    lacunas.unshift({ dado: `Tabela pedidos parada desde ${dateBR(ultimoPedidoRegistrado)}`, impacto: 'Pedidos depois dessa data não têm CMV calculado; a margem só considera os pedidos registrados.', comoResolver: 'Corrigir a importação do Anota Aí e recuperar os pedidos a partir de anotaai_eventos (em andamento pelo diretor geral).' })
  }
  if (semFormaPagamento) {
    lacunas.push({ dado: `${semFormaPagamento} pedido(s) sem forma de pagamento informada`, impacto: 'Esses valores não entram em nenhum repasse; contam como recebidos na loja no dia.', comoResolver: 'Conferir no Anota Aí como esses pedidos foram pagos.' })
  }
  lacunas.push({ dado: 'Keeta, WhatsApp e Stone', impacto: 'Sem integração: vendas desses canais não aparecem (não são zero).', comoResolver: 'Integrar os canais ou importar os relatórios de vendas.' })
  return {
    demo: false, pedidos, premissas, extrato: null,
    fontes: ['anotaai_eventos', 'v_cmv_pedido', 'plano_premissas', 'pedidos'],
    lacunas, ultimoPedidoRegistrado, ultimoEvento, semFormaPagamento,
  }
}

function toYmdLocal(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function carregarDemo(inicio: string, fim: string, hoje: string): Base {
  const b = baseDemo(hoje)
  return {
    demo: true,
    pedidos: b.pedidos.filter((p) => p.data >= inicio && p.data <= fim),
    premissas: b.premissas,
    extrato: b.extrato,
    fontes: ['dados de exemplo (modo demonstração)'],
    lacunas: [
      { dado: 'Keeta e Stone (exemplo)', impacto: 'Sem integração: não aparecem nas vendas (não são zero).', comoResolver: 'Integrar os canais ou importar os relatórios.' },
      { dado: 'Custo de entrega e cancelamentos (exemplo)', impacto: 'Ficam "—" na cascata até existir registro.', comoResolver: 'Lançar pagamento de entregadores e importar cancelamentos.' },
    ],
    ultimoPedidoRegistrado: hoje,
    ultimoEvento: hoje,
    semFormaPagamento: 0,
  }
}

const cache = new Map<string, Promise<Base>>()

export function carregarBase(inicio: string, fim: string, hoje: string): Promise<Base> {
  const demo = isDemo()
  const k = `${demo ? 'd' : 'b'}|${inicio}|${fim}|${hoje}`
  let p = cache.get(k)
  if (!p) {
    p = demo ? Promise.resolve(carregarDemo(inicio, fim, hoje)) : carregarBanco(inicio, fim, hoje)
    p.catch(() => cache.delete(k))
    cache.set(k, p)
  }
  return p
}
export const limparCache = () => cache.clear()

// ───────────── Painel ─────────────

export type LinhaCanal = {
  canal: Canal
  cascata: Cascata
  ticketMedio: number | null
  participacao: number | null
  taxaEfetiva: number | null
  margem: MargemCanal
  desvios: Desvio[]
}

export type Painel = {
  demo: boolean
  periodo: Periodo
  hoje: string
  canais: LinhaCanal[]
  semIntegracao: Canal[]
  total: Cascata
  margemTotal: MargemCanal
  premissas: Premissas
  repasses: RepasseDetalhe[]
  serie: { granularidade: 'dia' | 'semana'; pontos: PontoSerie[] }
  extratoImportado: boolean
  /** Há relatório mensal do iFood importado (Financeiro → Relatório do iFood)? */
  relatorioIfood: boolean
  /** Regra de recebimento em uso (a do relatório do iFood, quando houver). */
  regra: ConfigRecebimento
  fontes: string[]
  lacunas: Lacuna[]
  ultimoPedidoRegistrado: string | null
  ultimoEvento: string | null
}

/** Relatório do iFood importado; null se não houver (ou se as tabelas ainda não existirem). */
async function relatorio(): Promise<RelatorioIfood | null> {
  const r = await dadosRelatorioIfood()
  return r.repasses.length || r.coberturas.length ? r : null
}

export async function painel(p: Periodo, hoje: string = today()): Promise<Painel> {
  // Carrega desde a semana anterior ao início, para os repasses/recebimentos que caem dentro do período.
  const inicioCarga = addDays(inicioSemana(p.inicio), -7)
  const [b, rel] = await Promise.all([carregarBase(inicioCarga, p.fim, hoje), relatorio()])
  const pr = b.premissas
  const cfg = configComRelatorio(rel)
  const doPeriodo = b.pedidos.filter((x) => dentro(x.data, p))
  const fluxosDe = (ps: PedidoVenda[]): Fluxo[] => ps.flatMap((x) => fluxosDoPedido(x, pr, cfg) ?? [])
  const total = cascata(doPeriodo, pr)
  const presentes = [...new Set(doPeriodo.map((x) => x.canal))]
  const ordem: Canal[] = ['ifood', 'anotaai', 'whatsapp', 'keeta', 'stone', 'balcao', 'outro']
  const canais: LinhaCanal[] = ordem.filter((c) => presentes.includes(c) || (!b.demo && (c === 'ifood' || c === 'anotaai'))).map((canal) => {
    const ps = doPeriodo.filter((x) => x.canal === canal)
    const c = cascata(ps, pr)
    const m = margemCanal(ps, pr)
    return {
      canal, cascata: c, ticketMedio: ticketMedio(c), participacao: total.bruto > 0 ? c.bruto / total.bruto : null,
      taxaEfetiva: taxaEfetiva(c), margem: m, desvios: compararComPlano(canal, c, m, pr),
    }
  })
  const semIntegracao = CANAIS_SEM_INTEGRACAO.filter((c) => !presentes.includes(c))
  // Repasses: vendas desde a segunda-feira da semana do início (semanas do iFood completas).
  const paraRepasse = b.pedidos.filter((x) => x.data >= inicioSemana(p.inicio) && x.data <= p.fim)
  // Repasses do iFood: o que o relatório mensal cobre vem dele (real); o resto é estimado.
  const repasses = juntarComRelatorio(
    agruparRepasses(semFluxosCobertos(fluxosDe(paraRepasse), rel), hoje, b.extrato, cfg),
    repassesDoRelatorio(rel, inicioSemana(p.inicio), p.fim, hoje, b.extrato, cfg),
    hoje, b.extrato != null, cfg,
  )
  const serie = serieFaturamento(p, doPeriodo, fluxosDe(b.pedidos), b.extrato, pr)
  const lacunas = [...b.lacunas]
  if (!b.demo && pr.comissaoIfood == null) lacunas.unshift({ dado: 'Premissa comissao_ifood', impacto: 'Sem ela não há como estimar taxas e líquido do iFood.', comoResolver: 'Cadastrar em plano_premissas.' })
  return {
    demo: b.demo, periodo: p, hoje, canais, semIntegracao, total, margemTotal: margemCanal(doPeriodo, pr), premissas: pr,
    repasses, serie, extratoImportado: b.extrato != null, relatorioIfood: rel != null, regra: cfg,
    fontes: rel ? [...b.fontes, 'relatório do iFood (ifood_lancamentos)'] : b.fontes, lacunas,
    ultimoPedidoRegistrado: b.ultimoPedidoRegistrado, ultimoEvento: b.ultimoEvento,
  }
}

// ───────────── Contrato ─────────────

export const conciliacao: ConciliacaoApi = {
  async resumoCanais(p) {
    const pn = await painel(p)
    const lacunas = [...pn.lacunas]
    lacunas.push({ dado: 'Frete e cancelamentos no contrato', impacto: 'O contrato exige número: frete e cancelamentos vão como 0 = NÃO MEDIDO (não significa zero).', comoResolver: 'Tornar esses campos anuláveis em contratos.ts.' })
    const canais: ResumoCanal[] = pn.canais.map((l) => ({
      canal: l.canal,
      pedidos: l.cascata.pedidos,
      bruto: l.cascata.bruto,
      descontos: l.cascata.descontos,
      taxasPlataforma: l.cascata.taxasPlataforma ?? 0,
      frete: l.cascata.frete ?? 0,
      cancelamentos: l.cascata.cancelamentos ?? 0,
      liquido: l.cascata.liquido ?? l.cascata.bruto - l.cascata.descontos,
      recebido: pn.extratoImportado ? somaRecebido(pn.repasses, l.canal) : null,
      pendente: pn.extratoImportado ? somaPendente(pn.repasses, l.canal) : null,
      margemContribuicao: l.margem.margem,
    }))
    return { canais, fontes: pn.fontes, lacunas }
  },

  async repasses(p, hoje) {
    const pn = await painel(p, hoje)
    return { itens: pn.repasses, fontes: pn.fontes, lacunas: pn.lacunas }
  },

  async recebiveisPrevistos(hoje, dias) {
    // Vendas das últimas 3 semanas ainda podem ter repasse por cair.
    const rel = await relatorio()
    const cfg = configComRelatorio(rel)
    // Vendas das últimas semanas ainda podem ter repasse por cair (o iFood pode pagar semanas depois).
    const semanasAtras = Math.max(2, cfg.ifood.semanasAposFechamento + 1)
    const b = await carregarBase(addDays(inicioSemana(hoje), -7 * semanasAtras), hoje, hoje)
    const todos = b.pedidos.flatMap((x) => fluxosDoPedido(x, b.premissas, cfg) ?? [])
    const fluxos = semFluxosCobertos(todos, rel)
    const jaRecebido = new Set((b.extrato ?? []).map((e) => `${e.canal}|${e.destino}|${e.dataPrevista}`))
    const doRelatorio = (rel?.repasses ?? []).filter((r) => r.data >= hoje && r.data <= addDays(hoje, dias))
      .map((r) => ({ data: r.data, valor: r.valor, canal: 'ifood' as Canal }))
    const itens = [...recebiveisFuturos(fluxos.filter((f) => !jaRecebido.has(`${f.canal}|${f.destino}|${f.dataPrevista}`)), hoje, dias), ...doRelatorio]
      .sort((a, c) => (a.data < c.data ? -1 : a.data > c.data ? 1 : a.canal.localeCompare(c.canal)))
    const lacunas = [...b.lacunas]
    const atrasados = agruparRepasses(fluxos, hoje, b.extrato, cfg).filter((r) => r.status === 'atrasado')
    for (const r of atrasados) {
      lacunas.unshift({ dado: `Repasse ${NOME_CANAL[r.canal]} atrasado de ${money(r.previsto)} (previsto para ${dateBR(r.dataPrevista)})`, impacto: 'Não entra na projeção até ser confirmado, porque a data em que vai cair é desconhecida.', comoResolver: 'Cobrar a plataforma e lançar quando cair.' })
    }
    lacunas.push({ dado: 'Vendas futuras', impacto: 'Só entram recebíveis de vendas já feitas; vendas dos próximos dias não são projetadas aqui.', comoResolver: `Regra de repasse em uso: ${cfg.ifood.semanasAposFechamento} semana(s) após o fechamento (${rel ? 'tirada do relatório do iFood' : 'ver config.ts'}). Taxas estimadas: iFood ${percent((b.premissas.comissaoIfood ?? 0) + (b.premissas.taxaOnlineIfood ?? 0))}.` })
    const fontes = [...b.fontes, doRelatorio.length ? 'iFood: fonte relatório do iFood' : 'iFood: estimado pelos pedidos e premissas']
    if (!rel) lacunas.unshift({ dado: 'Relatório mensal do iFood', impacto: 'Os repasses do iFood são ESTIMADOS (data e valor) a partir dos pedidos e das premissas.', comoResolver: 'Enviar o relatório em Financeiro → Relatório do iFood.' })
    return { itens, fontes, lacunas }
  },
}

const somaRecebido = (r: RepasseDetalhe[], c: Canal) => r.filter((x) => x.canal === c).reduce((s, x) => s + (x.recebido ?? 0), 0)
const somaPendente = (r: RepasseDetalhe[], c: Canal) => r.filter((x) => x.canal === c && x.recebido == null).reduce((s, x) => s + x.previsto, 0)
