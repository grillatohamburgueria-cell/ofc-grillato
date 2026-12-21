import { describe, expect, it } from 'vitest'
import { agruparFichas } from '../cmv/calculo'
import type { LinhaFicha } from '../cmv/tipos'
import { arredondarParaCima, calcularValidade, copiasValidas, dataHoraCurta, deInputDataHora, escalarLinhas, mediaMesmoDiaSemana, paraHoras, paraInputDataHora, sugerirProducao, textoValidade } from './regras'

describe('validade da etiqueta', () => {
  it('soma as horas à data de preparo, virando o dia e o mês', () => {
    const ini = new Date(2026, 11, 30, 22, 15)
    expect(dataHoraCurta(calcularValidade(ini, 48))).toBe('01/01/27 22:15')
    expect(dataHoraCurta(calcularValidade(ini, 3))).toBe('31/12/26 01:15')
  })
  it('converte dias em horas e mostra de forma natural', () => {
    expect(paraHoras(3, 'dias')).toBe(72)
    expect(paraHoras(12, 'horas')).toBe(12)
    expect(textoValidade(72)).toBe('3 dias')
    expect(textoValidade(24)).toBe('1 dia')
    expect(textoValidade(36)).toBe('36 horas')
  })
  it('ida e volta do campo de data e hora', () => {
    const d = new Date(2026, 0, 5, 7, 9)
    expect(paraInputDataHora(d)).toBe('2026-01-05T07:09')
    expect(deInputDataHora('2026-01-05T07:09')?.getTime()).toBe(d.getTime())
    expect(deInputDataHora('')).toBeNull()
  })
  it('limita as cópias', () => {
    expect(copiasValidas(0)).toBe(1)
    expect(copiasValidas(500)).toBe(100)
    expect(copiasValidas(Number.NaN)).toBe(1)
  })
})

describe('sugestão de produção', () => {
  // 2026-12-22 é terça-feira
  const vendas = [
    { data: '2026-12-15', produtoId: 'smash', quantidade: 10 }, // terça
    { data: '2026-12-15', produtoId: 'casa', quantidade: 4 },
    { data: '2026-12-08', produtoId: 'smash', quantidade: 6 }, // terça
    { data: '2026-12-09', produtoId: 'smash', quantidade: 50 }, // quarta: não entra
    { data: '2026-12-22', produtoId: 'smash', quantidade: 99 }, // hoje: não entra
    { data: '2026-10-06', produtoId: 'smash', quantidade: 99 }, // fora da janela
  ]
  it('média do mesmo dia da semana só com dias que tiveram venda', () => {
    const m = mediaMesmoDiaSemana(vendas, 2, '2026-12-22', 8)
    expect(m.dias).toEqual(['2026-12-08', '2026-12-15'])
    expect(m.medias.get('smash')).toBe(8)
    expect(m.medias.get('casa')).toBe(2)
  })
  it('sem histórico não inventa média', () => {
    const m = mediaMesmoDiaSemana(vendas, 0, '2026-12-22', 8)
    expect(m.dias).toEqual([])
    expect(m.medias.size).toBe(0)
  })
  it('multiplica pela ficha, separa porções e preparos, com folga', () => {
    const l = (p: string, i: string, q: number, comp = false): LinhaFicha => ({ id: p + i, produtoId: p, insumoId: comp ? null : i, componenteId: comp ? i : null, quantidade: q })
    const fichas = agruparFichas([
      l('smash', 'blend', 90), l('smash', 'pao', 1), l('smash', 'molho', 0.5, true),
      l('casa', 'blend', 160), l('casa', 'pao', 1), l('casa', 'molho', 1, true),
      l('molho', 'maionese', 28),
    ])
    const s = sugerirProducao(new Map([['smash', 8], ['casa', 2], ['refri', 5]]), fichas, 0.1)
    const blend = s.insumos.find((x) => x.insumoId === 'blend')!
    expect(blend.porcoes).toEqual([{ tamanho: 90, quantidade: 8.8 }, { tamanho: 160, quantidade: expect.closeTo(2.2) }])
    expect(blend.total).toBeCloseTo(8.8 * 90 + 2.2 * 160)
    expect(s.preparos).toEqual([{ produtoId: 'molho', porcoes: expect.closeTo(8.8 * 0.5 + 2.2) }])
    expect(s.insumos.find((x) => x.insumoId === 'maionese')).toBeUndefined() // vai pela receita do molho
    expect(s.semFicha).toEqual(['refri'])
  })
  it('arredonda para cima em passos práticos', () => {
    expect(arredondarParaCima(1143, 'g')).toBe(1150)
    expect(arredondarParaCima(10.2, 'un')).toBe(11)
    expect(arredondarParaCima(10, 'un')).toBe(10)
    expect(arredondarParaCima(42.31, 'g')).toBe(42.4)
  })
})

describe('receita em lote', () => {
  it('multiplica cada linha pelo tamanho do lote', () => {
    expect(escalarLinhas([{ quantidade: 28 }, { quantidade: 2 }], 20).map((x) => x.quantidade)).toEqual([560, 40])
    expect(escalarLinhas([{ quantidade: 28 }], -3)[0].quantidade).toBe(0)
  })
})
