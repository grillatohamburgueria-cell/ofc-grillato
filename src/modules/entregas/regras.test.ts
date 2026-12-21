import { describe, expect, it } from 'vitest'
import {
  arredondarPara, calcularEntregador, comparativoTaxa, custoPorEntrega, inicioSemana, pendentesDeMarcacao, regraVigente,
  rotuloFaixa, sugerirTaxas, valorDaEntrega, type Entrega, type RegraPagamento,
} from './regras'

const regra = (r: Partial<RegraPagamento>): RegraPagamento => ({
  colaboradorId: 'm1', modo: 'fixo', diaria: 0, valorEntrega: 6, valorPadrao: null, faixasKm: [], bairros: [], vigenteDesde: '2026-01-01', ...r,
})
let seq = 0
const ent = (e: Partial<Entrega>): Entrega => ({
  id: `e${++seq}`, data: '2026-12-10', numeroPedido: null, canal: 'anotaai', quemEntregou: 'loja', colaboradorId: 'm1',
  bairro: null, distanciaKm: null, taxaCobrada: 5, valorPago: null, pagamentoId: null, ...e,
})

describe('valor por entrega', () => {
  it('fixo', () => expect(valorDaEntrega(regra({}), { bairro: null, distanciaKm: null })).toBe(6))
  it('por faixa de km, acima da última usa o padrão, sem distância fica null', () => {
    const r = regra({ modo: 'km', faixasKm: [{ ateKm: 5, valor: 8 }, { ateKm: 3, valor: 6 }], valorPadrao: 12 })
    expect(valorDaEntrega(r, { bairro: null, distanciaKm: 2.4 })).toBe(6)
    expect(valorDaEntrega(r, { bairro: null, distanciaKm: 3 })).toBe(6)
    expect(valorDaEntrega(r, { bairro: null, distanciaKm: 4.2 })).toBe(8)
    expect(valorDaEntrega(r, { bairro: null, distanciaKm: 9 })).toBe(12)
    expect(valorDaEntrega(r, { bairro: null, distanciaKm: null })).toBeNull()
  })
  it('por bairro ignora acento e maiúsculas; fora da lista usa o padrão', () => {
    const r = regra({ modo: 'bairro', bairros: [{ bairro: 'Jardim América', valor: 7 }], valorPadrao: null })
    expect(valorDaEntrega(r, { bairro: ' jardim america', distanciaKm: null })).toBe(7)
    expect(valorDaEntrega(r, { bairro: 'Centro', distanciaKm: null })).toBeNull()
  })
  it('rótulo da faixa', () => {
    const f = [{ ateKm: 3, valor: 6 }, { ateKm: 5, valor: 8 }]
    expect(rotuloFaixa(1, f)).toBe('até 3 km')
    expect(rotuloFaixa(4, f)).toBe('3 a 5 km')
    expect(rotuloFaixa(7.5, f)).toBe('acima de 5 km')
    expect(rotuloFaixa(null, f)).toBe('distância desconhecida')
  })
})

describe('quanto pagar ao entregador', () => {
  it('diária + por entrega: diária conta uma vez por dia trabalhado', () => {
    const es = [ent({}), ent({}), ent({ data: '2026-12-11' }), ent({ colaboradorId: 'm2' }), ent({ quemEntregou: 'plataforma' })]
    const c = calcularEntregador('m1', es, [regra({ diaria: 30, valorEntrega: 5 })])
    expect(c.entregas).toBe(3)
    expect(c.dias.map((d) => d.total)).toEqual([40, 35])
    expect(c.total).toBe(75)
    expect(c.semValor).toBe(0)
  })
  it('sem regra: não inventa valor', () => {
    const c = calcularEntregador('m1', [ent({})], [])
    expect(c.semRegra).toBe(true)
    expect(c.total).toBe(0)
    expect(c.semValor).toBe(1)
  })
  it('usa a regra vigente na data', () => {
    const rs = [regra({ valorEntrega: 5, vigenteDesde: '2026-01-01' }), regra({ valorEntrega: 7, vigenteDesde: '2026-12-11' })]
    expect(regraVigente(rs, 'm1', '2026-12-10')?.valorEntrega).toBe(5)
    const c = calcularEntregador('m1', [ent({ data: '2026-12-10' }), ent({ data: '2026-12-11' })], rs)
    expect(c.total).toBe(12)
  })
  it('entrega por km sem distância fica pendente e não soma', () => {
    const r = regra({ modo: 'km', faixasKm: [{ ateKm: 4, valor: 7 }] })
    const c = calcularEntregador('m1', [ent({ distanciaKm: 2 }), ent({ distanciaKm: null })], [r])
    expect(c.total).toBe(7)
    expect(c.semValor).toBe(1)
  })
})

describe('taxa cobrada x custo do motoboy', () => {
  it('rateia a diária entre as entregas do dia', () => {
    const es = [ent({}), ent({})]
    const custos = custoPorEntrega(es, [regra({ diaria: 20, valorEntrega: 5 })])
    expect([...custos.values()]).toEqual([15, 15])
  })
  it('entrega já paga usa o valor gravado', () => {
    const e = ent({ valorPago: 9 })
    expect(custoPorEntrega([e], [regra({ valorEntrega: 5 })]).get(e.id)).toBe(9)
  })
  it('diferença positiva = loja banca', () => {
    const es = [ent({ taxaCobrada: 4 }), ent({ taxaCobrada: 6 }), ent({ quemEntregou: 'plataforma', colaboradorId: null })]
    const c = comparativoTaxa(es, [regra({ diaria: 10, valorEntrega: 6 })])
    expect(c.entregasLoja).toBe(2)
    expect(c.entregasPlataforma).toBe(1)
    expect(c.taxaCobrada).toBe(10)
    expect(c.custo).toBe(22)
    expect(c.diferenca).toBe(12)
    expect(c.custoMedio).toBe(11)
  })
  it('falta de taxa ou custo deixa a diferença em branco', () => {
    expect(comparativoTaxa([ent({ taxaCobrada: null })], [regra({})]).diferenca).toBeNull()
    expect(comparativoTaxa([ent({})], []).diferenca).toBeNull()
  })
})

describe('sugestão de taxa', () => {
  it('arredonda para cima', () => {
    expect(arredondarPara(6.1)).toBe(6.5)
    expect(arredondarPara(6)).toBe(6)
    expect(arredondarPara(6.01, 1)).toBe(7)
  })
  it('por bairro, com mínimo de entregas', () => {
    const es = [
      ...[1, 2, 3].map(() => ent({ bairro: 'Centro', taxaCobrada: 4 })),
      ent({ bairro: 'Vila Nova', taxaCobrada: 3, data: '2026-12-12' }),
    ]
    const s = sugerirTaxas(es, [regra({ valorEntrega: 6.2 })], { agrupar: 'bairro' })
    const centro = s.find((x) => x.grupo === 'Centro')!
    expect(centro.custoMedio).toBe(6.2)
    expect(centro.sugestao).toBe(6.5)
    expect(centro.taxaMediaCobrada).toBe(4)
    const vila = s.find((x) => x.grupo === 'Vila Nova')!
    expect(vila.poucosDados).toBe(true)
    expect(vila.sugestao).toBeNull()
  })
  it('por faixa de km', () => {
    const f = [{ ateKm: 3, valor: 5 }, { ateKm: 6, valor: 8 }]
    const es = [1, 2, 4, 5].map((km) => ent({ distanciaKm: km, data: `2026-12-1${km}` }))
    const s = sugerirTaxas(es, [regra({ modo: 'km', faixasKm: f })], { agrupar: 'km', faixas: f, minimo: 2 })
    expect(s.map((x) => [x.grupo, x.sugestao])).toEqual([['3 a 6 km', 8], ['até 3 km', 5]])
  })
})

describe('apoio', () => {
  it('início da semana é segunda', () => {
    expect(inicioSemana('2026-12-20')).toBe('2026-12-14') // domingo
    expect(inicioSemana('2026-12-14')).toBe('2026-12-14')
  })
  it('pedidos sem marcação', () => {
    expect(pendentesDeMarcacao([{ numeroPedido: 'a' }, { numeroPedido: 'b' }], [{ numeroPedido: 'a' }])).toBe(1)
  })
})
