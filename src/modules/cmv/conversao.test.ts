import { describe, expect, it } from 'vitest'
import { converterSaldo, lerNumero, mudaSignificadoDoSaldo, novoSaldo, precoCompra, saldoEmUso, textoConversao } from './conversao'

describe('texto da conversão', () => {
  it('mostra 1 unidade de compra = fator unidades de uso', () => {
    expect(textoConversao('pct', 'un', 10)).toBe('1 pct = 10 un')
    expect(textoConversao('kg', 'g', 1000)).toBe('1 kg = 1.000 g')
    expect(textoConversao('fd', 'un', 400)).toBe('1 fd = 400 un')
    expect(textoConversao('balde', 'kg', 3.6)).toBe('1 balde = 3,6 kg')
  })
  it('não inventa texto quando falta dado', () => {
    expect(textoConversao(null, 'un', 10)).toBeNull()
    expect(textoConversao('pct', '', 10)).toBeNull()
    expect(textoConversao('pct', 'un', 0)).toBeNull()
    expect(textoConversao('pct', 'un', null)).toBeNull()
    expect(textoConversao('pct', 'un', NaN)).toBeNull()
  })
})

describe('leitura de número digitado', () => {
  it('aceita vírgula e ponto de milhar', () => {
    expect(lerNumero('10')).toBe(10)
    expect(lerNumero('0,25')).toBe(0.25)
    expect(lerNumero('1.000,5')).toBe(1000.5)
    expect(lerNumero('2.5')).toBe(2.5)
    expect(lerNumero('')).toBeNull()
    expect(lerNumero('abc')).toBeNull()
  })
})

describe('saldo quando o fator muda (estoque fica em unidade de compra)', () => {
  it('mantém a quantidade física: novo = antigo × fator antigo ÷ fator novo', () => {
    // 2 fardos de 500 un = 1000 un; o fardo passa a ter 400 un → 2,5 fardos
    expect(converterSaldo(2, 500, 400)).toBe(2.5)
    expect(saldoEmUso(2, 500)).toBe(saldoEmUso(2.5, 400))
    // caixa de 120 pães vira pacote de 10: 3 cx = 36 pct
    expect(converterSaldo(3, 120, 10)).toBe(36)
  })
  it('funciona com saldo negativo e arredonda a 3 casas como o banco', () => {
    expect(converterSaldo(-224.087, 120, 10)).toBe(-2689.044)
    expect(converterSaldo(1, 3, 7)).toBe(0.429)
  })
  it('fator igual não muda o número', () => {
    expect(converterSaldo(5.5, 100, 100)).toBe(5.5)
  })
  it('recusa fator zero ou negativo', () => {
    expect(() => converterSaldo(1, 0, 10)).toThrow()
    expect(() => converterSaldo(1, 10, -1)).toThrow()
  })
  it('opção "manter o número" não converte', () => {
    expect(novoSaldo(2, 500, 400, 'manter_numero')).toBe(2)
    expect(novoSaldo(2, 500, 400, 'manter_quantidade')).toBe(2.5)
  })
  it('detecta mudança de fator ou de unidade de compra (sem diferenciar maiúsculas)', () => {
    expect(mudaSignificadoDoSaldo({ unidadeCompra: 'fd', fator: 500 }, { unidadeCompra: 'fd', fator: 400 })).toBe(true)
    expect(mudaSignificadoDoSaldo({ unidadeCompra: 'CX', fator: 120 }, { unidadeCompra: 'pct', fator: 120 })).toBe(true)
    expect(mudaSignificadoDoSaldo({ unidadeCompra: 'CX', fator: 120 }, { unidadeCompra: 'cx ', fator: 120 })).toBe(false)
  })
})

describe('custo', () => {
  it('custo por unidade de uso não muda; só o preço por unidade de compra acompanha o fator', () => {
    expect(precoCompra(0.3, 500)).toBeCloseTo(150)
    expect(precoCompra(0.3, 400)).toBeCloseTo(120)
    expect(precoCompra(null, 400)).toBeNull()
    expect(precoCompra(0.3, 0)).toBeNull()
  })
})
