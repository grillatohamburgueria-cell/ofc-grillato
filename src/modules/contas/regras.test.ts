import { describe, expect, it } from 'vitest'
import {
  agrupar, diasDeAtraso, ehCartao, gerarParcelas, indicadores, lerValor, mesesParaGerar, situacao, somarMeses,
  sugerirPagamentos, temaDaConta, valorEstimado, type Conta, type Movimento,
} from './regras'

// Dados inventados para teste.
const HOJE = '2026-12-20'
let seq = 0
function conta(p: Partial<Conta>): Conta {
  return {
    id: `c${++seq}`, descricao: 'Conta', fornecedor_id: null, fornecedor: null, categoria: null, valor: 100,
    data_vencimento: HOJE, data_pagamento: null, conta_bancaria_id: null, forma_pagamento: 'Boleto', status: 'aberto',
    observacoes: null, linha_digitavel: null, origem: 'manual', extrato_id: null, pago_automaticamente: false, ...p,
  }
}
function mov(p: Partial<Movimento>): Movimento {
  return { id: `m${++seq}`, data: HOJE, descricao: 'PAGAMENTO', valor: -100, categoria_pluggy: null, grupo: null, conta_bancaria_id: null, conta: 'Banco A', ...p }
}

describe('situação e grupos', () => {
  it('aberto com vencimento passado conta como vencido', () => {
    expect(situacao(conta({ data_vencimento: '2026-12-19' }), HOJE)).toBe('vencido')
    expect(situacao(conta({ data_vencimento: HOJE }), HOJE)).toBe('a_vencer')
    expect(situacao(conta({ status: 'atrasado', data_vencimento: '2026-12-25' }), HOJE)).toBe('vencido')
    expect(diasDeAtraso(conta({ data_vencimento: '2026-12-10' }), HOJE)).toBe(10)
  })
  it('cartão de crédito vai para grupo próprio', () => {
    expect(ehCartao({ forma_pagamento: 'cartao_credito' })).toBe(true)
    expect(ehCartao({ forma_pagamento: 'Cartão' })).toBe(true)
    expect(ehCartao({ forma_pagamento: 'Boleto' })).toBe(false)
    expect(ehCartao({ forma_pagamento: null })).toBe(false)
    const g = agrupar([
      conta({ forma_pagamento: 'cartao_credito', data_vencimento: '2026-07-30', status: 'atrasado' }),
      conta({ forma_pagamento: 'cartao_credito', data_vencimento: '2027-01-30' }),
      conta({ data_vencimento: '2026-12-22' }),
      conta({ data_vencimento: '2026-12-21' }),
      conta({ data_vencimento: '2026-12-01' }),
    ], HOJE)
    expect(g.cartaoVencidos).toHaveLength(1)
    expect(g.cartaoAVencer).toHaveLength(1)
    expect(g.aVencer.map((c) => c.data_vencimento)).toEqual(['2026-12-21', '2026-12-22'])
    expect(g.vencidos).toHaveLength(1)
  })
  it('pagos: só os últimos 60 dias, mais recentes primeiro', () => {
    const g = agrupar([
      conta({ status: 'pago', data_pagamento: '2026-12-01' }),
      conta({ status: 'pago', data_pagamento: '2026-09-01' }),
      conta({ status: 'pago', data_pagamento: '2026-12-15' }),
      conta({ status: 'cancelado' }),
    ], HOJE)
    expect(g.pagos.map((c) => c.data_pagamento)).toEqual(['2026-12-15', '2026-12-01'])
  })
  it('selo de valor estimado só para conta fixa não paga', () => {
    expect(valorEstimado({ origem: 'fixo', status: 'aberto' })).toBe(true)
    expect(valorEstimado({ origem: 'fixo', status: 'pago' })).toBe(false)
    expect(valorEstimado({ origem: 'manual', status: 'aberto' })).toBe(false)
    expect(valorEstimado({ origem: 'fixo', status: 'inativo' })).toBe(false)
  })
  it('conta inativa (pausada) sai dos vencidos, do a vencer e dos totais', () => {
    // vencimento passado, mas pausada: não é vencido
    expect(situacao(conta({ status: 'inativo', data_vencimento: '2026-12-01' }), HOJE)).toBe('inativo')
    const g = agrupar([
      conta({ status: 'inativo', data_vencimento: '2026-12-01' }),
      conta({ status: 'inativo', data_vencimento: '2026-12-25' }),
      conta({ data_vencimento: '2026-12-10' }),
    ], HOJE)
    expect(g.inativas).toHaveLength(2)
    expect(g.vencidos).toHaveLength(1)
    expect(g.aVencer).toHaveLength(0)
    // não entra em nenhum total
    const ind = indicadores([
      conta({ status: 'inativo', valor: 999, data_vencimento: '2026-12-01' }),
      conta({ status: 'inativo', valor: 999, data_vencimento: '2026-12-25' }),
    ], HOJE)
    expect(ind.vencido).toBe(0)
    expect(ind.vencer7).toBe(0)
    expect(ind.vencer30).toBe(0)
    expect(ind.qtdVencido).toBe(0)
  })
})

describe('indicadores', () => {
  it('soma 7 e 30 dias, vencido e pago no mês, com cartão à parte', () => {
    const r = indicadores([
      conta({ valor: 100, data_vencimento: '2026-12-22' }),
      conta({ valor: 200, data_vencimento: '2027-01-10', origem: 'fixo' }),
      conta({ valor: 400, data_vencimento: '2027-03-01' }),
      conta({ valor: 50, data_vencimento: '2026-12-01', status: 'atrasado' }),
      conta({ valor: 75, status: 'pago', data_pagamento: '2026-12-05' }),
      conta({ valor: 80, status: 'pago', data_pagamento: '2026-11-30' }),
      conta({ valor: 300, forma_pagamento: 'cartao_credito', data_vencimento: '2026-08-30', status: 'atrasado' }),
      conta({ valor: 999, status: 'cancelado' }),
    ], HOJE)
    expect(r.vencer7).toBe(100)
    expect(r.vencer30).toBe(300)
    expect(r.qtd30).toBe(2)
    expect(r.estimadas30).toBe(1)
    expect(r.vencido).toBe(50)
    expect(r.pagoMes).toBe(75)
    expect(r.cartaoAberto).toBe(300)
  })
})

describe('sugestão de pagamento pelo extrato', () => {
  it('acha saída de valor parecido dentro da janela', () => {
    const c = conta({ valor: 200, data_vencimento: '2026-12-10', status: 'atrasado' })
    const m = mov({ valor: -210, data: '2026-12-12' })
    const s = sugerirPagamentos([c], [m, mov({ valor: -210, data: '2026-11-01' }), mov({ valor: -400, data: '2026-12-11' })])
    expect(s.get(c.id)?.mov.id).toBe(m.id)
    expect(s.get(c.id)?.motivo).toBe('valor')
    expect(s.get(c.id)?.valorReal).toBe(210)
    expect(s.get(c.id)?.diferenca).toBe(10)
  })
  it('conta de energia casa com categoria Electricity mesmo com valor bem diferente', () => {
    const c = conta({ descricao: 'Energia', valor: 500, data_vencimento: '2026-12-15', origem: 'fixo' })
    expect(temaDaConta(c)?.nome).toBe('energia')
    const m = mov({ valor: -312.4, data: '2026-12-16', categoria_pluggy: 'Electricity' })
    const s = sugerirPagamentos([c], [m])
    expect(s.get(c.id)?.motivo).toBe('tema')
    expect(s.get(c.id)?.valorReal).toBe(312.4)
  })
  it('ignora fora da janela, entradas, transferências internas, já usados e cartão', () => {
    const usada = conta({ status: 'pago', extrato_id: 'm-usado' })
    const c = conta({ valor: 100, data_vencimento: '2026-12-10' })
    const cartao = conta({ valor: 100, data_vencimento: '2026-12-10', forma_pagamento: 'cartao_credito' })
    const s = sugerirPagamentos([usada, c, cartao], [
      mov({ id: 'm-usado', valor: -100, data: '2026-12-10' }),
      mov({ valor: 100, data: '2026-12-10' }),
      mov({ valor: -100, data: '2026-12-10', grupo: 'transferencia_interna' }),
      mov({ valor: -100, data: '2026-12-02' }), // venc − 8
      mov({ valor: -100, data: '2026-12-26' }), // venc + 16
      mov({ valor: -120, data: '2026-12-10' }), // 20% a mais
    ])
    expect(s.size).toBe(0)
  })
  it('cada movimentação vai para uma conta só (a de melhor encaixe)', () => {
    const a = conta({ valor: 100, data_vencimento: '2026-12-10' })
    const b = conta({ valor: 105, data_vencimento: '2026-12-10' })
    const m = mov({ valor: -105, data: '2026-12-10' })
    const s = sugerirPagamentos([a, b], [m])
    expect(s.size).toBe(1)
    expect(s.get(b.id)?.mov.id).toBe(m.id)
  })
})

describe('cadastro', () => {
  it('soma meses respeitando o fim do mês', () => {
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28')
    expect(somarMeses('2026-12-10', 2)).toBe('2027-02-10')
    expect(mesesParaGerar(HOJE)).toEqual(['2026-12-01', '2027-01-01'])
  })
  it('gera N parcelas mensais numeradas', () => {
    const p = gerarParcelas('Fogão', 250, '2027-01-15', 3)
    expect(p.map((x) => x.descricao)).toEqual(['Fogão (1/3)', 'Fogão (2/3)', 'Fogão (3/3)'])
    expect(p.map((x) => x.data_vencimento)).toEqual(['2027-01-15', '2027-02-15', '2027-03-15'])
    expect(gerarParcelas('Luz', 90, '2027-01-15', 1)[0].descricao).toBe('Luz')
  })
  it('lê valor em reais; vazio vira null', () => {
    expect(lerValor('1.234,56')).toBe(1234.56)
    expect(lerValor('R$ 89,90')).toBe(89.9)
    expect(lerValor('1234.5')).toBe(1234.5)
    expect(lerValor('1.234')).toBe(1234)
    expect(lerValor('')).toBeNull()
    expect(lerValor('abc')).toBeNull()
  })
})
