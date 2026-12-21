import { describe, expect, it } from 'vitest'
import { conversaDemo, formatarResposta, lerEventosSSE, mensagemDeErro, trechos } from './logica'

describe('lerEventosSSE', () => {
  it('lê eventos completos e guarda o resto', () => {
    const r = lerEventosSSE('event: texto\ndata: {"t":"Olá"}\n\nevent: fim\ndata: {"tok')
    expect(r.eventos).toEqual([{ evento: 'texto', dados: { t: 'Olá' } }])
    expect(r.resto).toBe('event: fim\ndata: {"tok')
    const r2 = lerEventosSSE(r.resto + 'ens_saida":3}\n\n')
    expect(r2.eventos).toEqual([{ evento: 'fim', dados: { tokens_saida: 3 } }])
    expect(r2.resto).toBe('')
  })
  it('ignora JSON quebrado e aceita \\r\\n', () => {
    const r = lerEventosSSE('event: x\r\ndata: {quebrado\r\n\r\nevent: inicio\r\ndata: {"conversa_id":"a"}\r\n\r\n')
    expect(r.eventos).toEqual([{ evento: 'inicio', dados: { conversa_id: 'a' } }])
  })
})

describe('formatarResposta', () => {
  it('separa parágrafos, listas e negrito sem HTML', () => {
    const b = formatarResposta('Saldo: **R$ 150,00**\nlinha 2\n\n- item <b>a</b>\n1. primeiro\n## Título')
    expect(b).toEqual([
      { tipo: 'p', trechos: [{ texto: 'Saldo: ', negrito: false }, { texto: 'R$ 150,00', negrito: true }, { texto: ' linha 2', negrito: false }] },
      { tipo: 'li', trechos: [{ texto: 'item <b>a</b>', negrito: false }] },
      { tipo: 'oli', trechos: [{ texto: '1. primeiro', negrito: false }] },
      { tipo: 'p', trechos: [{ texto: 'Título', negrito: true }] },
    ])
  })
  it('texto vazio não gera bloco', () => {
    expect(formatarResposta('\n\n')).toEqual([])
    expect(trechos('**')).toEqual([{ texto: '**', negrito: false }])
  })
})

describe('mensagemDeErro', () => {
  it('explica cada situação', () => {
    expect(mensagemDeErro(503)).toMatch(/não foi configurado/)
    expect(mensagemDeErro(503, 'Chat ainda não configurado.')).toBe('Chat ainda não configurado.')
    expect(mensagemDeErro(401)).toMatch(/sessão/)
    expect(mensagemDeErro(404)).toMatch(/não está disponível/)
    expect(mensagemDeErro(500, 'detalhe interno')).toMatch(/Tente de novo/)
  })
})

it('conversa de exemplo é marcada como exemplo', () => {
  const c = conversaDemo()
  expect(c.length).toBeGreaterThan(1)
  expect(c.every((m) => m.exemplo)).toBe(true)
})
