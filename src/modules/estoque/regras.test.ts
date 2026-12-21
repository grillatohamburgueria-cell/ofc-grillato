import { describe, expect, it } from 'vitest'
import {
  cmvRealTeorico, coberturaDias, consumoMedioDia, divergencia, explodirProduto, montarSaldo, parados, paraUso,
  resumoContagem, situacoes, totaisSaldo, valorPerda, valorSaldo, type FotoEstoque,
} from './regras'
import type { ItemEstoque, LinhaFicha, Movimento } from './tipos'

const item = (p: Partial<ItemEstoque> = {}): ItemEstoque => ({
  id: 'a', nome: 'Carne', categoriaId: null, categoria: null, unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.04, saldo: 10, minimo: 5, ...p,
})
const mov = (p: Partial<Movimento>): Movimento => ({ insumoId: 'a', tipo: 'saida_venda', quantidade: -100, valor: 4, custoMomento: 0.04, referenciaTipo: 'venda', em: '2026-12-10T15:00:00', ...p })

describe('cobertura em dias', () => {
  it('consumo médio das 4 semanas anteriores, sem contar hoje', () => {
    const movs = [
      mov({ em: '2026-12-20T12:00:00', quantidade: -2800 }), // dentro
      mov({ em: '2026-11-23T12:00:00', quantidade: -2800 }), // primeiro dia da janela
      mov({ em: '2026-11-22T12:00:00', quantidade: -99999 }), // fora (antes)
      mov({ em: '2026-12-21T12:00:00', quantidade: -99999 }), // hoje: fora
      mov({ tipo: 'entrada', quantidade: 5, em: '2026-12-15T12:00:00' }), // entrada não é consumo
      mov({ tipo: 'saida_perda', referenciaTipo: 'perda', quantidade: -1400, em: '2026-12-15T12:00:00' }),
      mov({ tipo: 'saida_perda', referenciaTipo: 'painel', quantidade: -3, em: '2026-12-15T12:00:00' }), // unidade de compra antiga: ignora
    ]
    expect(consumoMedioDia('a', movs, '2026-12-21')).toBeCloseTo(7000 / 28)
  })
  it('converte saldo em unidade de compra para uso', () => {
    expect(coberturaDias(2, 1000, 250)).toBe(8) // 2 kg = 2000 g / 250 g por dia
  })
  it('sem consumo, sem fator ou sem saldo: desconhecido', () => {
    expect(coberturaDias(2, 1000, 0)).toBeNull()
    expect(coberturaDias(2, null, 100)).toBeNull()
    expect(coberturaDias(null, 1000, 100)).toBeNull()
  })
  it('saldo zerado ou negativo cobre 0 dias', () => {
    expect(coberturaDias(0, 1000, 100)).toBe(0)
    expect(coberturaDias(-1, 1000, 100)).toBe(0)
  })
})

describe('saldo e situação', () => {
  it('valor a custo: saldo × fator × custo por uso', () => {
    expect(valorSaldo(item())).toBeCloseTo(400)
    expect(valorSaldo(item({ custoUso: null }))).toBeNull()
    expect(valorSaldo(item({ saldo: -2 }))).toBeNull()
    expect(valorSaldo(item({ saldo: 0, custoUso: null }))).toBe(0)
  })
  it('situações', () => {
    expect(situacoes(item({ saldo: 3 }), 1, 30)).toEqual(['abaixo_minimo'])
    expect(situacoes(item({ saldo: -1 }), 1, 30)).toEqual(['negativo'])
    expect(situacoes(item({ custoUso: null }), 40, 30)).toEqual(['parado', 'sem_custo'])
    expect(situacoes(item(), null, 30)).toEqual(['parado'])
    expect(situacoes(item(), 2, 30)).toEqual([])
  })
  it('totais não somam itens sem valor como zero', () => {
    const linhas = montarSaldo([item(), item({ id: 'b', custoUso: null }), item({ id: 'c', saldo: -1 })], [mov({ em: '2026-12-20T10:00:00' })], '2026-12-21')
    const t = totaisSaldo(linhas)
    expect(t.valor).toBeCloseTo(400)
    expect(t.itensComValor).toBe(1)
    expect(t.itensSemValor).toBe(2)
    expect(t.negativos).toBe(1)
    expect(parados(linhas, 30).map((p) => p.item.id)).toEqual(['b']) // 'a' mexeu ontem; 'c' está negativo
  })
})

describe('divergência da contagem', () => {
  it('diferença em quantidade e em R$', () => {
    expect(divergencia({ teorico: 10, contado: 8.5, fator: 1000, custo: 0.04 })).toEqual({ diferenca: -1.5, valor: -60 })
    expect(divergencia({ teorico: 10, contado: null, fator: 1000, custo: 0.04 })).toBeNull()
    expect(divergencia({ teorico: 2, contado: 3, fator: 12, custo: 0 })).toEqual({ diferenca: 1, valor: null })
  })
  it('resumo separa sobra, falta e itens sem custo', () => {
    const r = resumoContagem([
      { insumoId: 'a', teorico: 10, contado: 8, fator: 1000, custo: 0.04, contadoEm: null, contadoPor: null }, // falta 80
      { insumoId: 'b', teorico: 1, contado: 2, fator: 12, custo: 1.5, contadoEm: null, contadoPor: null }, // sobra 18
      { insumoId: 'c', teorico: 4, contado: 4, fator: 1, custo: 1, contadoEm: null, contadoPor: null },
      { insumoId: 'd', teorico: 4, contado: 3, fator: 1, custo: 0, contadoEm: null, contadoPor: null },
      { insumoId: 'e', teorico: 4, contado: null, fator: 1, custo: 1, contadoEm: null, contadoPor: null },
    ])
    expect(r).toMatchObject({ total: 5, contados: 4, divergentes: 3, divergentesSemCusto: 1 })
    expect(r.falta).toBeCloseTo(80)
    expect(r.sobra).toBeCloseTo(18)
    expect(r.liquido).toBeCloseTo(-62)
  })
})

describe('CMV real x teórico', () => {
  const foto = (em: string, itens: [string, number, number, number][]): FotoEstoque => ({ em, itens: new Map(itens.map(([id, qtd, fator, custo]) => [id, { qtd, fator, custo }])) })
  const ini = foto('2026-11-01T08:00:00', [['a', 10, 1000, 0.04], ['b', 5, 12, 1], ['x', 1, 1, 1]])
  const fim = foto('2026-12-01T08:00:00', [['a', 4, 1000, 0.04], ['b', 2, 12, 1]])
  const movs: Movimento[] = [
    mov({ tipo: 'entrada', quantidade: 5, valor: 200, em: '2026-11-10T10:00:00' }), // compra 200
    mov({ valor: 500, em: '2026-11-15T10:00:00' }), // teórico 500
    mov({ tipo: 'saida_perda', referenciaTipo: 'perda', valor: 30, em: '2026-11-16T10:00:00' }),
    mov({ valor: 999, em: '2026-10-15T10:00:00' }), // antes da contagem inicial: fora
    mov({ insumoId: 'b', valor: 30, em: '2026-11-20T10:00:00' }),
  ]
  it('real = inicial + compras − final; diferença sobre o teórico', () => {
    const r = cmvRealTeorico(ini, fim, movs)
    // a: 400 + 200 − 160 = 440 real; teórico 500 → −60
    // b: 60 + 0 − 24 = 36 real; teórico 30 → +6
    expect(r.itensComparados).toBe(2) // 'x' só está na inicial
    expect(r.real).toBeCloseTo(476)
    expect(r.teorico).toBeCloseTo(530)
    expect(r.diferenca).toBeCloseTo(-54)
    expect(r.diferencaPct).toBeCloseTo(-54 / 530)
    expect(r.perdas).toBeCloseTo(30)
    expect(r.linhas[0].insumoId).toBe('a') // maior diferença primeiro
    expect(r.completo).toBe(true)
  })
  it('aponta lacunas em vez de completar com zero', () => {
    const semCusto = foto('2026-12-01T08:00:00', [['a', 4, 1000, 0], ['b', 2, 12, 1]])
    const r = cmvRealTeorico(ini, semCusto, [...movs, mov({ tipo: 'entrada', valor: null, em: '2026-11-11T10:00:00' }), mov({ insumoId: 'b', custoMomento: 0, valor: 0, em: '2026-11-21T10:00:00' })])
    expect(r.itensSemCusto).toEqual(['a'])
    expect(r.linhas.find((l) => l.insumoId === 'a')?.real).toBeNull()
    expect(r.comprasSemValor).toBe(1)
    expect(r.vendasSemCusto).toBe(1)
    expect(r.completo).toBe(false)
    expect(r.real).toBeCloseTo(36) // só o item com tudo conhecido
  })
  it('sem itens em comum não é completo', () => {
    expect(cmvRealTeorico(foto('2026-11-01T00:00:00', [['a', 1, 1, 1]]), foto('2026-12-01T00:00:00', [['b', 1, 1, 1]]), []).completo).toBe(false)
  })
})

describe('perda de produto pronto', () => {
  const fichas: LinhaFicha[] = [
    { produtoId: 'molho', insumoId: 'maionese', componenteId: null, quantidade: 27 },
    { produtoId: 'molho', insumoId: 'alho', componenteId: null, quantidade: 3 },
    { produtoId: 'burger', insumoId: 'pao', componenteId: null, quantidade: 1 },
    { produtoId: 'burger', insumoId: 'carne', componenteId: null, quantidade: 90 },
    { produtoId: 'burger', insumoId: null, componenteId: 'molho', quantidade: 0.5 },
  ]
  it('explode pela ficha, inclusive sub-receita', () => {
    const e = explodirProduto('burger', 2, fichas)
    expect(Object.fromEntries(e.insumos)).toEqual({ pao: 2, carne: 180, maionese: 27, alho: 3 })
    expect(e.ciclo).toBe(false)
    expect(e.semFicha).toBe(false)
  })
  it('detecta ciclo e produto sem ficha', () => {
    expect(explodirProduto('p1', 1, [{ produtoId: 'p1', insumoId: null, componenteId: 'p2', quantidade: 1 }, { produtoId: 'p2', insumoId: null, componenteId: 'p1', quantidade: 1 }]).ciclo).toBe(true)
    expect(explodirProduto('nada', 1, fichas).semFicha).toBe(true)
  })
  it('valor da perda deixa de fora (e conta) itens sem custo', () => {
    const v = valorPerda(explodirProduto('burger', 1, fichas).insumos, new Map<string, number | null>([['pao', 1.5], ['carne', 0.04], ['maionese', 0.02], ['alho', null]]))
    expect(v.valor).toBeCloseTo(1.5 + 3.6 + 0.27)
    expect(v.semCusto).toBe(1)
  })
  it('converte unidade de compra para uso', () => {
    expect(paraUso(1.5, 'compra', 1000)).toBe(1500)
    expect(paraUso(200, 'uso', null)).toBe(200)
    expect(paraUso(1, 'compra', null)).toBeNull()
    expect(paraUso(0, 'uso', 1)).toBeNull()
  })
})
