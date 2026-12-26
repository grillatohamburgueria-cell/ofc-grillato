// Números inventados. Não são dados da Grillato.
import { describe, expect, it } from 'vitest'
import {
  agruparPorSemana, agruparRepasses, cascata, classificarDesvio, piorStatus, compararComPlano, dataRepasseIfood, fluxosDoPedido, inicioSemana, margemCanal,
  configComRelatorio, juntarComRelatorio, pedidoDeEvento, periodoPreset, regraDoRelatorio, repassesDoRelatorio, semFluxosCobertos, premissasDeLinhas, recebiveisFuturos, serieFaturamento, statusRepasse, taxaEfetiva, ticketMedio,
  type PedidoVenda, type Premissas,
} from './regras'

const PR: Premissas = {
  taxaIfood: 0.2, comissaoIfood: 0.1, taxaOnlineIfood: 0.02, promocoesIfood: 0.05, anunciosIfood: 0.1,
  taxaDireto: 0.02, taxaCartaoDireto: 0.02, metaMcIfood: 0.3, metaMcDireto: 0.5,
}

const ped = (o: Partial<PedidoVenda>): PedidoVenda => ({
  id: 'x', canal: 'ifood', data: '2026-03-04', itens: 100, entregaCobrada: 10, descontos: 0, taxasServicoCliente: 0,
  totalPago: 110, pagamentos: [{ meio: 'online_plataforma', valor: 110 }], cmv: null, cmvConfiavel: false, ...o,
})

describe('pedidoDeEvento', () => {
  it('reconstrói o valor dos itens a partir do total', () => {
    const p = pedidoDeEvento({
      ref: 'a1', canal: 'ifood', criado: '2026-03-04T15:00:00Z', total: 95.5, entrega: 8,
      descontos: [{ amount: 15 }], taxas: [{ value: 2.5 }], pagamentos: [{ code: 'pix-ifood', prepaid: true, value: 95.5 }],
    })!
    expect(p.itens).toBe(100) // 95,5 - 8 + 15 - 2,5
    expect(p.pagamentos[0].meio).toBe('online_plataforma')
    expect(p.canal).toBe('ifood')
  })
  it('classifica dinheiro, cartão e forma não informada', () => {
    const p = pedidoDeEvento({ ref: 'a2', canal: 'anotaai', criado: '2026-03-04T15:00:00Z', total: 30, entrega: 0, descontos: [], taxas: [],
      pagamentos: [{ code: 'money', prepaid: false, value: 10 }, { code: 'card', prepaid: false, value: 15 }, { code: 'none', prepaid: false, value: 5 }] })!
    expect(p.pagamentos.map((x) => x.meio)).toEqual(['dinheiro', 'cartao_entrega', 'nao_informado'])
  })
  it('ignora evento que não é pedido', () => {
    expect(pedidoDeEvento({ ref: 'a3', canal: null, criado: '2026-03-04T15:00:00Z', total: 1, entrega: 0, descontos: [], taxas: [], pagamentos: null })).toBeNull()
  })
})

describe('premissas', () => {
  it('lê do plano e deixa null o que não existe', () => {
    const p = premissasDeLinhas([{ chave: 'comissao_ifood', valor: '0.12' }, { chave: 'taxa_direto', valor: 0.01 }])
    expect(p.comissaoIfood).toBe(0.12)
    expect(p.taxaDireto).toBe(0.01)
    expect(p.metaMcIfood).toBeNull()
  })
})

describe('cascata e taxa efetiva', () => {
  it('desconta descontos e taxas estimadas; frete e cancelamento desconhecidos ficam null', () => {
    const c = cascata([ped({ descontos: 10, totalPago: 100, pagamentos: [{ meio: 'online_plataforma', valor: 100 }] })], PR)
    expect(c.bruto).toBe(110)
    expect(c.taxasPlataforma).toBe(12) // 10% de 100 + 2% de 100 online
    expect(c.liquido).toBe(88) // 110 - 10 - 12
    expect(c.frete).toBeNull()
    expect(c.cancelamentos).toBeNull()
    expect(taxaEfetiva(c)).toBeCloseTo(22 / 110)
    expect(ticketMedio(c)).toBe(110)
  })
  it('sem premissa, taxa e líquido ficam null (nunca zero)', () => {
    const c = cascata([ped({})], { ...PR, comissaoIfood: null })
    expect(c.taxasPlataforma).toBeNull()
    expect(c.liquido).toBeNull()
    expect(taxaEfetiva(c)).toBeNull()
  })
  it('canal direto: taxa só sobre cartão e online', () => {
    const c = cascata([ped({ canal: 'anotaai', pagamentos: [{ meio: 'dinheiro', valor: 60 }, { meio: 'cartao_entrega', valor: 50 }] })], PR)
    expect(c.taxasPlataforma).toBe(1)
  })
  it('período vazio tem ticket médio null', () => {
    expect(ticketMedio(cascata([], PR))).toBeNull()
  })
})

describe('margem e cobertura de CMV', () => {
  it('calcula só com pedidos de CMV confiável', () => {
    const m = margemCanal([
      ped({ id: '1', cmv: 33, cmvConfiavel: true }),
      ped({ id: '2', cmv: 40, cmvConfiavel: false }),
    ], PR)
    expect(m.cobertura).toBe(0.5)
    expect(m.cmv).toBe(33)
    // líquido do pedido 1 = 110 - 0 - 12.2 (10% de 100 + 2% de 110) = 97.8 ; (97.8 - 33) / 110
    expect(m.margem).toBeCloseTo((97.8 - 33) / 110)
  })
  it('sem CMV confiável a margem é null', () => {
    expect(margemCanal([ped({})], PR).margem).toBeNull()
  })
})

describe('desvios', () => {
  it('taxa acima do plano é ruim; margem acima da meta é boa', () => {
    expect(classificarDesvio(0.27, 0.2, true)).toBe('ruim')
    expect(classificarDesvio(0.35, 0.3, false)).toBe('bom')
    expect(classificarDesvio(0.205, 0.2, true)).toBe('neutro')
    expect(classificarDesvio(null, 0.2, true)).toBe('sem_dado')
  })
  it('monta a comparação do iFood', () => {
    const p = [ped({ cmv: 30, cmvConfiavel: true })]
    const d = compararComPlano('ifood', cascata(p, PR), margemCanal(p, PR), PR)
    expect(d[0].plano).toBeCloseTo(0.17)
    expect(d.at(-1)!.indicador).toBe('Margem de contribuição')
  })
})

describe('calendário de repasse do iFood', () => {
  it('semana começa na segunda', () => {
    expect(inicioSemana('2026-03-04')).toBe('2026-03-02') // quarta → segunda
    expect(inicioSemana('2026-03-08')).toBe('2026-03-02') // domingo → segunda anterior
    expect(inicioSemana('2026-03-02')).toBe('2026-03-02')
  })
  it('paga na quarta da semana seguinte ao fechamento', () => {
    expect(dataRepasseIfood('2026-03-02')).toBe('2026-03-11')
    expect(dataRepasseIfood('2026-03-08')).toBe('2026-03-11')
    expect(dataRepasseIfood('2026-03-09')).toBe('2026-03-18')
  })
  it('respeita configuração diferente', () => {
    const cfg = { ifood: { diaPagamento: 1, semanasAposFechamento: 2, baseComissao: 'itens' as const }, cartaoDias: 30, onlineAnotaaiDias: 2, tolerancia: { reais: 1, fracao: 0 }, diasParaAgruparSemana: 45 }
    expect(dataRepasseIfood('2026-03-04', cfg)).toBe('2026-03-16')
  })
})

describe('fluxos de recebimento', () => {
  it('iFood online vai inteiro para o repasse, menos taxas e taxa de serviço', () => {
    const f = fluxosDoPedido(ped({ totalPago: 112, taxasServicoCliente: 2, pagamentos: [{ meio: 'online_plataforma', valor: 112 }] }), PR)!
    expect(f).toHaveLength(1)
    expect(f[0].destino).toBe('repasse_ifood')
    expect(f[0].dataPrevista).toBe('2026-03-11')
    expect(f[0].valor).toBeCloseTo(112 - 10 - 2.24 - 2)
  })
  it('iFood pago em dinheiro: entra na loja e a comissão sai do repasse (repasse negativo)', () => {
    const f = fluxosDoPedido(ped({ pagamentos: [{ meio: 'dinheiro', valor: 110 }] }), PR)!
    expect(f.find((x) => x.destino === 'dinheiro')!.valor).toBe(110)
    expect(f.find((x) => x.destino === 'repasse_ifood')!.valor).toBe(-10)
  })
  it('a soma dos fluxos é igual ao líquido da cascata', () => {
    const pedidos = [
      ped({ id: '1', descontos: 5, taxasServicoCliente: 1, totalPago: 106, pagamentos: [{ meio: 'cartao_entrega', valor: 106 }] }),
      ped({ id: '2', canal: 'anotaai', taxasServicoCliente: 1, totalPago: 111, pagamentos: [{ meio: 'online_plataforma', valor: 61 }, { meio: 'dinheiro', valor: 50 }] }),
    ]
    for (const p of pedidos) {
      const soma = fluxosDoPedido(p, PR)!.reduce((s, x) => s + x.valor, 0)
      expect(soma).toBeCloseTo(cascata([p], PR).liquido!, 1)
    }
  })
  it('Anota Aí cartão cai em D+1', () => {
    const f = fluxosDoPedido(ped({ canal: 'anotaai', pagamentos: [{ meio: 'cartao_entrega', valor: 110 }] }), PR)!
    expect(f[0]).toMatchObject({ destino: 'cartao', dataPrevista: '2026-03-05' })
    expect(f[0].valor).toBeCloseTo(107.8)
  })
})

describe('status do repasse', () => {
  const r = { previsto: 1000, dataPrevista: '2026-03-11', recebido: null as number | null }
  it('sem extrato é sem_dados', () => expect(statusRepasse(r, '2026-03-20', false)).toBe('sem_dados'))
  it('não recebido depois da data é atrasado', () => expect(statusRepasse(r, '2026-03-12', true)).toBe('atrasado'))
  it('não recebido até a data é pendente', () => expect(statusRepasse(r, '2026-03-11', true)).toBe('pendente'))
  it('dentro da tolerância é ok', () => expect(statusRepasse({ ...r, recebido: 996 }, '2026-03-12', true)).toBe('ok'))
  it('fora da tolerância é divergente', () => expect(statusRepasse({ ...r, recebido: 950 }, '2026-03-12', true)).toBe('divergente'))
})

describe('agrupamento de repasses e recebíveis', () => {
  const pedidos = [
    ped({ id: '1', data: '2026-03-02' }), ped({ id: '2', data: '2026-03-06' }), ped({ id: '3', data: '2026-03-10' }),
    ped({ id: '4', canal: 'anotaai', data: '2026-03-10', pagamentos: [{ meio: 'dinheiro', valor: 110 }] }),
  ]
  const fluxos = pedidos.flatMap((p) => fluxosDoPedido(p, PR)!)
  it('agrupa o iFood por semana e deixa dinheiro de fora', () => {
    const r = agruparRepasses(fluxos, '2026-03-12', null)
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ canal: 'ifood', dataPrevista: '2026-03-11', pedidos: 2, status: 'sem_dados', recebido: null, referencia: 'Semana 02/03 a 08/03' })
    expect(r[0].previsto).toBeCloseTo(2 * (110 - 10 - 2.2))
  })
  it('concilia com extrato', () => {
    const r = agruparRepasses(fluxos, '2026-03-20', [{ canal: 'ifood', destino: 'repasse_ifood', dataPrevista: '2026-03-11', valor: 195.6, dataRecebida: '2026-03-11' }])
    expect(r[0].status).toBe('ok')
    expect(r[1].status).toBe('atrasado')
  })
  it('lista só os recebíveis futuros dentro da janela', () => {
    const rec = recebiveisFuturos(fluxos, '2026-03-12', 10)
    expect(rec).toEqual([{ data: '2026-03-18', valor: 97.8, canal: 'ifood' }])
  })
})

describe('períodos e série', () => {
  it('presets', () => {
    expect(periodoPreset('7d', '2026-03-10')).toEqual({ inicio: '2026-03-04', fim: '2026-03-10' })
    expect(periodoPreset('mes', '2026-03-10')).toEqual({ inicio: '2026-03-01', fim: '2026-03-10' })
    expect(periodoPreset('mes_anterior', '2026-03-10')).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' })
    expect(periodoPreset('mes_anterior', '2026-01-15')).toEqual({ inicio: '2025-12-01', fim: '2025-12-31' })
  })
  it('série diária com recebido null sem extrato', () => {
    const p = { inicio: '2026-03-02', fim: '2026-03-04' }
    const s = serieFaturamento(p, [ped({ data: '2026-03-02' })], [], null, PR)
    expect(s.granularidade).toBe('dia')
    expect(s.pontos).toHaveLength(3)
    expect(s.pontos[0]).toMatchObject({ bruto: 110, recebido: null })
    expect(s.pontos[0].liquido).toBeCloseTo(97.8)
  })
  it('agrupa por semana em períodos longos', () => {
    const s = serieFaturamento({ inicio: '2026-01-01', fim: '2026-03-31' }, [], [], [], PR)
    expect(s.granularidade).toBe('semana')
    expect(s.pontos[0].chave).toBe('2025-12-29')
    expect(s.pontos[0].recebido).toBe(0)
  })
})

describe('agrupamento semanal de repasses', () => {
  const base = { canal: 'anotaai' as const, destino: 'cartao' as const, referencia: '', dataRecebida: null, vendasDe: '', vendasAte: '', pedidos: 1 }
  it('soma por semana e pega o pior status', () => {
    const g = agruparPorSemana([
      { ...base, dataPrevista: '2026-03-03', previsto: 100, recebido: 100, diferenca: 0, status: 'ok' },
      { ...base, dataPrevista: '2026-03-05', previsto: 50, recebido: 40, diferenca: -10, status: 'divergente' },
      { ...base, dataPrevista: '2026-03-10', previsto: 70, recebido: null, diferenca: null, status: 'pendente' },
    ])
    expect(g).toHaveLength(2)
    expect(g[0]).toMatchObject({ semana: '2026-03-02', previsto: 150, recebido: 140, diferenca: -10, status: 'divergente', itens: 2 })
    expect(g[1]).toMatchObject({ recebido: null, status: 'pendente' })
  })
  it('pior status', () => {
    expect(piorStatus(['ok', 'atrasado', 'pendente'])).toBe('atrasado')
    expect(piorStatus(['sem_dados', 'ok'])).toBe('sem_dados')
  })
})

describe('relatório mensal do iFood no lugar da estimativa', () => {
  const rel = {
    repasses: [{ data: '2026-12-30', valor: 2140.17, apuracaoInicio: '2026-12-01', apuracaoFim: '2026-12-06', pedidos: 60 }],
    coberturas: [{ inicio: '2026-12-01', fim: '2026-12-23' }],
  }
  const fl = (dataVenda: string, destino: 'repasse_ifood' | 'cartao' = 'repasse_ifood') =>
    ({ pedidoId: dataVenda, canal: 'ifood' as const, destino, dataVenda, dataPrevista: '2026-12-09', valor: 10 })

  it('tira só os repasses do iFood de vendas cobertas pelo relatório', () => {
    const r = semFluxosCobertos([fl('2026-12-02'), fl('2026-12-24'), fl('2026-12-02', 'cartao')], rel)
    expect(r.map((f) => `${f.dataVenda}|${f.destino}`)).toEqual(['2026-12-24|repasse_ifood', '2026-12-02|cartao'])
    expect(semFluxosCobertos([fl('2026-12-02')], null)).toHaveLength(1)
  })
  it('mostra os repasses do relatório marcados como fonte relatório', () => {
    const r = repassesDoRelatorio(rel, '2026-11-30', '2026-12-26', '2026-12-26', null)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ dataPrevista: '2026-12-30', previsto: 2140.17, fonte: 'relatorio', referencia: 'Semana 01/12 a 06/12', pedidos: 60 })
    expect(repassesDoRelatorio(rel, '2027-01-05', '2027-01-31', '2026-12-26', null)).toHaveLength(0)
  })
  it('descobre a regra de pagamento pelo relatório (quarta-feira, 4 semanas depois do domingo)', () => {
    expect(regraDoRelatorio(rel)).toEqual({ diaPagamento: 3, semanasAposFechamento: 4 })
    const cfg = configComRelatorio(rel)
    expect(dataRepasseIfood('2026-12-02', cfg)).toBe('2026-12-30')
    expect(regraDoRelatorio(null)).toBeNull()
  })
  it('semana que vira o mês: junta relatório e estimado numa linha só', () => {
    const est = { canal: 'ifood' as const, destino: 'repasse_ifood' as const, referencia: 'x', previsto: 100, dataPrevista: '2026-12-30', recebido: 300, dataRecebida: '2026-12-30', status: 'divergente' as const, diferenca: 200, pedidos: 3, vendasDe: '2026-12-01', vendasAte: '2026-12-06' }
    const rel2 = { ...est, previsto: 200, pedidos: 2, vendasDe: '2026-11-30', vendasAte: '2026-11-30', fonte: 'relatorio' as const }
    const r = juntarComRelatorio([est], [rel2], '2026-12-31', true)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ previsto: 300, recebido: 300, status: 'ok', fonte: 'misto', pedidos: 5, referencia: 'Semana 30/11 a 06/12' })
  })
})
