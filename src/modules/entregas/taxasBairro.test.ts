import { describe, expect, it } from 'vitest'
import { conferirCobranca, entregaGratis, lojaFica, ordenarPorKm, resumoTaxas, validarTaxa, type TaxaBairro } from './taxasBairro'

const tx = (t: Partial<TaxaBairro>): TaxaBairro => ({
  id: 't1', bairro: 'Centro', kmReferencia: 1, taxaCliente: 7, taxaEntregador: 5, ativo: true, observacao: null, ...t,
})

describe('lojaFica', () => {
  it('cliente menos entregador', () => expect(lojaFica({ taxaCliente: 7, taxaEntregador: 5 })).toBe(2))
  it('negativo quando a loja banca', () => expect(lojaFica({ taxaCliente: 0, taxaEntregador: 3 })).toBe(-3))
  it('arredonda centavos', () => expect(lojaFica({ taxaCliente: 9.5, taxaEntregador: 6.2 })).toBe(3.3))
})

describe('entregaGratis', () => {
  it('grátis quando taxa do cliente é zero', () => expect(entregaGratis({ taxaCliente: 0 })).toBe(true))
  it('não grátis quando cobra', () => expect(entregaGratis({ taxaCliente: 4 })).toBe(false))
})

describe('resumoTaxas', () => {
  it('conta total, ativos, grátis e onde a loja banca', () => {
    const r = resumoTaxas([
      tx({ id: 'a', taxaCliente: 0, taxaEntregador: 3 }), // grátis + loja banca
      tx({ id: 'b', taxaCliente: 7, taxaEntregador: 5 }),
      tx({ id: 'c', taxaCliente: 12, taxaEntregador: 13 }), // loja banca
      tx({ id: 'd', taxaCliente: 10, taxaEntregador: 7, ativo: false }), // inativo não conta
    ])
    expect(r).toEqual({ total: 4, ativos: 3, gratis: 1, lojaPaga: 2 })
  })
})

describe('ordenarPorKm', () => {
  it('ordena por km e joga nulo para o fim', () => {
    const r = ordenarPorKm([tx({ id: 'a', kmReferencia: 3 }), tx({ id: 'b', kmReferencia: null }), tx({ id: 'c', kmReferencia: 1 })])
    expect(r.map((x) => x.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('validarTaxa', () => {
  it('aceita vírgula e km opcional', () => {
    expect(validarTaxa({ bairro: ' Centro ', kmReferencia: '', taxaCliente: '7', taxaEntregador: '5,5' }))
      .toEqual({ bairro: 'Centro', kmReferencia: null, taxaCliente: 7, taxaEntregador: 5.5 })
  })
  it('exige bairro', () => expect(() => validarTaxa({ bairro: '  ', kmReferencia: '', taxaCliente: '7', taxaEntregador: '5' })).toThrow())
  it('recusa negativo', () => expect(() => validarTaxa({ bairro: 'X', kmReferencia: '', taxaCliente: '-1', taxaEntregador: '5' })).toThrow())
  it('exige taxas', () => expect(() => validarTaxa({ bairro: 'X', kmReferencia: '', taxaCliente: '', taxaEntregador: '5' })).toThrow())
})

describe('conferirCobranca', () => {
  it('agrupa por bairro normalizado e marca diferença', () => {
    const taxas = [tx({ bairro: 'Jardim São José', taxaCliente: 7 })]
    const r = conferirCobranca([
      { bairro: 'jardim sao jose', taxaCobrada: 5 },
      { bairro: 'Jardim São José', taxaCobrada: 7 },
    ], taxas)
    expect(r).toHaveLength(1)
    expect(r[0].entregas).toBe(2)
    expect(r[0].cobradaMedia).toBe(6)
    expect(r[0].cadastrada).toBe(7)
    expect(r[0].diferente).toBe(true)
  })
  it('ignora entregas sem bairro ou sem taxa', () => {
    expect(conferirCobranca([{ bairro: null, taxaCobrada: 5 }, { bairro: 'Centro', taxaCobrada: null }], [])).toEqual([])
  })
  it('bairro cobrado mas não cadastrado fica com cadastrada nula e não marca diferença', () => {
    const r = conferirCobranca([{ bairro: 'Novo', taxaCobrada: 8 }], [])
    expect(r[0].cadastrada).toBeNull()
    expect(r[0].diferente).toBe(false)
  })
})
