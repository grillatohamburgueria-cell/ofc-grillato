import { describe, expect, it } from 'vitest'
import {
  adicionarInsumo, analisarLinha, custoMedio, custoPorUso, desvio, desvioAlto, fmtQtd, novoLote, paraEnvio, precoPorCompra, qtdDaLinha, resumir, somarBipe,
  totalDaLinha, type InsumoEntrada, type LinhaEntrada,
} from './entrada'

const carne: InsumoEntrada = { id: 'carne', fator: 1000, custoUso: 0.04, saldo: 2 } // kg → g, R$ 40/kg, 2 kg
const refri: InsumoEntrada = { id: 'refri', fator: 12, custoUso: 3, saldo: -1 } // fardo → lata, saldo negativo
const linha = (p: Partial<LinhaEntrada>): LinhaEntrada => ({ insumoId: 'carne', qtd: 1, qtdTxt: null, modo: 'total', valorTxt: '', bipes: 0, ...p })

describe('Entrada rápida: bipes somam na linha', () => {
  it('cada bipe soma o fator do código e leva a linha para o topo', () => {
    let l: LinhaEntrada[] = []
    l = somarBipe(l, 'refri', 1)
    l = somarBipe(l, 'refri', 1)
    l = somarBipe(l, 'carne', 2.5)
    expect(l.map((x) => x.insumoId)).toEqual(['carne', 'refri'])
    expect(qtdDaLinha(l[1])).toBe(2)
    expect(l[1].bipes).toBe(2)
    l = somarBipe(l, 'refri', 1)
    expect(l[0].insumoId).toBe('refri')
    expect(qtdDaLinha(l[0])).toBe(3)
    expect(qtdDaLinha(l[1])).toBe(2.5)
  })

  it('código de lata avulsa (1/12 do fardo): 12 bipes = 1 fardo, sem erro de arredondamento', () => {
    let l: LinhaEntrada[] = []
    for (let k = 0; k < 12; k++) l = somarBipe(l, 'refri', 1 / 12)
    expect(qtdDaLinha(l[0])).toBeCloseTo(1, 6)
    expect(fmtQtd(qtdDaLinha(l[0])!)).toBe('1')
    expect(paraEnvio([analisarLinha(l[0], refri)])[0].quantidade).toBe(1)
  })

  it('bipe depois de editar à mão soma no valor digitado', () => {
    let l = somarBipe([], 'carne', 1)
    l = l.map((x) => ({ ...x, qtdTxt: '4,5' }))
    l = somarBipe(l, 'carne', 1)
    expect(qtdDaLinha(l[0])).toBe(5.5)
    expect(l[0].qtdTxt).toBeNull()
    // campo apagado: recomeça do zero
    l = somarBipe(l.map((x) => ({ ...x, qtdTxt: '' })), 'carne', 2)
    expect(qtdDaLinha(l[0])).toBe(2)
  })

  it('fator inválido vale 1; busca adiciona com 1 e não duplica', () => {
    expect(qtdDaLinha(somarBipe([], 'x', 0)[0])).toBe(1)
    let l = adicionarInsumo([], 'carne')
    l = adicionarInsumo(l, 'refri')
    l = adicionarInsumo(l, 'carne')
    expect(l.map((x) => x.insumoId)).toEqual(['carne', 'refri'])
    expect(qtdDaLinha(l[0])).toBe(1)
  })
})

describe('Entrada rápida: valores e conversão de unidades', () => {
  it('total pago ou preço por unidade de compra', () => {
    expect(totalDaLinha(linha({ qtd: 3, valorTxt: '150' }))).toBe(150)
    expect(totalDaLinha(linha({ qtd: 3, modo: 'unitario', valorTxt: '50' }))).toBe(150)
    expect(totalDaLinha(linha({ qtdTxt: '2,5', modo: 'unitario', valorTxt: '1.234,50' }))).toBe(3086.25)
    expect(totalDaLinha(linha({ valorTxt: '' }))).toBeNull()
    expect(totalDaLinha(linha({ valorTxt: '0' }))).toBeNull() // zero = sem valor
    expect(totalDaLinha(linha({ valorTxt: 'abc' }))).toBeNaN()
    expect(totalDaLinha(linha({ valorTxt: '-3' }))).toBeNaN()
  })

  it('custo por unidade de USO = total ÷ (quantidade × fator)', () => {
    expect(custoPorUso(150, 3, 1000)).toBeCloseTo(0.05, 10) // R$ 50/kg = R$ 0,05/g
    expect(custoPorUso(96, 2, 12)).toBe(4) // R$ 48 o fardo de 12 = R$ 4/lata
    expect(custoPorUso(20, 2, null)).toBe(10) // sem fator: 1
    expect(precoPorCompra(150, 3)).toBe(50)
  })

  it('custo médio ponderado igual ao banco', () => {
    // (2000 g × 0,04 + 3000 g × 0,05) / 5000 g = 0,046
    expect(custoMedio(carne, 3, 150)).toBe(0.046)
    // saldo negativo conta como zero → vale o preço novo
    expect(custoMedio(refri, 2, 96)).toBe(4)
    // sem valor: não mexe
    expect(custoMedio(carne, 3, null)).toBe(0.04)
    // sem custo anterior: vale o preço novo
    expect(custoMedio({ fator: 500, custoUso: null, saldo: 4 }, 2, 20)).toBe(0.02)
    // sem saldo: vale o preço novo
    expect(custoMedio({ ...carne, saldo: 0 }, 1, 45)).toBe(0.045)
  })

  it('desvio do custo atual (aviso acima de 30%)', () => {
    expect(desvio(0.05, 0.04)).toBeCloseTo(0.25, 10)
    expect(desvioAlto(desvio(0.05, 0.04))).toBe(false)
    expect(desvioAlto(desvio(4, 3))).toBe(true) // +33%
    expect(desvioAlto(desvio(0.02, 0.04))).toBe(true) // -50%
    expect(desvio(1, null)).toBeNull()
    expect(desvio(null, 1)).toBeNull()
  })
})

describe('Entrada rápida: análise, resumo e envio', () => {
  it('analisa e resume a lista', () => {
    const ins = new Map([[carne.id, carne], [refri.id, refri]])
    const linhas = [
      linha({ insumoId: 'carne', qtd: 3, valorTxt: '150' }),
      linha({ insumoId: 'refri', qtd: 2, valorTxt: '96' }),
      linha({ insumoId: 'carne', qtdTxt: '1', valorTxt: '' }),
    ]
    const a = linhas.map((l) => analisarLinha(l, ins.get(l.insumoId)))
    expect(a[0]).toMatchObject({ qtd: 3, total: 150, custoMedio: 0.046, erro: null, semValor: false })
    expect(a[0].custoUsoNovo).toBeCloseTo(0.05, 10)
    expect(a[1].custoUsoNovo).toBe(4)
    expect(desvioAlto(a[1].desvio)).toBe(true)
    expect(a[2]).toMatchObject({ semValor: true, total: null, custoMedio: 0.04 })
    expect(resumir(a)).toEqual({ itens: 3, total: 246, semValor: 1, comErro: 0, comAviso: 1 })
    expect(paraEnvio(a)).toEqual([
      { insumo_id: 'carne', quantidade: 3, valor_total: 150 },
      { insumo_id: 'refri', quantidade: 2, valor_total: 96 },
      { insumo_id: 'carne', quantidade: 1, valor_total: null },
    ])
  })

  it('marca erros e não envia linha com erro', () => {
    const a = [
      analisarLinha(linha({ qtdTxt: '0' }), carne),
      analisarLinha(linha({ qtdTxt: 'x' }), carne),
      analisarLinha(linha({ valorTxt: '12,3,4' }), carne),
      analisarLinha(linha({ qtd: 200000 }), carne),
      analisarLinha(linha({}), undefined),
    ]
    expect(a.every((x) => x.erro)).toBe(true)
    expect(resumir(a).comErro).toBe(5)
    expect(paraEnvio(a)).toEqual([])
  })

  it('gera lote no formato uuid', () => {
    expect(novoLote()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(novoLote()).not.toBe(novoLote())
  })
})
