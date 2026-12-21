import { describe, expect, it } from 'vitest'
import {
  avisoParada, chamadasDe, contentsGemini, declaracoesGemini, juntarPartes, lerPedaco, lerSSEGemini,
  mensagemErroGemini, MSG_CHAVE, MSG_LIMITE_DIA, MSG_LIMITE_MINUTO, paraEsquemaGemini, respostaFuncao,
  tentarOutroModelo, textoVisivel, type ParteGemini,
} from './gemini_formato'
import { AVISO_CORTADA, AVISO_RECUSA, DEFINICOES, ferramentasDoPapel } from './regras'

describe('esquema das ferramentas', () => {
  it('converte para o subconjunto do Gemini (tipos maiúsculos, sem additionalProperties)', () => {
    expect(paraEsquemaGemini(DEFINICOES.vendas.parametros)).toEqual({
      type: 'OBJECT',
      properties: {
        inicio: { type: 'STRING', description: 'Data inicial AAAA-MM-DD (opcional).' },
        fim: { type: 'STRING', description: 'Data final AAAA-MM-DD (opcional).' },
        canal: { type: 'STRING', enum: ['ifood', 'anotaai', 'todos'] },
      },
    })
    expect(paraEsquemaGemini({ type: 'array', items: { type: 'integer' } })).toEqual({ type: 'ARRAY', items: { type: 'INTEGER' } })
  })
  it('nunca leva additionalProperties e omite parameters vazio', () => {
    const d = declaracoesGemini(ferramentasDoPapel('admin'), DEFINICOES)
    expect(JSON.stringify(d)).not.toContain('additionalProperties')
    expect(d.find((x) => x.name === 'resumo_caixa')).toEqual({ name: 'resumo_caixa', description: DEFINICOES.resumo_caixa.descricao })
    expect(d.find((x) => x.name === 'extrato')?.parameters?.properties?.limite).toMatchObject({ type: 'INTEGER' })
  })
  it('operador só recebe ferramentas da operação', () => {
    expect(declaracoesGemini(ferramentasDoPapel('operador'), DEFINICOES).map((x) => x.name)).toEqual(['vendas', 'cmv_produtos', 'estoque_insumos'])
  })
})

describe('histórico → contents', () => {
  it('troca assistant por model e junta papéis repetidos', () => {
    const c = contentsGemini(
      [{ role: 'user', content: 'p1' }, { role: 'assistant', content: 'r1' }, { role: 'user', content: 'p2' }],
      '[ctx]', 'p3',
    )
    expect(c).toEqual([
      { role: 'user', parts: [{ text: 'p1' }] },
      { role: 'model', parts: [{ text: 'r1' }] },
      { role: 'user', parts: [{ text: 'p2' }, { text: '[ctx]' }, { text: 'p3' }] },
    ])
  })
  it('sem histórico: só a pergunta', () => {
    expect(contentsGemini([], '[ctx]', 'oi')).toEqual([{ role: 'user', parts: [{ text: '[ctx]' }, { text: 'oi' }] }])
  })
})

describe('fluxo SSE', () => {
  it('lê eventos completos e guarda o resto', () => {
    const r = lerSSEGemini('data: {"a":1}\r\n\r\ndata: {"b":2}\n\ndata: {"c"')
    expect(r.dados).toEqual([{ a: 1 }, { b: 2 }])
    expect(r.resto).toBe('data: {"c"')
    expect(lerSSEGemini('data: nao-json\n\n').dados).toEqual([])
  })
  it('junta texto e preserva assinatura e chamadas', () => {
    const acc: ParteGemini[] = []
    juntarPartes(acc, [{ text: 'Olá' }])
    juntarPartes(acc, [{ text: ', tudo' }])
    juntarPartes(acc, [{ text: '', thoughtSignature: 'sig' }])
    juntarPartes(acc, [{ functionCall: { name: 'vendas', args: { canal: 'ifood' }, id: 'x1' }, thoughtSignature: 's2' }, { functionCall: { name: 'resumo_caixa' } }])
    expect(acc[0]).toEqual({ text: 'Olá, tudo' })
    expect(acc[1]).toEqual({ text: '', thoughtSignature: 'sig' })
    expect(chamadasDe(acc)).toEqual([{ name: 'vendas', args: { canal: 'ifood' }, id: 'x1' }, { name: 'resumo_caixa', args: {} }])
    expect(textoVisivel([{ text: 'a' }, { text: 'pensando', thought: true }, { text: 'b' }])).toBe('ab')
  })
  it('lê pedaço com texto, motivo de parada e tokens', () => {
    const p = lerPedaco({
      candidates: [{ content: { role: 'model', parts: [{ text: 'oi' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 },
    })
    expect(p).toMatchObject({ partes: [{ text: 'oi' }], finishReason: 'STOP', tokensEntrada: 100, tokensSaida: 25, erro: null })
    expect(lerPedaco({ promptFeedback: { blockReason: 'SAFETY' } }).bloqueio).toBe('SAFETY')
    expect(lerPedaco({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }).erro?.code).toBe(429)
    expect(lerPedaco(null).partes).toEqual([])
  })
  it('resposta de função é objeto, com id quando houver', () => {
    expect(respostaFuncao({ name: 'vendas', args: {}, id: 'x1' }, true, '{"t":1}')).toEqual({ functionResponse: { name: 'vendas', id: 'x1', response: { resultado: '{"t":1}' } } })
    expect(respostaFuncao({ name: 'extrato', args: {} }, false, 'erro')).toEqual({ functionResponse: { name: 'extrato', response: { erro: 'erro' } } })
  })
})

describe('paradas e erros', () => {
  it('avisos amigáveis', () => {
    expect(avisoParada('STOP', null)).toBeNull()
    expect(avisoParada(null, null)).toBeNull()
    expect(avisoParada('MAX_TOKENS', null)).toBe(AVISO_CORTADA)
    expect(avisoParada('SAFETY', null)).toBe(AVISO_RECUSA)
    expect(avisoParada(null, 'PROHIBITED_CONTENT')).toBe(AVISO_RECUSA)
    expect(avisoParada('MALFORMED_FUNCTION_CALL', null)).toMatch(/consultar os dados/)
  })
  it('erros HTTP', () => {
    expect(mensagemErroGemini(429, '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}')).toBe(MSG_LIMITE_DIA)
    expect(mensagemErroGemini(429, '{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}')).toBe(MSG_LIMITE_MINUTO)
    expect(mensagemErroGemini(429, '')).toBe(MSG_LIMITE_DIA)
    expect(mensagemErroGemini(400, '{"reason":"API_KEY_INVALID"}')).toBe(MSG_CHAVE)
    expect(mensagemErroGemini(403, '')).toBe(MSG_CHAVE)
    expect(mensagemErroGemini(400, 'Invalid JSON payload')).toMatch(/não respondeu/)
    expect(tentarOutroModelo(404) && tentarOutroModelo(429) && !tentarOutroModelo(400)).toBe(true)
  })
})
