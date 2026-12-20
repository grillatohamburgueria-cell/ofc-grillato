// DADOS DE EXEMPLO do modo demonstração. NÃO são números da Grillato.
// Coerentes com src/domain/cenario-demo.ts: R$ 21.400 de faturamento bruto e 300 pedidos
// nos últimos 30 dias, mix iFood 55% / Anota Aí 40% / WhatsApp 5%, taxa efetiva do
// iFood de 27% e um repasse do iFood de R$ 900 atrasado.
import type { Canal } from '../../domain/contratos'
import { CENARIO } from '../../domain/cenario-demo'
import { addDays, parseYmd } from '../../lib/format'
import { CONFIG_RECEBIMENTO } from './config'
import {
  agruparRepasses, cascata, dentro, fluxosDoPedido, round2, taxaEfetiva,
  type LinhaExtrato, type Pagamento, type PedidoVenda, type Premissas,
} from './regras'

export const PREMISSAS_DEMO: Premissas = {
  taxaIfood: 0.21,
  comissaoIfood: 0.12,
  taxaOnlineIfood: 0.032,
  promocoesIfood: 0.06,
  anunciosIfood: 0.05,
  taxaDireto: CENARIO.taxaDireto,
  taxaCartaoDireto: CENARIO.taxaDireto,
  metaMcIfood: 0.3,
  metaMcDireto: 0.5,
}

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function escalar(p: PedidoVenda, k: number): void {
  p.itens *= k; p.entregaCobrada *= k; p.descontos *= k; p.taxasServicoCliente *= k; p.totalPago *= k
  p.pagamentos = p.pagamentos.map((x) => ({ ...x, valor: x.valor * k }))
  if (p.cmv != null) p.cmv *= k
}

function refazerTotal(p: PedidoVenda): void {
  const total = p.itens + p.entregaCobrada - p.descontos + p.taxasServicoCliente
  const k = p.totalPago ? total / p.totalPago : 1
  p.totalPago = total
  p.pagamentos = p.pagamentos.map((x) => ({ ...x, valor: x.valor * k }))
}

const DIAS_HISTORICO = 120

export type BaseDemo = { pedidos: PedidoVenda[]; extrato: LinhaExtrato[]; premissas: Premissas }

const cache = new Map<string, BaseDemo>()

/** Gera a base de exemplo para o dia `hoje`. Determinística: mesma data, mesmos números. */
export function baseDemo(hoje: string): BaseDemo {
  const c = cache.get(hoje)
  if (c) return c
  const r = rng(20261220)
  const pr = PREMISSAS_DEMO
  const pedidos: PedidoVenda[] = []
  const inicio30 = addDays(hoje, -29)
  // pedidos por dia: mais no fim de semana; ajustado para 300 pedidos nos últimos 30 dias
  const extra = [1, -3, -2, -1, 0, 2, 3] // dom..sáb
  const porDia = new Map<string, number>()
  for (let i = DIAS_HISTORICO - 1; i >= 0; i--) {
    const d = addDays(hoje, -i)
    porDia.set(d, Math.round(CENARIO.pedidos30d / 30) + extra[parseYmd(d).getDay()])
  }
  let soma30 = 0
  for (const [d, q] of porDia) if (d >= inicio30) soma30 += q
  let falta = CENARIO.pedidos30d - soma30
  for (let i = 0; falta !== 0; i++) {
    const d = addDays(hoje, -(i % 30))
    porDia.set(d, porDia.get(d)! + Math.sign(falta))
    falta -= Math.sign(falta)
  }
  let seq = 0
  const mix = CENARIO.mixCanais
  for (const [data, q] of porDia) {
    for (let j = 0; j < q; j++) {
      const x = r()
      const canal: Canal = x < mix.ifood ? 'ifood' : x < mix.ifood + mix.anotaai ? 'anotaai' : 'whatsapp'
      const itens = 48 + r() * 50
      const entregaCobrada = canal === 'ifood' ? 6.99 : canal === 'anotaai' ? 5 : 4
      const descontos = canal === 'ifood' ? itens * (0.08 + r() * 0.14) : r() < 0.2 ? itens * 0.1 : 0
      const taxasServicoCliente = canal === 'ifood' ? 1.49 : canal === 'anotaai' && r() < 0.5 ? 0.99 : 0
      const total = itens + entregaCobrada - descontos + taxasServicoCliente
      const y = r()
      const meio: Pagamento['meio'] = canal === 'ifood'
        ? (y < 0.85 ? 'online_plataforma' : y < 0.95 ? 'cartao_entrega' : 'dinheiro')
        : (y < 0.45 ? 'online_plataforma' : y < 0.8 ? 'cartao_entrega' : 'dinheiro')
      const confiavel = r() < 0.86
      pedidos.push({
        id: `demo-${++seq}`, canal, data, itens, entregaCobrada, descontos, taxasServicoCliente, totalPago: total,
        pagamentos: [{ meio, valor: total }],
        cmv: confiavel ? itens * (CENARIO.cmvPct - 0.03 + r() * 0.06) + 0.71 : r() < 0.5 ? itens * 0.2 : null,
        cmvConfiavel: confiavel,
      })
    }
  }

  // 1) Ajusta os descontos do iFood para a taxa efetiva dos últimos 30 dias ficar em 27%.
  const ifood30 = () => pedidos.filter((p) => p.canal === 'ifood' && p.data >= inicio30)
  for (let it = 0; it < 6; it++) {
    const c = cascata(ifood30(), pr)
    const alvo = CENARIO.taxaIfood * c.bruto - (c.taxasPlataforma ?? 0)
    const k = alvo / c.descontos
    for (const p of pedidos) if (p.canal === 'ifood') { p.descontos *= k; refazerTotal(p) }
  }

  // 2) O último repasse do iFood que já venceu fica atrasado com R$ 900 previstos.
  const fluxos = () => pedidos.flatMap((p) => fluxosDoPedido(p, pr) ?? [])
  const repassesVencidos = agruparRepasses(fluxos(), hoje, null).filter((x) => x.destino === 'repasse_ifood' && x.dataPrevista < hoje)
  const atrasado = repassesVencidos.at(-1)!
  const daSemana = pedidos.filter((p) => p.canal === 'ifood' && p.data >= atrasado.vendasDe && p.data <= atrasado.vendasAte)
  let previsto = atrasado.previsto
  for (let it = 0; it < 4 && Math.abs(previsto - CENARIO.repasseIfoodAtrasado) > 0.004; it++) {
    const k = CENARIO.repasseIfoodAtrasado / previsto
    for (const p of daSemana) escalar(p, k)
    previsto = agruparRepasses(daSemana.flatMap((p) => fluxosDoPedido(p, pr) ?? []), hoje, null)
      .find((x) => x.destino === 'repasse_ifood')!.previsto
  }
  // resíduo de arredondamento (centavos) vai para um pedido online da semana
  const residuo = round2(CENARIO.repasseIfoodAtrasado - previsto)
  const ajuste = daSemana.find((p) => p.pagamentos.length === 1 && p.pagamentos[0].meio === 'online_plataforma')
  if (residuo && ajuste) {
    const d = residuo / (1 - (pr.comissaoIfood ?? 0) - (pr.taxaOnlineIfood ?? 0))
    ajuste.itens += d; ajuste.totalPago += d; ajuste.pagamentos[0].valor += d
  }

  // 3) Ajusta os demais pedidos dos últimos 30 dias para o bruto fechar em R$ 21.400.
  const fixos = new Set(daSemana.map((p) => p.id))
  const p30 = pedidos.filter((p) => p.data >= inicio30)
  //    Cada canal fecha no seu peso do mix do cenário.
  const brutoDe = (ps: PedidoVenda[]) => ps.reduce((s, p) => s + p.itens + p.entregaCobrada, 0)
  for (const [canal, peso] of Object.entries(mix) as [Canal, number][]) {
    const doCanal = p30.filter((p) => p.canal === canal)
    const fixo = brutoDe(doCanal.filter((p) => fixos.has(p.id)))
    const resto = doCanal.filter((p) => !fixos.has(p.id))
    const k = (CENARIO.faturamentoBruto30d * peso - fixo) / brutoDe(resto)
    for (const p of resto) escalar(p, k)
  }

  // 4) Extrato de exemplo: tudo que venceu caiu certo, menos o repasse atrasado e uma divergência no cartão.
  const reps = agruparRepasses(fluxos(), hoje, null)
  const cartoes = reps.filter((x) => x.destino === 'cartao' && x.dataPrevista < addDays(hoje, -7))
  const divergente = cartoes.at(-1)
  const extrato: LinhaExtrato[] = []
  for (const x of reps) {
    if (x.dataPrevista >= hoje) continue
    if (x.destino === 'repasse_ifood' && x.dataPrevista === atrasado.dataPrevista) continue
    const valor = x === divergente ? round2(x.previsto - 18.4) : x.previsto
    extrato.push({ canal: x.canal, destino: x.destino, dataPrevista: x.dataPrevista, valor, dataRecebida: x.dataPrevista })
  }
  const base = { pedidos, extrato, premissas: pr }
  cache.set(hoje, base)
  return base
}

/** Conferência rápida usada nos testes: números-chave do cenário. */
export function conferirDemo(hoje: string) {
  const { pedidos, premissas } = baseDemo(hoje)
  const p30 = pedidos.filter((p) => dentro(p.data, { inicio: addDays(hoje, -29), fim: hoje }))
  return {
    pedidos30d: p30.length,
    bruto30d: cascata(p30, premissas).bruto,
    taxaIfood30d: taxaEfetiva(cascata(p30.filter((p) => p.canal === 'ifood'), premissas)),
    cfg: CONFIG_RECEBIMENTO,
  }
}
