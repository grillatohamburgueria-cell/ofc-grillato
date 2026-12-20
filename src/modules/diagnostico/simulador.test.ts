import { describe, expect, it } from 'vitest'
import { ALAVANCAS_ZERADAS, parametrosDaBase, simular, type Parametros } from './simulador'

const base: Parametros = {
  ifoodPedidos: 100, ifoodEntraPorPedido: 30, ifoodDescontoPorPedido: 20, ifoodPrecoCheioPorPedido: 50, ifoodCmvPorPedido: 10,
  pctDescontoPagoPelaLoja: 0.5, comissaoIfood: 0.2, taxaAntecipacao: 0,
  diretoPedidos: 50, diretoEntraPorPedido: 60, diretoCmvPorPedido: 20, taxaCartaoDireto: 0, embalagemPorPedido: 0,
  custosFixos: 3000, entregasEquipe: 500, dividas: 1000, outros: 0,
  proLaborePorSocio: 500, socios: 2,
  ...ALAVANCAS_ZERADAS, perdaPedidosSeCortarTudo: 0,
}

describe('simular', () => {
  it('cenário de hoje: contribuição, custos e sobra', () => {
    const r = simular(base)
    expect(r.ifood.sobraPorPedido).toBe(20) // 30 - 10
    expect(r.direto.sobraPorPedido).toBe(40) // 60 - 20
    expect(r.contribuicao).toBe(4000) // 100*20 + 50*40
    expect(r.custos.total).toBe(4500)
    expect(r.resultadoAntesProLabore).toBe(-500)
    expect(r.sobra).toBe(-1500)
    expect(r.proLaborePossivelPorSocio).toBe(0)
    // contribuição média = 4000/150 = 26,67 → 1500/26,67 = 56,25 → 57 pedidos
    expect(r.pedidosParaFechar).toBe(57)
  })
  it('cortar a promoção da loja devolve o desconto menos a comissão', () => {
    const r = simular({ ...base, cortePromoLoja: 1 })
    // 20 * 0,5 * 1 * (1 - 0,2) = 8 a mais por pedido
    expect(r.ifood.sobraPorPedido).toBe(28)
  })
  it('perda de pedidos é proporcional ao corte', () => {
    const r = simular({ ...base, cortePromoLoja: 0.5, perdaPedidosSeCortarTudo: 0.4 })
    expect(r.ifood.pedidos).toBeCloseTo(80) // perde 20%
  })
  it('migrar para o direto: preço cheio menos cupom, sem comissão', () => {
    const r = simular({ ...base, migrarParaDireto: 0.2, cupomDireto: 0.1 })
    expect(r.migrados.pedidos).toBe(20)
    expect(r.migrados.sobraPorPedido).toBe(35) // 50*0,9 - 10
    expect(r.ifood.pedidos).toBe(80)
  })
  it('renegociação, corte de fixos e ajuste de CMV', () => {
    const r = simular({ ...base, corteDividas: 0.5, corteCustosFixos: 0.1, ajusteCmv: 0.5 })
    expect(r.custos.dividas).toBe(500)
    expect(r.custos.fixos).toBe(2700)
    expect(r.ifood.sobraPorPedido).toBe(15) // 30 - 15
  })
  it('quando já sobra, não pede pedidos extras', () => {
    expect(simular({ ...base, custosFixos: 0, dividas: 0 }).pedidosParaFechar).toBe(0)
  })
})

describe('parametrosDaBase', () => {
  it('converte janela semanal e de 42 dias em números mensais', () => {
    const { params, lacunas } = parametrosDaBase({
      janela: { ini: '2026-01-01', fim: '2026-02-11' },
      ifood: null,
      anotaai: { pedidos: 42, pago: 4200, desconto: 0, bruto: 4200, cmv: 840 },
      ifood_semanal: { semanas: 5, pedidos: 70, repasse: 2100, pago: 2000, desconto: 700, bruto: 3500, cmv: 700 },
      custos_fixos_plano: 3000,
      mov90: { divida: 900, entregas: 300 },
      premissas: { taxa_cartao_direto: 0.02 },
    })
    expect(params.ifoodPedidos).toBeCloseTo(60) // 70 em 35 dias → 60 em 30
    expect(params.ifoodEntraPorPedido).toBe(30)
    expect(params.diretoPedidos).toBe(30)
    expect(params.diretoEntraPorPedido).toBeCloseTo(98)
    expect(params.dividas).toBe(300)
    expect(params.entregasEquipe).toBe(100)
    expect(lacunas.some((l) => l.includes('Motoboy'))).toBe(false)
  })
})

describe('parcelas do plano', () => {
  it('saem dos fixos e entram em dívidas, sem contar duas vezes', () => {
    const { params } = parametrosDaBase({
      janela: { ini: '', fim: '' }, ifood: null, anotaai: null, ifood_semanal: null,
      custos_fixos_plano: 3000,
      plano_itens: [{ nome: 'Funcionário', valor: 1500 }, { nome: 'Freezer — 10x', valor: 400 }, { nome: 'Parcela do empréstimo', valor: 300 }, { nome: 'Energia', valor: 800 }],
      mov90: { divida: 600 }, premissas: {},
    })
    expect(params.custosFixos).toBe(2300)
    expect(params.dividas).toBe(700) // max(600/3, 400+300)
  })
})
