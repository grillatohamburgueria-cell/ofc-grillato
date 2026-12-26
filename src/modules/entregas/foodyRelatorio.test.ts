import { describe, expect, it } from 'vitest'
import {
  COLUNAS, canalDe, combustivelEstimado, custoPorKm, dataHoraFoody, diaFoody, lerCombustivel,
  lerRelatorioFoody, numero, paraImportar, resumirPorDiaEntregador, totaisDe, type ItemFoody,
} from './foodyRelatorio'

// Monta uma linha do relatório a partir de pares coluna→valor (dados SINTÉTICOS).
function linha(vals: Partial<Record<(typeof COLUNAS)[number], unknown>>): unknown[] {
  return COLUNAS.map((c) => (c in vals ? vals[c] : null))
}
const cab = [...COLUNAS] as unknown[]

describe('leitura de datas (fuso São Paulo)', () => {
  it('dd/mm/aaaa hh:mm:ss vira ISO -03:00', () => {
    expect(dataHoraFoody('18/12/2026 19:30:48')).toBe('2026-12-18T19:30:48-03:00')
    expect(diaFoody('18/12/2026 19:30:48')).toBe('2026-12-18')
  })
  it('aceita só data e Date real; recusa lixo', () => {
    expect(dataHoraFoody('01/02/2026')).toBe('2026-02-01T00:00:00-03:00')
    expect(diaFoody(new Date(Date.UTC(2026, 11, 19, 0, 4, 11)))).toBe('2026-12-19')
    expect(dataHoraFoody('')).toBeNull()
    expect(dataHoraFoody('não é data')).toBeNull()
  })
})

describe('numero', () => {
  it('lê número, vírgula e milhar', () => {
    expect(numero(94.88)).toBe(94.88)
    expect(numero('14,0')).toBe(14)
    expect(numero('1.234,56')).toBe(1234.56)
    expect(numero('R$ 8,00')).toBe(8)
    expect(numero('')).toBeNull()
    expect(numero(null)).toBeNull()
  })
})

describe('canalDe', () => {
  it('mapeia a origem do Foody', () => {
    expect(canalDe('api_anota_ai')).toBe('anotaai')
    expect(canalDe('api_ifood')).toBe('ifood')
    expect(canalDe('balcao')).toBe('outro')
  })
})

describe('lerRelatorioFoody', () => {
  it('recusa arquivo que não é o relatório', () => {
    const r = lerRelatorioFoody([['foo', 'bar'], ['1', '2']])
    expect(r.ok).toBe(false)
  })

  it('km usa a rota; se vazia, cai no raio', () => {
    const rows = [cab, linha({
      'N Pedido': '778', 'Data e hora': '18/12/2026 19:30:48', 'Situação': 'Finalizado', 'Entregador': 'Exemplo A',
      'Distância em raio (km)': 0.23, 'Distância em rota (km)': '', 'Taxa do entregador': 0, 'Taxa de entrega': 0,
      'Valor total do pedido': 55.4, 'Origem': 'api_anota_ai', 'Data e horario (entregue)': '18/12/2026 19:50:03',
    }), linha({
      'N Pedido': '779', 'Data e hora': '18/12/2026 20:33:11', 'Situação': 'Finalizado', 'Entregador': 'Exemplo A',
      'Distância em raio (km)': 5.0, 'Distância em rota (km)': 4.71, 'Taxa do entregador': 8, 'Taxa de entrega': 14,
      'Valor total do pedido': 94.88, 'Origem': 'api_anota_ai',
    })]
    const r = lerRelatorioFoody(rows)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.itens).toHaveLength(2)
    expect(r.itens[0].km).toBe(0.23)  // rota vazia → raio
    expect(r.itens[1].km).toBe(4.71)  // rota preenchida → rota
    expect(r.periodoInicio).toBe('2026-12-18')
    expect(r.periodoFim).toBe('2026-12-18')
    expect(r.itens[0].canal).toBe('anotaai')
    expect(r.itens[0].entregueEmIso).toBe('2026-12-18T19:50:03-03:00')
  })

  it('ignora cancelada/rejeitada/sem número; só grava Finalizado/Entregue', () => {
    const rows = [cab,
      linha({ 'N Pedido': '1', 'Data e hora': '18/12/2026 19:00:00', 'Situação': 'Finalizado', 'Entregador': 'A', 'Taxa do entregador': 5, 'Taxa de entrega': 8 }),
      linha({ 'N Pedido': '2', 'Data e hora': '18/12/2026 19:10:00', 'Situação': 'Entregue', 'Entregador': 'A', 'Taxa do entregador': 4, 'Taxa de entrega': 6 }),
      linha({ 'N Pedido': '3', 'Data e hora': '18/12/2026 19:20:00', 'Situação': 'Cancelado', 'Entregador': 'A', 'Taxa do entregador': 4, 'Taxa de entrega': 6 }),
      linha({ 'N Pedido': '4', 'Data e hora': '18/12/2026 19:30:00', 'Situação': 'Rejeitado', 'Entregador': 'A', 'Taxa do entregador': 4, 'Taxa de entrega': 6 }),
      linha({ 'N Pedido': '', 'Data e hora': '18/12/2026 19:40:00', 'Situação': 'Finalizado', 'Entregador': 'A', 'Taxa do entregador': 4, 'Taxa de entrega': 6 }),
    ]
    const r = lerRelatorioFoody(rows)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.itens.map((i) => i.numeroPedido)).toEqual(['1', '2'])
    expect(r.ignoradas).toBe(3)
  })

  it('dedupe por número dentro do arquivo (fica a última linha)', () => {
    const rows = [cab,
      linha({ 'N Pedido': '10', 'Data e hora': '18/12/2026 19:00:00', 'Situação': 'Finalizado', 'Entregador': 'A', 'Taxa do entregador': 5, 'Taxa de entrega': 8 }),
      linha({ 'N Pedido': '10', 'Data e hora': '18/12/2026 19:05:00', 'Situação': 'Finalizado', 'Entregador': 'A', 'Taxa do entregador': 6, 'Taxa de entrega': 9 }),
    ]
    const r = lerRelatorioFoody(rows)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.itens).toHaveLength(1)
    expect(r.itens[0].taxaEntregador).toBe(6)
    expect(r.duplicadas).toBe(1)
  })
})

describe('resumo por dia e entregador', () => {
  const itens: ItemFoody[] = [
    { numeroPedido: '1', data: '2026-12-18', dataHoraIso: '2026-12-18T19:00:00-03:00', situacao: 'Finalizado', km: 2, entregador: 'Exemplo A', taxaEntregador: 8, taxaCliente: 14, valorPedido: 90, entregueEmIso: null, canal: 'anotaai' },
    { numeroPedido: '2', data: '2026-12-18', dataHoraIso: '2026-12-18T20:00:00-03:00', situacao: 'Finalizado', km: 3, entregador: 'Exemplo A', taxaEntregador: 4, taxaCliente: 8, valorPedido: 70, entregueEmIso: null, canal: 'anotaai' },
    { numeroPedido: '3', data: '2026-12-19', dataHoraIso: '2026-12-19T19:00:00-03:00', situacao: 'Finalizado', km: 1, entregador: 'Exemplo B', taxaEntregador: 0, taxaCliente: 4, valorPedido: 50, entregueEmIso: null, canal: 'ifood' },
  ]

  it('loja_fica = taxa do cliente − taxa do entregador', () => {
    const linhas = resumirPorDiaEntregador(itens)
    expect(linhas).toHaveLength(2) // (18, A) e (19, B)
    const diaA = linhas.find((l) => l.data === '2026-12-18' && l.entregador === 'Exemplo A')!
    expect(diaA.nEntregas).toBe(2)
    expect(diaA.taxaCliente).toBe(22)
    expect(diaA.taxaEntregador).toBe(12)
    expect(diaA.lojaFica).toBe(10) // 22 − 12
    expect(diaA.kmTotal).toBe(5)
    const diaB = linhas.find((l) => l.entregador === 'Exemplo B')!
    expect(diaB.lojaFica).toBe(4) // 4 − 0
  })

  it('totais batem com a soma e com loja_fica', () => {
    const t = totaisDe(resumirPorDiaEntregador(itens))
    expect(t.nEntregas).toBe(3)
    expect(t.taxaCliente).toBe(26)
    expect(t.taxaEntregador).toBe(12)
    expect(t.lojaFica).toBe(14) // 26 − 12
    expect(t.kmTotal).toBe(6)
  })

  it('paraImportar leva só os campos permitidos (sem dados do cliente)', () => {
    const j = paraImportar(itens)
    expect(Object.keys(j[0]).sort()).toEqual(['canal', 'data', 'entregador', 'entregue_em', 'km', 'numero_pedido', 'situacao', 'taxa_cliente', 'taxa_entregador'])
  })
})

describe('combustível', () => {
  it('custo por km = preço ÷ km/l', () => {
    expect(custoPorKm({ precoLitro: 6.52, kmPorLitro: 35 })).toBeCloseTo(0.1863, 4)
    expect(combustivelEstimado(100, { precoLitro: 6.52, kmPorLitro: 35 })).toBeCloseTo(18.63, 2)
    expect(custoPorKm({ precoLitro: 6, kmPorLitro: 0 })).toBe(0)
  })
  it('lerCombustivel cai no padrão quando falta', () => {
    expect(lerCombustivel(null)).toEqual({ precoLitro: 6.52, kmPorLitro: 35 })
    expect(lerCombustivel({ preco_litro: 7, km_por_litro: 40 })).toEqual({ precoLitro: 7, kmPorLitro: 40 })
    expect(lerCombustivel({ preco_litro: 0, km_por_litro: -1 })).toEqual({ precoLitro: 6.52, kmPorLitro: 35 })
  })
})
