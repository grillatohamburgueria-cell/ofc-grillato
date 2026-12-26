import { describe, expect, it } from 'vitest'
import { linhasDemo, mesesDemo } from './demo'
import {
  categoria, COLUNAS, coberto, dia, lembreteIfood, lerRelatorio, mesesFaltando, numero, repassesJuntos, resumir, somarMes,
} from './relatorio'

// Linhas SINTÉTICAS no formato do Relatório de Conciliação (não são dados reais).
type Cel = string | number | null
const cab = [...COLUNAS] as string[]
function linha(p: Partial<Record<(typeof COLUNAS)[number], Cel>>): Cel[] {
  const base: Record<string, Cel> = {
    competencia: '2026-12', fato_gerador: 'Venda', base_calculo: 0, percentual_taxa: 0, pedido_associado_ifood: 'p1', pedido_associado_ifood_curto: '1',
    data_criacao_pedido_associado: '2026-12-02T22:00:00.000Z', data_repasse_esperada: '2026-12-30', loja_id: 'LOJA-X', loja_id_curto: '9', cnpj: '00.000.000/0000-00',
    data_apuracao_inicio: '2026-12-01', data_apuracao_fim: '2026-12-06', responsavel_transacao: 'IFOOD', impacto_no_repasse: 'SIM', pedido_detalhes: '{"comprador":"segredo"}',
    metodo_pagamento: 'Pix',
  }
  const o: Record<string, Cel | undefined> = { ...base, ...p }
  return cab.map((c) => o[c] ?? null)
}

// Um mês pequeno com todos os tipos de lançamento.
const planilha: Cel[][] = [
  cab,
  // pedido p1: pago online
  linha({ tipo_lancamento: 'Entrada Financeira', descricao_lancamento: 'Entrada Financeira', valor: 90.99 }),
  linha({ tipo_lancamento: 'Cobrança', descricao_lancamento: 'Comissão do iFood (entrega própria da loja)', valor: -12, base_calculo: 100, percentual_taxa: 0.12 }),
  linha({ tipo_lancamento: 'Cobrança', descricao_lancamento: 'Taxa de transação', valor: -3.2, base_calculo: 100, percentual_taxa: 0.032 }),
  linha({ tipo_lancamento: 'Retenção', descricao_lancamento: 'Taxa de serviço iFood cobrada do cliente', valor: -0.99 }),
  linha({ tipo_lancamento: 'Retenção', descricao_lancamento: 'Taxa de conveniência por pagamento parcelado', valor: -1 }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pela loja no item', valor: -5, impacto_no_repasse: 'NÃO' }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pela loja no delivery', valor: -4, impacto_no_repasse: 'NÃO' }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pela loja no carrinho', valor: -2, impacto_no_repasse: 'NÃO' }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pelo iFood no item', valor: 10 }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pelo iFood no delivery', valor: 3 }),
  linha({ tipo_lancamento: 'Subsídio', descricao_lancamento: 'Promoção custeada pelo iFood no carrinho', valor: 1 }),
  // pedido p2: pago na entrega (recebido direto pela loja), outra semana
  linha({ tipo_lancamento: 'Entrada Financeira', descricao_lancamento: 'Entrada Financeira', valor: 50, impacto_no_repasse: 'NÃO', responsavel_transacao: 'LOJA', pedido_associado_ifood: 'p2', data_repasse_esperada: '2027-01-06', data_apuracao_inicio: '2026-12-07', data_apuracao_fim: '2026-12-13', data_criacao_pedido_associado: '2026-12-08T23:00:00Z' }),
  linha({ tipo_lancamento: 'Cobrança', descricao_lancamento: 'Comissão do iFood (entrega própria da loja)', valor: -6, base_calculo: 50, pedido_associado_ifood: 'p2', data_repasse_esperada: '2027-01-06', responsavel_transacao: 'LOJA', data_apuracao_inicio: '2026-12-07', data_apuracao_fim: '2026-12-13', data_criacao_pedido_associado: '2026-12-08T23:00:00Z' }),
  // ajustes
  linha({ tipo_lancamento: 'Reembolso', descricao_lancamento: 'Reembolso taxa de serviço iFood cobrada do cliente', valor: 0.5, pedido_associado_ifood: null }),
  linha({ tipo_lancamento: 'Reembolso subsídio', descricao_lancamento: 'Reembolso subsídio', valor: 2, pedido_associado_ifood: null }),
]

describe('leitura do arquivo', () => {
  it('lê o relatório, detecta o mês e descarta CNPJ, loja e detalhes do pedido', () => {
    const r = lerRelatorio(planilha)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.competencia).toBe('2026-12-01')
    expect(r.linhas).toHaveLength(15)
    const json = JSON.stringify(r.linhas)
    expect(json).not.toContain('00.000.000')
    expect(json).not.toContain('LOJA-X')
    expect(json).not.toContain('segredo')
    for (const l of r.linhas) {
      expect(Object.keys(l)).not.toContain('cnpj')
      expect(Object.keys(l)).not.toContain('loja_id')
      expect(Object.keys(l)).not.toContain('pedido_detalhes')
    }
    expect(r.linhas[5].impacto_repasse).toBe(false)
    expect(r.linhas[0].data_repasse).toBe('2026-12-30')
  })

  it('recusa arquivo que não é o relatório, com mensagem clara', () => {
    const r = lerRelatorio([['Data', 'Descrição', 'Valor'], ['2026-12-01', 'Pix', 10]])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/Relatório de Conciliação/)
    const r2 = lerRelatorio([['competencia', 'tipo_lancamento', 'valor']])
    expect(r2.ok).toBe(false)
    if (!r2.ok) expect(r2.erro).toMatch(/Faltam as colunas/)
  })

  it('recusa arquivo com mais de um mês', () => {
    const r = lerRelatorio([cab, linha({ tipo_lancamento: 'Entrada Financeira', valor: 1 }), linha({ competencia: '2026-11', tipo_lancamento: 'Entrada Financeira', valor: 1 })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/mais de um mês/)
  })

  it('números e datas em formatos diferentes', () => {
    expect(numero('1.234,56')).toBe(1234.56)
    expect(numero('-5.0')).toBe(-5)
    expect(numero('')).toBeNull()
    expect(dia('30/12/2026')).toBe('2026-12-30')
    expect(dia(new Date(Date.UTC(2026, 11, 30)))).toBe('2026-12-30')
  })
})

describe('classificação', () => {
  it('separa cada tipo de lançamento', () => {
    expect(categoria('Cobrança', 'Comissão do iFood (entrega própria da loja)')).toBe('comissao')
    expect(categoria('Cobrança', 'Taxa de transação')).toBe('taxa_transacao')
    expect(categoria('Retenção', 'Taxa de serviço iFood cobrada do cliente')).toBe('taxa_servico')
    expect(categoria('Retenção', 'Taxa de conveniência por pagamento parcelado')).toBe('retencao_outra')
    expect(categoria('Subsídio', 'Promoção custeada pela loja no item')).toBe('promo_loja_item')
    expect(categoria('Subsídio', 'Promoção custeada pela loja no delivery')).toBe('promo_loja_entrega')
    expect(categoria('Subsídio', 'Promoção custeada pela loja no carrinho')).toBe('promo_loja_carrinho')
    expect(categoria('Subsídio', 'Promoção custeada pelo iFood no item')).toBe('promo_ifood_item')
    expect(categoria('Reembolso subsídio', 'Reembolso subsídio')).toBe('reembolso')
    expect(categoria('Entrada Financeira', 'Entrada Financeira')).toBe('entrada')
    expect(categoria('Algo novo', 'x')).toBe('outro')
  })
})

describe('resumo do mês (mesma conta do portal)', () => {
  const r = lerRelatorio(planilha)
  if (!r.ok) throw new Error('falhou a leitura')
  const m = resumir(r.competencia, r.linhas)

  it('Taxas e comissões = Cobrança', () => {
    expect(m.taxasComissoes).toBe(-21.2)
    expect(m.comissao).toBe(-18)
    expect(m.baseComissao).toBe(150)
  })
  it('Serviços e promoções = promoções custeadas pela loja', () => {
    expect(m.promoLoja).toEqual({ item: -5, entrega: -4, carrinho: -2, outras: 0, total: -11 })
    expect(m.promoIfood.total).toBe(14)
  })
  it('Ajustes = reembolsos', () => {
    expect(m.ajustes).toBe(2.5)
  })
  it('Vendas = entrada + promoções do iFood + promoções da loja − taxa de serviço do cliente', () => {
    // 140,99 de entrada + 14 do iFood + 11 da loja − 1,99 retido
    expect(m.vendas).toBe(164)
  })
  it('Total faturamento = vendas + taxas + promoções + ajustes = repasses + recebido direto', () => {
    expect(m.totalFaturamento).toBe(134.3)
    expect(m.recebidoDiretoLoja).toBe(50)
    expect(m.pagoPeloIfood).toBe(84.3)
    expect(m.totalFaturamento).toBeCloseTo(m.pagoPeloIfood + m.recebidoDiretoLoja, 2)
  })
  it('repasses por data (só o que passa pelo repasse) e pedidos distintos', () => {
    expect(m.pedidos).toBe(2)
    expect(m.repasses.map((x) => [x.data, x.valor])).toEqual([['2026-12-09', 90.3], ['2026-12-16', -6]])
    expect(m.cobertura).toEqual({ inicio: '2026-12-01', fim: '2026-12-08' })
  })
  it('os dados de exemplo fecham a mesma conta', () => {
    const d = resumir('2026-10-01', linhasDemo('2026-10-01'))
    expect(d.totalFaturamento).toBeCloseTo(d.pagoPeloIfood + d.recebidoDiretoLoja, 1)
    expect(d.totalFaturamento).toBeCloseTo(d.vendas + d.taxasComissoes + d.promoLoja.total + d.ajustes, 2)
    expect(mesesDemo('2026-12-26').map((x) => x.competencia)).toEqual(['2026-11-01', '2026-09-01'])
  })
})

describe('lembrete e meses faltando', () => {
  it('do dia 1 ao 7 lembra o mês anterior; depois do dia 7 fica urgente; some quando importado', () => {
    expect(lembreteIfood('2027-01-03', [])).toEqual({ mes: '2026-12-01', urgente: false, texto: 'Envie o relatório do iFood de dezembro (Financeiro → Relatório do iFood).' })
    expect(lembreteIfood('2027-01-08', [])?.urgente).toBe(true)
    expect(lembreteIfood('2027-01-03', ['2026-12-01'])).toBeNull()
  })
  it('marca os meses fechados que faltam', () => {
    expect(mesesFaltando('2026-12-26', ['2026-11-01', '2026-09-01'])).toEqual(['2026-10-01'])
    expect(somarMes('2026-01-01', -1)).toBe('2025-12-01')
  })
})

describe('uso na conciliação', () => {
  it('junta repasses da semana que vira o mês e diz quais dias estão cobertos', () => {
    const j = repassesJuntos([
      { repasses: [{ data: '2027-01-06', valor: 100, apuracaoInicio: '2026-12-28', apuracaoFim: '2026-12-31', pedidos: 5 }] },
      { repasses: [{ data: '2027-01-06', valor: 50, apuracaoInicio: '2027-01-01', apuracaoFim: '2027-01-03', pedidos: 2 }] },
    ])
    expect(j).toEqual([{ data: '2027-01-06', valor: 150, apuracaoInicio: '2026-12-28', apuracaoFim: '2027-01-03', pedidos: 7 }])
    expect(coberto('2026-12-10', [{ inicio: '2026-12-01', fim: '2026-12-23' }])).toBe(true)
    expect(coberto('2026-12-24', [{ inicio: '2026-12-01', fim: '2026-12-23' }])).toBe(false)
  })
})

import { dataPagamentoReal } from './relatorio'
describe('dataPagamentoReal (antecipação semanal)', () => {
  it('cai na quarta seguinte ao fim da apuração, como no portal', () => {
    expect(dataPagamentoReal('2026-12-06')).toBe('2026-12-09')
    expect(dataPagamentoReal('2026-12-13')).toBe('2026-12-16')
    expect(dataPagamentoReal('2026-12-20')).toBe('2026-12-23')
    expect(dataPagamentoReal('2026-12-27')).toBe('2026-12-30')
    expect(dataPagamentoReal(null)).toBeNull()
  })
})
