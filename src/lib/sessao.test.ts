import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import type { Session } from '@supabase/supabase-js'
import { chavesParaApagar, estadoInatividade, faltaCodigo, nivelDoToken } from './sessao'

const jwt = (payload: object) => `x.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.y`

describe('inatividade', () => {
  const L = 30 * 60_000, A = 60_000
  it('ok, aviso e expirou', () => {
    expect(estadoInatividade(0, 10 * 60_000, L, A)).toEqual({ fase: 'ok' })
    expect(estadoInatividade(0, L - A, L, A)).toEqual({ fase: 'aviso', restanteMs: A })
    expect(estadoInatividade(0, L - 1000, L, A)).toEqual({ fase: 'aviso', restanteMs: 1000 })
    expect(estadoInatividade(0, L, L, A)).toEqual({ fase: 'expirou' })
    expect(estadoInatividade(0, 3 * L, L, A)).toEqual({ fase: 'expirou' })
  })
})

describe('limpeza ao sair', () => {
  const chaves = ['sb-abc-auth-token', 'gos-simulador-v1', 'gos-equipe-padrao-v1', 'gos-tentativas', 'gos-ultima-atividade', 'gos-conciliacao-periodo', 'gos-equipe-padrao-demo', 'gos-demo', 'gos-motivo-saida', 'outra-coisa']
  it('localStorage: apaga sessão e dados, mantém preferências', () => {
    expect(chavesParaApagar(chaves, true)).toEqual(['sb-abc-auth-token', 'gos-ultima-atividade', 'gos-conciliacao-periodo', 'gos-equipe-padrao-demo'])
  })
  it('sessionStorage: apaga tudo do app menos o motivo da saída', () => {
    expect(chavesParaApagar(chaves, false)).toEqual(['sb-abc-auth-token', 'gos-simulador-v1', 'gos-equipe-padrao-v1', 'gos-tentativas', 'gos-ultima-atividade', 'gos-conciliacao-periodo', 'gos-equipe-padrao-demo', 'gos-demo'])
  })
})

describe('duas etapas', () => {
  const sessao = (aal: string, status?: string) => ({ access_token: jwt({ aal, sub: 'u' }), user: { factors: status ? [{ status }] : [] } }) as unknown as Session
  it('lê o nível do token', () => {
    expect(nivelDoToken(jwt({ aal: 'aal2' }))).toBe('aal2')
    expect(nivelDoToken('lixo')).toBeNull()
  })
  it('pede o código só para quem tem fator verificado e está em aal1', () => {
    expect(faltaCodigo(null)).toBe(false)
    expect(faltaCodigo(sessao('aal1'))).toBe(false)
    expect(faltaCodigo(sessao('aal1', 'unverified'))).toBe(false)
    expect(faltaCodigo(sessao('aal1', 'verified'))).toBe(true)
    expect(faltaCodigo(sessao('aal2', 'verified'))).toBe(false)
  })
})
