import { describe, expect, it } from 'vitest'
import { atraso, comFalha, esperaRestante, resumo, textoEspera, POLITICA_LOGIN, VALIDADE_MS, type Politica } from './tentativas'

const P: Politica = { livres: 3, baseMs: 1000, maxMs: 10_000 }

describe('freio de tentativas', () => {
  it('não atrasa enquanto há tentativas livres', () => {
    expect(atraso(0, P)).toBe(0)
    expect(atraso(3, P)).toBe(0)
  })
  it('dobra o tempo a cada falha e respeita o máximo', () => {
    expect([4, 5, 6, 7, 8, 9].map((n) => atraso(n, P))).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000])
    expect(atraso(1000, P)).toBe(10_000)
  })
  it('política de login: 15 s na 4ª falha, no máximo 15 min', () => {
    expect(atraso(4, POLITICA_LOGIN)).toBe(15_000)
    expect(atraso(50, POLITICA_LOGIN)).toBe(15 * 60_000)
  })
  it('conta falhas e calcula a espera restante', () => {
    let r = undefined
    for (let i = 0; i < 4; i++) r = comFalha(r, 100_000)
    expect(r).toEqual({ falhas: 4, ultima: 100_000 })
    expect(esperaRestante(r, 100_000, P)).toBe(1000)
    expect(esperaRestante(r, 100_400, P)).toBe(600)
    expect(esperaRestante(r, 101_000, P)).toBe(0)
  })
  it('esquece falhas antigas (24 h)', () => {
    const r = { falhas: 9, ultima: 0 }
    expect(esperaRestante(r, VALIDADE_MS + 1, P)).toBe(0)
    expect(comFalha(r, VALIDADE_MS + 1)).toEqual({ falhas: 1, ultima: VALIDADE_MS + 1 })
  })
  it('sem registro, pode tentar', () => {
    expect(esperaRestante(undefined, 5, P)).toBe(0)
  })
  it('texto da espera', () => {
    expect(textoEspera(14_200)).toBe('15 s')
    expect(textoEspera(61_000)).toBe('2 min')
  })
  it('resumo não contém o e-mail e ignora maiúsculas/espaços', async () => {
    const a = await resumo(' Dono@Exemplo.com ')
    expect(a).toBe(await resumo('dono@exemplo.com'))
    expect(a).not.toContain('dono')
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toBe(await resumo('outro@exemplo.com'))
  })
})
