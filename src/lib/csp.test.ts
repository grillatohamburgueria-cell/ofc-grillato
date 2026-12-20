import { describe, expect, it } from 'vitest'
import { montarCsp } from './csp'

describe('política de segurança (CSP)', () => {
  const csp = montarCsp({ supabaseUrl: 'https://abc.supabase.co' })
  const dir = (nome: string) => csp.split('; ').find((d) => d.startsWith(nome + ' ')) ?? ''
  it('scripts só do próprio site, sem inline nem eval', () => {
    expect(dir('script-src')).toBe("script-src 'self'")
  })
  it('libera o Supabase (https e tempo real) e a Pluggy', () => {
    expect(dir('connect-src')).toContain('https://abc.supabase.co')
    expect(dir('connect-src')).toContain('wss://abc.supabase.co')
    expect(dir('frame-src')).toBe('frame-src https://connect.pluggy.ai')
  })
  it('bloqueia plugins e troca de base', () => {
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
  })
  it('só inclui o CAPTCHA quando ligado', () => {
    expect(csp).not.toContain('cloudflare')
    const t = montarCsp({ supabaseUrl: 'https://abc.supabase.co', captcha: 'turnstile' })
    expect(t).toContain("script-src 'self' https://challenges.cloudflare.com")
    expect(t).toContain('frame-src https://connect.pluggy.ai https://challenges.cloudflare.com')
  })
})
