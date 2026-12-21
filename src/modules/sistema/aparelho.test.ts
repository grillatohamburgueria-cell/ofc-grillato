import { describe, expect, it } from 'vitest'
import { haQuanto, ligado, nomeDoAparelho, opcoesDoPapel, situacao, tamanho, versaoIOS, type InfoAparelho } from './aparelho'

const IPHONE_17 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const IPHONE_15 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.7 Mobile/15E148 Safari/604.1'
const IPAD_DESK = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0'

const info = (p: Partial<InfoAparelho>): InfoAparelho => ({ ua: ANDROID, toques: 5, instalado: false, temPush: true, permissao: 'default', ...p })

describe('situação do aparelho', () => {
  it('iPhone precisa estar na Tela de Início', () => {
    expect(situacao(info({ ua: IPHONE_17, temPush: false }))).toBe('ios_instalar')
    expect(situacao(info({ ua: IPHONE_17, instalado: true }))).toBe('pode')
  })
  it('iPhone com iOS antigo não recebe', () => {
    expect(versaoIOS(IPHONE_15)).toEqual([15, 7])
    expect(situacao(info({ ua: IPHONE_15, instalado: true }))).toBe('ios_antigo')
    expect(situacao(info({ ua: 'iPhone OS 16_3 like Mac', instalado: true }))).toBe('ios_antigo')
    expect(situacao(info({ ua: 'iPhone OS 16_4 like Mac', instalado: true }))).toBe('pode')
  })
  it('iPad em modo computador também é iOS', () => {
    expect(situacao(info({ ua: IPAD_DESK, toques: 5 }))).toBe('ios_instalar')
    expect(situacao(info({ ua: IPAD_DESK, toques: 0 }))).toBe('pode') // Mac de verdade
  })
  it('Android/computador: sem suporte, bloqueado ou pode', () => {
    expect(situacao(info({ temPush: false }))).toBe('sem_suporte')
    expect(situacao(info({ permissao: 'denied' }))).toBe('bloqueado')
    expect(situacao(info({}))).toBe('pode')
  })
})

describe('nome e textos', () => {
  it('nome amigável do aparelho', () => {
    expect(nomeDoAparelho(IPHONE_17)).toBe('iPhone')
    expect(nomeDoAparelho(IPAD_DESK, 5)).toBe('iPad')
    expect(nomeDoAparelho(ANDROID)).toBe('Android · Chrome')
    expect(nomeDoAparelho(WIN_EDGE)).toBe('Windows · Edge')
  })
  it('operador só vê alertas da cozinha', () => {
    expect(opcoesDoPapel('operador').map((o) => o.tipo)).toEqual(['temperatura', 'limpeza'])
    expect(opcoesDoPapel('admin')).toHaveLength(7)
  })
  it('preferência ligada por padrão', () => {
    expect(ligado({}, 'caixa')).toBe(true)
    expect(ligado({ caixa: false }, 'caixa')).toBe(false)
    expect(ligado(null, 'caixa')).toBe(true)
  })
  it('há quanto tempo e tamanho', () => {
    const agora = Date.parse('2026-12-21T12:00:00Z')
    expect(haQuanto(null, agora)).toBe('nunca')
    expect(haQuanto('2026-12-21T11:55:00Z', agora)).toBe('há 5 min')
    expect(haQuanto('2026-12-21T09:00:00Z', agora)).toBe('há 3 h')
    expect(haQuanto('2026-12-20T12:00:00Z', agora)).toBe('há 1 dia')
    expect(tamanho(830 * 1024)).toBe('830 KB')
    expect(tamanho(1.25 * 1024 * 1024)).toBe('1,3 MB')
    expect(tamanho(null)).toBe('—')
  })
})
