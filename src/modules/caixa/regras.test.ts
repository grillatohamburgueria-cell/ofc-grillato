import { describe, expect, it } from 'vitest'
import {
  CONFIG_CAIXA, conferirBanco, dataRepasseIfood, diferencaCaixa, dinheiroEsperado, formaDoPagamento, previsao, somarDiasUteis,
  somarPorForma, tipoEntradaBanco,
} from './regras'

describe('forma de recebimento', () => {
  it('lê o pagamento do Anota Aí', () => {
    expect(formaDoPagamento('anotaai', { code: 'money', prepaid: false })).toBe('dinheiro')
    expect(formaDoPagamento('ifood', { code: 'card', prepaid: false, cardSelected: 'VISA - DÉBITO' })).toBe('cartao_debito')
    expect(formaDoPagamento('ifood', { code: 'card', prepaid: false, cardSelected: 'MASTERCARD - CRÉDITO ' })).toBe('cartao_credito')
    expect(formaDoPagamento('ifood', { code: 'card', prepaid: false, cardSelected: 'SODEXO - VALE REFEIÇÃO' })).toBe('cartao_voucher')
    expect(formaDoPagamento('anotaai', { code: 'card', prepaid: false, cardSelected: '' })).toBe('cartao_nao_informado')
    expect(formaDoPagamento('ifood', { code: 'pix-ifood', prepaid: true })).toBe('online_ifood')
    expect(formaDoPagamento('anotaai', { code: 'ifood-online-pix-payin', prepaid: true })).toBe('online_anotaai')
    expect(formaDoPagamento('anotaai', { code: 'none', prepaid: false })).toBe('nao_informado')
  })
  it('soma por forma', () => {
    const l = somarPorForma([
      { id: 'a', canal: 'anotaai', data: '2026-12-10', pagamentos: [{ forma: 'dinheiro', valor: 50 }, { forma: 'cartao_debito', valor: 10 }] },
      { id: 'b', canal: 'anotaai', data: '2026-12-10', pagamentos: [{ forma: 'dinheiro', valor: 30.5 }] },
    ])
    expect(l).toEqual([{ forma: 'dinheiro', pedidos: 2, valor: 80.5 }, { forma: 'cartao_debito', pedidos: 1, valor: 10 }])
  })
})

describe('gaveta', () => {
  it('esperado = troco + dinheiro + suprimentos − sangrias', () => {
    expect(dinheiroEsperado(100, 250, [{ tipo: 'sangria', valor: 80 }, { tipo: 'suprimento', valor: 20 }])).toBe(290)
  })
  it('sem troco inicial não dá para saber', () => {
    expect(dinheiroEsperado(null, 250, [])).toBeNull()
    expect(diferencaCaixa(300, null).situacao).toBe('sem_troco')
  })
  it('diferença com tolerância', () => {
    expect(diferencaCaixa(290.5, 290)).toEqual({ diferenca: 0.5, situacao: 'ok' })
    expect(diferencaCaixa(280, 290)).toEqual({ diferenca: -10, situacao: 'falta' })
    expect(diferencaCaixa(300, 290)).toEqual({ diferenca: 10, situacao: 'sobra' })
    expect(diferencaCaixa(null, 290).situacao).toBe('sem_contagem')
  })
})

describe('quando cai no banco', () => {
  it('dias úteis pulam o fim de semana', () => {
    expect(somarDiasUteis('2026-12-18', 1)).toBe('2026-12-21') // sexta → segunda
    expect(somarDiasUteis('2026-12-19', 1)).toBe('2026-12-21') // sábado → segunda
    expect(somarDiasUteis('2026-12-15', 1)).toBe('2026-12-16')
  })
  it('repasse do iFood na quarta da semana seguinte', () => {
    expect(dataRepasseIfood('2026-12-14')).toBe('2026-12-23') // segunda
    expect(dataRepasseIfood('2026-12-20')).toBe('2026-12-23') // domingo
    expect(dataRepasseIfood('2026-12-21')).toBe('2026-12-30')
  })
  it('previsão por forma', () => {
    expect(previsao('dinheiro', '2026-12-19')).toEqual({ destino: 'gaveta', dataPrevista: '2026-12-19' })
    expect(previsao('cartao_credito', '2026-12-19').dataPrevista).toBe(somarDiasUteis('2026-12-19', CONFIG_CAIXA.creditoDiasUteis))
    expect(previsao('online_ifood', '2026-12-19')).toEqual({ destino: 'repasse_ifood', dataPrevista: '2026-12-23' })
    expect(previsao('nao_informado', '2026-12-19').dataPrevista).toBeNull()
  })
  it('conferência com o extrato', () => {
    expect(conferirBanco(100, '2026-12-22', null, '2026-12-21')).toBe('nao_venceu')
    expect(conferirBanco(100, '2026-12-21', null, '2026-12-21')).toBe('sem_extrato')
    expect(conferirBanco(100, '2026-12-21', 0, '2026-12-21')).toBe('nao_caiu')
    expect(conferirBanco(100, '2026-12-21', 97.5, '2026-12-21')).toBe('caiu')
    expect(conferirBanco(100, '2026-12-21', 60, '2026-12-21')).toBe('diferente')
    expect(conferirBanco(100, null, 60, '2026-12-21')).toBe('sem_previsao')
  })
  it('tipo de entrada do extrato', () => {
    expect(tipoEntradaBanco('MAESTRO | DÉBITO | RECEBIMENTO VENDAS')).toBe('maquininha')
    expect(tipoEntradaBanco('Antecipação semanal · Repasse iFood')).toBe('repasse_ifood')
    expect(tipoEntradaBanco('TRANSFERÊNCIA RECEBIDA|IFOODCOM AGENCIA')).toBe('online_anotaai')
    expect(tipoEntradaBanco('RECEBIMENTO PIX|FULANO')).toBe('pix')
    expect(tipoEntradaBanco('TARIFA')).toBe('outra')
  })
})
