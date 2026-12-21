import { describe, expect, it } from 'vitest'
import { agruparFichas, cmvPct, cmvProduto, custoPorUso, expandirFicha, lerPct, lerReais, margemDoPreco, precoParaMargem, simularNovoCusto, somaOuNull } from './calculo'
import type { Insumo, LinhaFicha, Produto } from './tipos'
import { fonteEhEstimativa } from './api'
import { criarDemoCmv } from './demo'

const ins = (id: string, custo: number | null, estimativa = false): Insumo => ({
  id, nome: id, categoria: null, unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custo, estimativa, fonteCusto: null, atualizadoEm: null, atualizadoOrigem: null, ativo: true,
})
const lin = (produtoId: string, item: string, quantidade: number, componente = false): LinhaFicha => ({ id: `${produtoId}-${item}`, produtoId, insumoId: componente ? null : item, componenteId: componente ? item : null, quantidade })
const prod = (id: string, precoVenda: number): Produto => ({ id, nome: id, categoria: null, precoVenda, precoDireto: null, precoIfood: null, ativo: true })

const insumos = new Map([ins('carne', 0.04), ins('pao', 1.5), ins('maionese', 0.02), ins('alho', 0.05, true), ins('picles', null)].map((i) => [i.id, i]))

describe('CMV pela ficha técnica', () => {
  it('soma quantidade × custo e desmonta preparos da casa', () => {
    const fichas = agruparFichas([
      lin('molho', 'maionese', 28), lin('molho', 'alho', 2),
      lin('burger', 'carne', 100), lin('burger', 'pao', 1), lin('burger', 'molho', 0.5, true),
    ])
    const r = cmvProduto('burger', fichas, insumos)
    // 100×0,04 + 1×1,5 + 0,5×(28×0,02 + 2×0,05) = 4 + 1,5 + 0,33 = 5,83
    expect(r.cmv).toBeCloseTo(5.83, 4)
    expect(r.completo).toBe(true)
    expect(r.status).toBe('estimado') // o alho é estimativa
    expect(r.valorEstimado).toBeCloseTo(0.05, 4)
    expect(r.cobertura).toBe(1)
  })
  it('ingrediente sem custo deixa o CMV incompleto (piso), nunca zero', () => {
    const fichas = agruparFichas([lin('b', 'carne', 100), lin('b', 'picles', 10)])
    const r = cmvProduto('b', fichas, insumos)
    expect(r.cmv).toBe(4)
    expect(r.completo).toBe(false)
    expect(r.status).toBe('incompleto')
    expect(r.cobertura).toBe(0.5)
  })
  it('sem ficha e sem nenhum custo dão null', () => {
    expect(cmvProduto('x', new Map(), insumos).cmv).toBeNull()
    expect(cmvProduto('x', new Map(), insumos).status).toBe('sem_ficha')
    const r = cmvProduto('p', agruparFichas([lin('p', 'picles', 5)]), insumos)
    expect(r.cmv).toBeNull()
    expect(r.status).toBe('sem_custo')
  })
  it('detecta ciclo entre preparos sem travar', () => {
    const fichas = agruparFichas([lin('a', 'b', 1, true), lin('b', 'a', 1, true), lin('b', 'carne', 10)])
    const e = expandirFicha('a', fichas)
    expect(e.ciclo).toBe(true)
    expect(cmvProduto('a', fichas, insumos).status).toBe('ciclo')
  })
  it('soma o mesmo insumo vindo de dois caminhos', () => {
    const fichas = agruparFichas([lin('m', 'maionese', 10), lin('b', 'maionese', 5), lin('b', 'm', 2, true)])
    expect(expandirFicha('b', fichas).itens).toEqual([{ insumoId: 'maionese', quantidade: 25 }])
  })
  it('CMV % do preço', () => {
    expect(cmvPct(10, 40)).toBe(0.25)
    expect(cmvPct(null, 40)).toBeNull()
    expect(cmvPct(10, 0)).toBeNull()
  })
})

describe('preço para a margem', () => {
  const c = { taxas: 0.152, impostos: 0.04, desconto: 0, extra: 0 }
  it('preço = CMV ÷ (1 − taxas − impostos − margem)', () => {
    const p = precoParaMargem(10, 0.3, c)!
    expect(p).toBeCloseTo(10 / (1 - 0.152 - 0.04 - 0.3), 2)
    // e a margem nesse preço volta a ser 30%
    expect(margemDoPreco(p, 10, c)).toBeCloseTo(0.3, 3)
  })
  it('considera desconto e embalagem', () => {
    expect(precoParaMargem(10, 0.5, { taxas: 0.02, impostos: 0, desconto: 0.1, extra: 1 })).toBeCloseTo(11 / 0.38, 2)
  })
  it('falta de dado ou conta impossível dá null', () => {
    expect(precoParaMargem(null, 0.3, c)).toBeNull()
    expect(precoParaMargem(10, 0.3, { ...c, taxas: null })).toBeNull()
    expect(precoParaMargem(10, 0.9, c)).toBeNull()
    expect(margemDoPreco(null, 10, c)).toBeNull()
  })
  it('somaOuNull propaga o desconhecido', () => {
    expect(somaOuNull(0.11, 0.025)).toBeCloseTo(0.135)
    expect(somaOuNull(0.11, null)).toBeNull()
  })
  it('lê porcentagem e reais digitados', () => {
    expect(lerPct('12,5')).toBe(0.125)
    expect(lerPct('')).toBeNull()
    expect(lerReais('1.234,56')).toBe(1234.56)
    expect(lerReais('12.5')).toBe(12.5)
    expect(lerReais('abc')).toBeNull()
  })
})

describe('simulação de preço de insumo', () => {
  it('mostra o impacto em cada produto que usa o insumo', () => {
    const fichas = agruparFichas([lin('b1', 'carne', 100), lin('b1', 'pao', 1), lin('b2', 'carne', 200), lin('b3', 'pao', 1)])
    const imp = simularNovoCusto('carne', custoPorUso(50, 1000), [prod('b1', 20), prod('b2', 30), prod('b3', 10)], fichas, insumos)
    expect(imp.map((x) => x.produto.id)).toEqual(['b2', 'b1'])
    expect(imp[0].cmvAntes).toBe(8)
    expect(imp[0].cmvDepois).toBe(10)
    expect(imp[0].diferenca).toBe(2)
    expect(imp[1].pctDepois).toBeCloseTo(6.5 / 20)
  })
  it('custo por unidade de uso a partir do preço de compra', () => {
    expect(custoPorUso(42, 1000)).toBe(0.042)
    expect(custoPorUso(42, null)).toBeNull()
  })
})

describe('marcação de estimativa e dados de exemplo', () => {
  it('reconhece a fonte marcada como estimativa', () => {
    expect(fonteEhEstimativa('Pedido 01/01: fardo. ESTIMATIVA: 500 unidades')).toBe(true)
    expect(fonteEhEstimativa('nota_fiscal')).toBe(false)
    expect(fonteEhEstimativa(null)).toBe(false)
  })
  it('o cenário de exemplo tem todos os casos para a tela', () => {
    const d = criarDemoCmv()
    const fichas = agruparFichas(d.fichas)
    const ins = new Map(d.insumos.map((i) => [i.id, i]))
    const st = new Set(d.produtos.map((p) => cmvProduto(p.id, fichas, ins).status))
    expect(st).toEqual(new Set(['estimado', 'incompleto', 'confiavel', 'sem_ficha']))
  })
})
