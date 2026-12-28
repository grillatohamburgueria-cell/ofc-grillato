import { describe, expect, it } from 'vitest'
import { previaProducao, rendimento, saldoEmUso } from './producao'
import type { ItemEstoque, SubReceita } from './tipos'

const item = (p: Partial<ItemEstoque> & { id: string }): ItemEstoque => ({
  nome: p.id, categoriaId: null, categoria: null, unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.02, saldo: 5, minimo: 0, ...p,
})

// Receita: 1 lote = 500 g sweet chilli + 500 g maionese + 500 g catchup → 1500 g de molho pronto.
const sub: SubReceita = {
  id: 's', nome: 'Molho vermelho', insumoProduzidoId: 'molho', rendimentoUso: 1500, ativo: true, observacao: null,
  insumos: [
    { insumoId: 'chilli', quantidadeUso: 500 },
    { insumoId: 'maionese', quantidadeUso: 500 },
    { insumoId: 'catchup', quantidadeUso: 500 },
  ],
}
const catalogo = (over: Record<string, Partial<ItemEstoque>> = {}) => new Map<string, ItemEstoque>([
  ['chilli', item({ id: 'chilli', custoUso: 0.03, ...over.chilli })],
  ['maionese', item({ id: 'maionese', custoUso: 0.018, ...over.maionese })],
  ['catchup', item({ id: 'catchup', custoUso: 0.012, ...over.catchup })],
  ['molho', item({ id: 'molho', custoUso: 0.02, saldo: 1, ...over.molho })],
])

describe('saldo em unidade de uso', () => {
  it('multiplica saldo pelo fator', () => {
    expect(saldoEmUso({ saldo: 2, fator: 1000 })).toBe(2000)
  })
  it('sem fator usa 1; sem saldo é nulo', () => {
    expect(saldoEmUso({ saldo: 3, fator: null })).toBe(3)
    expect(saldoEmUso({ saldo: null, fator: 1000 })).toBeNull()
  })
})

describe('prévia da produção', () => {
  it('soma consumo, custo e custo por unidade produzida', () => {
    const p = previaProducao(sub, 2, catalogo())
    // 2 lotes: 1000 g de cada
    expect(p.consumo.map((l) => l.qtdUso)).toEqual([1000, 1000, 1000])
    // custo: 1000*0.03 + 1000*0.018 + 1000*0.012 = 60
    expect(p.custoTotal).toBeCloseTo(60)
    expect(p.semCusto).toBe(0)
    // rendimento 3000 g → custo por g = 60/3000 = 0.02
    expect(p.rendimentoUso).toBe(3000)
    expect(p.custoUnitUso).toBeCloseTo(0.02)
    expect(p.insuficientes).toBe(0)
  })

  it('marca insumo sem saldo suficiente para o lote', () => {
    // chilli só tem 0,2 kg = 200 g, mas o lote pede 500 g
    const p = previaProducao(sub, 1, catalogo({ chilli: { saldo: 0.2 } }))
    const chilli = p.consumo.find((l) => l.insumoId === 'chilli')!
    expect(chilli.suficiente).toBe(false)
    expect(p.insuficientes).toBe(1)
  })

  it('insumo sem custo deixa o custo do lote desconhecido', () => {
    const p = previaProducao(sub, 1, catalogo({ catchup: { custoUso: null } }))
    expect(p.semCusto).toBe(1)
    expect(p.custoUnitUso).toBeNull()
    // custoTotal soma só os que têm custo
    expect(p.custoTotal).toBeCloseTo(500 * 0.03 + 500 * 0.018)
  })
})

describe('rendimento e perda', () => {
  it('sem rendimento real usa o esperado (perda zero)', () => {
    const r = rendimento(1500, null)
    expect(r.realUso).toBe(1500)
    expect(r.perdaUso).toBe(0)
    expect(r.perdaPct).toBe(0)
  })
  it('rendimento real menor vira perda positiva', () => {
    const r = rendimento(1500, 1350)
    expect(r.perdaUso).toBeCloseTo(150)
    expect(r.perdaPct).toBeCloseTo(0.1)
  })
  it('rendimento real maior que o esperado vira perda negativa', () => {
    const r = rendimento(1500, 1600)
    expect(r.perdaUso).toBeCloseTo(-100)
  })
})
