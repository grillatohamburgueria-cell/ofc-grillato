import { describe, expect, it } from 'vitest'
import { normalizar, normalizarPadrao } from './classificacao'
import { aRefazer, alcance, aplicarDemo, casa, classificadasPor, demoLinhas, demoRegras, resumoResultado, semClassificacao, sugerirPadrao, vencedora, type LinhaR, type Regra } from './regras'

// Saídas conferidas no Postgres com public.fn_norm_extrato (mesmas entradas).
const DO_BANCO: [string | null, string][] = [
  ['A\t\t B', 'A B'],
  ['A\u00A0B', 'A B'],
  ['A\u00A0 \u00A0B', 'A B'],
  ['Pagamento Pix - 123.456 | João Ção', 'PAGAMENTO PIX     | JOAO CAO'],
  ['ÆØßŒÐÞŁ ñ ü', 'AEOSSOEDTHL N U'],
  ['Açaí & Cia ltda.', 'ACAI & CIA LTDA'],
  ['  x  ', 'X'],
  ['TED 12/03 - Fulano', 'TED     FULANO'],
  ['A\n-\nB', 'A B'],
  ['½ ° ª º', ''],
  ['café—bar', 'CAFE BAR'],
  ['', ''],
  [null, ''],
  ['Pix · Ação, Ltda*  - x/y | Pé & cia. 12-3', 'PIX   ACAO  LTDA    X Y | PE & CIA'],
  ['TRANSFERÊNCIA ENVIADA PELO PIX|12.345.678/0001-90 - LOJA', 'TRANSFERENCIA ENVIADA PELO PIX|           LOJA'],
]

describe('normalizar = fn_norm_extrato', () => {
  it.each(DO_BANCO)('%j', (entrada, esperado) => {
    expect(normalizar(entrada)).toBe(esperado)
  })
  it('o padrão de regra não junta espaços: texto já normalizado fica igual', () => {
    for (const [e] of DO_BANCO) expect(normalizarPadrao(normalizar(e))).toBe(normalizar(e))
    expect(normalizarPadrao('  Açaí-bar 12 ')).toBe('ACAI BAR')
    expect(normalizarPadrao('ted     fulano')).toBe('TED     FULANO')
  })
})

const l = (id: string, descricao: string, valor: number, extra: Partial<LinhaR> = {}): LinhaR => ({
  id, data: '2026-12-10', descricao, norm: normalizar(descricao), valor, grupo: null, categoria: null, origem: null, pessoal: false, par: false, ...extra,
})
const r = (id: string, padrao: string, sentido: Regra['sentido'], grupo: string, categoria: string | null = null): Regra => ({ id, padrao, sentido, grupo, categoria })

describe('sugerirPadrao', () => {
  it('tira PAGAMENTO PIX / TRANSFERENCIA / RECEBIMENTO e fica com quem é', () => {
    expect(sugerirPadrao('PAGAMENTO PIX| FULANO DE TAL')).toBe('FULANO DE TAL')
    expect(sugerirPadrao('TRANSFERENCIA ENVIADA PELO PIX|LOJA EXEMPLO LTDA')).toBe('LOJA EXEMPLO LTDA')
    expect(sugerirPadrao('TRANSFERENCIA | PIX | CICLANA SOUZA')).toBe('CICLANA SOUZA')
    expect(sugerirPadrao('Recebimento Pix 123 Beltrano')).toBe('BELTRANO')
    expect(sugerirPadrao('PAGAMENTO PIX| PIX MARKETPLACE')).toBe('MARKETPLACE')
  })
  it('quando só tem palavra genérica, devolve a descrição toda', () => {
    expect(sugerirPadrao('PIX ENVIADO 123 PIX')).toBe(normalizar('PIX ENVIADO 123 PIX'))
    expect(sugerirPadrao('TRANSFERENCIA RECEBIDA')).toBe('TRANSFERENCIA RECEBIDA')
  })
  it('a sugestão sempre casa com a própria descrição', () => {
    for (const d of ['TED 12/03 - Fulano', 'CARTAO DEBITO| LOJA X   BR', 'PAGAMENTO EFETUADO|BANCO EXEMPLO S A', 'TARIFA PACOTE']) {
      expect(normalizar(d).includes(sugerirPadrao(d))).toBe(true)
    }
  })
})

describe('casa, aplicavel e vencedora', () => {
  it('respeita o sentido', () => {
    expect(casa(r('1', 'FULANO', 'saida', 'entregas'), l('a', 'PIX|FULANO', -10))).toBe(true)
    expect(casa(r('1', 'FULANO', 'saida', 'entregas'), l('a', 'PIX|FULANO', 10))).toBe(false)
    expect(casa(r('1', 'FULANO', 'ambos', 'entregas'), l('a', 'PIX|FULANO', 10))).toBe(true)
  })
  it('padrão mais longo vence; à mão e transferência não mudam', () => {
    const regras = [r('curta', 'MERCADO', 'saida', 'insumos'), r('longa', 'MERCADO DO BAIRRO', 'saida', 'pessoal')]
    expect(vencedora(l('a', 'COMPRA|MERCADO DO BAIRRO', -5), regras)?.id).toBe('longa')
    expect(vencedora(l('b', 'COMPRA|MERCADO CENTRAL', -5), regras)?.id).toBe('curta')
    expect(vencedora(l('c', 'COMPRA|MERCADO CENTRAL', -5, { origem: 'usuario' }), regras)).toBeNull()
    expect(vencedora(l('d', 'COMPRA|MERCADO CENTRAL', -5, { par: true }), regras)).toBeNull()
  })
  it('conta pessoal: só saída e só grupos de despesa da empresa', () => {
    const ok = r('1', 'MERCADO', 'saida', 'insumos')
    const nao = r('2', 'MERCADO', 'saida', 'pessoal')
    const p = l('a', 'COMPRA|MERCADO', -5, { pessoal: true, origem: 'pessoal', grupo: 'conta_pessoal' })
    expect(vencedora(p, [ok])?.id).toBe('1')
    expect(vencedora(p, [nao])).toBeNull()
  })
  it('alcance conta lançamentos, total e os feitos à mão', () => {
    const regras = [r('1', 'FULANO', 'saida', 'entregas')]
    const a = alcance(regras, [l('a', 'PIX|FULANO', -10), l('b', 'PIX|FULANO', -15, { origem: 'regra' }), l('c', 'PIX|FULANO', -20, { origem: 'usuario' })])
    expect(a.get('1')).toEqual({ lancamentos: 2, total: -25, aMao: 1 })
  })
})

describe('desfazer ao apagar/editar', () => {
  const antiga = r('1', 'FULANO', 'saida', 'entregas', 'Motoboy')
  const linhas = [
    l('a', 'PIX|FULANO', -10, { origem: 'regra', grupo: 'entregas', categoria: 'Motoboy' }),
    l('b', 'PIX|FULANO', -10, { origem: 'usuario', grupo: 'entregas', categoria: 'Motoboy' }),
    l('c', 'PIX|FULANO', -10, { origem: 'regra', grupo: 'folha', categoria: 'Equipe' }),
    l('d', 'PIX|OUTRO', -10, { origem: 'regra', grupo: 'entregas', categoria: 'Motoboy' }),
  ]
  it('só volta o que a regra classificou', () => {
    expect(classificadasPor(antiga, linhas)).toEqual(['a'])
  })
  it('regra nova refaz linhas de regra com outro grupo/categoria', () => {
    expect(aRefazer({ padrao: 'FULANO', sentido: 'saida', grupo: 'entregas', categoria: 'Motoboy' }, linhas)).toEqual(['c'])
    expect(aRefazer({ padrao: 'FULANO', sentido: 'saida', grupo: 'entregas', categoria: 'Entregador' }, linhas)).toEqual(['a', 'c'])
  })
  it('na demonstração, apagar a regra deixa a linha sem classificação', () => {
    const depois = aplicarDemo([], linhas, antiga)
    expect(depois.find((x) => x.id === 'a')).toMatchObject({ grupo: null, origem: null })
    expect(depois.find((x) => x.id === 'b')).toMatchObject({ grupo: 'entregas', origem: 'usuario' })
  })
})

describe('sem classificação e resumo', () => {
  it('agrupa pelo padrão sugerido e ordena por quantidade', () => {
    const g = semClassificacao([
      l('1', 'PAGAMENTO PIX|LOJA A', -10), l('2', 'TRANSFERENCIA ENVIADA PELO PIX|LOJA A', -5),
      l('3', 'PAGAMENTO PIX|LOJA B', -50), l('4', 'PAGAMENTO PIX|LOJA C', -1, { grupo: 'insumos' }),
    ])
    expect(g.map((x) => [x.padrao, x.linhas.length, x.total])).toEqual([['LOJA A', 2, -15], ['LOJA B', 1, -50]])
  })
  it('texto do resultado', () => {
    expect(resumoResultado({ regras: 141 })).toBe('141 lançamentos classificados por regra.')
    expect(resumoResultado({ regras: 1 }, 2)).toContain('1 lançamento classificado por regra · 2 reavaliados')
  })
  it('demo: regras inventadas casam com as linhas inventadas', () => {
    const a = alcance(demoRegras(), demoLinhas(new Date('2026-12-26')))
    expect(a.get('d5')!.lancamentos).toBe(3)
  })
})
