// Simulador de plano de ação: quanto sobra por mês com cada decisão.
// Funções puras; os números de partida vêm de fn_simulador_base() (dados reais) ou do modo demonstração.

export type Parametros = {
  // iFood (por mês)
  ifoodPedidos: number
  ifoodEntraPorPedido: number // repasse por pedido, antes da antecipação
  ifoodDescontoPorPedido: number
  ifoodPrecoCheioPorPedido: number
  ifoodCmvPorPedido: number
  pctDescontoPagoPelaLoja: number // 0..1
  comissaoIfood: number // 0..1, sobre o valor depois do desconto da loja
  taxaAntecipacao: number // 0..1
  // Pedido direto (Anota Aí, WhatsApp, balcão)
  diretoPedidos: number
  diretoEntraPorPedido: number // já sem taxa de cartão
  diretoCmvPorPedido: number
  taxaCartaoDireto: number // 0..1
  embalagemPorPedido: number
  // Custos do mês
  custosFixos: number
  entregasEquipe: number
  dividas: number
  outros: number
  // Pró-labore
  proLaborePorSocio: number
  socios: number
  // Alavancas
  cortePromoLoja: number // 0..1: quanto da promoção paga pela loja deixa de existir
  perdaPedidosSeCortarTudo: number // 0..1: pedidos do iFood perdidos se a promoção da loja for zerada
  migrarParaDireto: number // 0..1 dos pedidos do iFood que passam a pedir direto
  cupomDireto: number // 0..1 de desconto oferecido para quem migra
  ajusteCmv: number // ex.: 0.3 = ingredientes 30% mais caros do que o registrado hoje
  corteDividas: number // 0..1 (renegociação)
  corteCustosFixos: number // 0..1
}

export type Resultado = {
  ifood: { pedidos: number; sobraPorPedido: number; contribuicao: number }
  migrados: { pedidos: number; sobraPorPedido: number; contribuicao: number }
  direto: { pedidos: number; sobraPorPedido: number; contribuicao: number }
  contribuicao: number
  custos: { fixos: number; entregasEquipe: number; dividas: number; outros: number; total: number }
  resultadoAntesProLabore: number
  proLabore: number
  sobra: number
  /** Pedidos a mais por mês (no mix atual) para pagar tudo, inclusive o pró-labore. 0 se já sobra. */
  pedidosParaFechar: number
  /** Quanto cada sócio conseguiria tirar sem deixar a conta negativa. */
  proLaborePossivelPorSocio: number
  pedidosTotais: number
}

const max0 = (n: number) => (n > 0 ? n : 0)

export function simular(p: Parametros): Resultado {
  const cmvMult = 1 + p.ajusteCmv
  // iFood que fica no iFood
  const perda = p.perdaPedidosSeCortarTudo * p.cortePromoLoja
  const ifoodPedidos = p.ifoodPedidos * (1 - p.migrarParaDireto) * (1 - perda)
  // Cada real de desconto da loja que deixa de existir volta para o repasse, menos a comissão do iFood sobre ele.
  const ganhoPromo = p.ifoodDescontoPorPedido * p.pctDescontoPagoPelaLoja * p.cortePromoLoja * (1 - p.comissaoIfood)
  const ifoodSobra = (p.ifoodEntraPorPedido + ganhoPromo) * (1 - p.taxaAntecipacao) - p.ifoodCmvPorPedido * cmvMult - p.embalagemPorPedido
  // Clientes do iFood que passam a pedir direto: pagam o preço cheio menos o cupom, sem comissão do iFood.
  const migradosPedidos = p.ifoodPedidos * p.migrarParaDireto
  const migradosSobra = p.ifoodPrecoCheioPorPedido * (1 - p.cupomDireto) * (1 - p.taxaCartaoDireto) - p.ifoodCmvPorPedido * cmvMult - p.embalagemPorPedido
  const diretoSobra = p.diretoEntraPorPedido - p.diretoCmvPorPedido * cmvMult - p.embalagemPorPedido

  const ifood = { pedidos: ifoodPedidos, sobraPorPedido: ifoodSobra, contribuicao: ifoodPedidos * ifoodSobra }
  const migrados = { pedidos: migradosPedidos, sobraPorPedido: migradosSobra, contribuicao: migradosPedidos * migradosSobra }
  const direto = { pedidos: p.diretoPedidos, sobraPorPedido: diretoSobra, contribuicao: p.diretoPedidos * diretoSobra }
  const contribuicao = ifood.contribuicao + migrados.contribuicao + direto.contribuicao

  const custos = {
    fixos: p.custosFixos * (1 - p.corteCustosFixos),
    entregasEquipe: p.entregasEquipe,
    dividas: p.dividas * (1 - p.corteDividas),
    outros: p.outros,
    total: 0,
  }
  custos.total = custos.fixos + custos.entregasEquipe + custos.dividas + custos.outros

  const resultadoAntesProLabore = contribuicao - custos.total
  const proLabore = p.proLaborePorSocio * p.socios
  const sobra = resultadoAntesProLabore - proLabore
  const pedidosTotais = ifood.pedidos + migrados.pedidos + direto.pedidos
  const sobraMedia = pedidosTotais > 0 ? contribuicao / pedidosTotais : 0
  const pedidosParaFechar = sobra >= 0 ? 0 : sobraMedia > 0 ? Math.ceil(-sobra / sobraMedia) : Infinity

  return {
    ifood, migrados, direto, contribuicao, custos, resultadoAntesProLabore, proLabore, sobra,
    pedidosParaFechar,
    proLaborePossivelPorSocio: p.socios > 0 ? max0(resultadoAntesProLabore) / p.socios : 0,
    pedidosTotais,
  }
}

// ───────────── ponto de partida ─────────────

type Canal = { pedidos: number; pago: number; desconto: number; bruto: number; cmv: number } | null
export type Base = {
  janela: { ini: string; fim: string }
  ifood: Canal
  anotaai: Canal
  ifood_semanal: (Canal & { semanas: number; repasse: number }) | null
  custos_fixos_plano: number
  plano_itens?: { nome: string; valor: number }[]
  mov90: Record<string, number>
  premissas: Record<string, number>
}

export const ALAVANCAS_ZERADAS = {
  cortePromoLoja: 0, perdaPedidosSeCortarTudo: 0.3, migrarParaDireto: 0, cupomDireto: 0.1,
  ajusteCmv: 0, corteDividas: 0, corteCustosFixos: 0,
}

/** Converte os números reais em parâmetros mensais. Dado ausente vira 0 e entra na lista de lacunas. */
export function parametrosDaBase(b: Base): { params: Parametros; lacunas: string[] } {
  const lacunas: string[] = []
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : Number(x) || 0)
  const pr = b.premissas ?? {}
  const taxaCartao = n(pr.taxa_cartao_direto) || 0.025

  const s = b.ifood_semanal
  let ifoodPedidos = 0, ifoodEntra = 0, ifoodDesc = 0, ifoodCheio = 0, ifoodCmv = 0
  if (s && n(s.pedidos) > 0 && n(s.semanas) > 0) {
    const ped = n(s.pedidos)
    ifoodPedidos = (ped * 30) / (7 * n(s.semanas))
    ifoodEntra = n(s.repasse) / ped
    ifoodDesc = n(s.desconto) / ped
    ifoodCheio = n(s.bruto) / ped
    ifoodCmv = n(s.cmv) / ped
  } else {
    lacunas.push('Repasses semanais do iFood: importe o extrato do iFood Pago para calcular quanto entra por pedido.')
  }
  const a = b.anotaai
  let dirPedidos = 0, dirEntra = 0, dirCmv = 0
  if (a && n(a.pedidos) > 0) {
    dirPedidos = (n(a.pedidos) * 30) / 42
    dirEntra = (n(a.pago) / n(a.pedidos)) * (1 - taxaCartao)
    dirCmv = n(a.cmv) / n(a.pedidos)
  } else lacunas.push('Pedidos diretos (Anota Aí) no período.')

  const m = b.mov90 ?? {}
  const itens = b.plano_itens ?? []
  const entregasEquipe = (n(m.entregas) + n(m.folha)) / 3
  const equipeNoPlano = itens.some((i) => /funcion|diarista|motoboy|entregador|sal[aá]rio/i.test(i.nome))
  if (!entregasEquipe && !equipeNoPlano) lacunas.push('Motoboy e equipe: classifique os Pix de entregadores e funcionários em "Classificar extrato" (ou preencha o valor aqui).')
  if (equipeNoPlano) lacunas.push('Equipe (funcionário, diarista) já está dentro dos custos fixos do plano. Use "Motoboy e equipe" só para o que não estiver lá.')
  // Parcelas que estão no plano de custos fixos (freezer, empréstimo, parcelamentos) são dívida, não custo fixo:
  // saem dos fixos e entram em dívidas, sem contar duas vezes a mesma parcela.
  const ehParcela = (nome: string) => /parcel|freezer|empr[eé]stimo|financiamento|\d+\s*x\b/i.test(nome)
  const parcelasPlano = itens.filter((i) => ehParcela(i.nome)).reduce((s, i) => s + n(i.valor), 0)
  const fixosPlano = itens.length ? itens.filter((i) => !ehParcela(i.nome)).reduce((s, i) => s + n(i.valor), 0) : n(b.custos_fixos_plano)
  const dividasExtrato = n(m.divida) / 3
  const dividas = Math.max(dividasExtrato, parcelasPlano)
  if (dividasExtrato > parcelasPlano) lacunas.push('Dívidas = média do que saiu nos bancos com faturas de cartão, crediário e empréstimos (últimos 90 dias). Se parte das faturas de cartão for compra de insumos, ela já está no custo dos ingredientes: reduza o valor de dívidas.')
  if (n(m.sem_grupo) > 1000) lacunas.push(`Há ${Math.round(n(m.sem_grupo)).toLocaleString('pt-BR')} reais em saídas sem classificação nos últimos 90 dias; parte pode ser equipe, entregas ou dívidas.`)
  lacunas.push('Custo dos ingredientes provavelmente abaixo do real: há insumos sem custo cadastrado. Use o ajuste de CMV para testar.')

  return {
    params: {
      ifoodPedidos, ifoodEntraPorPedido: ifoodEntra, ifoodDescontoPorPedido: ifoodDesc, ifoodPrecoCheioPorPedido: ifoodCheio, ifoodCmvPorPedido: ifoodCmv,
      pctDescontoPagoPelaLoja: 0.6, comissaoIfood: 0.18, taxaAntecipacao: 0.0199,
      diretoPedidos: dirPedidos, diretoEntraPorPedido: dirEntra, diretoCmvPorPedido: dirCmv, taxaCartaoDireto: taxaCartao,
      embalagemPorPedido: n(pr.embalagem_delivery) || 0.71,
      custosFixos: fixosPlano, entregasEquipe, dividas, outros: 0,
      proLaborePorSocio: 1500, socios: 2,
      ...ALAVANCAS_ZERADAS,
    },
    lacunas,
  }
}
