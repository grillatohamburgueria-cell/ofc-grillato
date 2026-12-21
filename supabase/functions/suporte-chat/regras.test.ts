import { describe, expect, it } from 'vitest'
import {
  agregarVendas, buscaSegura, dataValida, DEFINICOES, diaLocal, escolherProvedor, ferramentasDoPapel, hojeLocal, limitarTexto, limparMensagem,
  montarHistorico, resumirSaldos, validarChamada,
} from './regras'

const HOJE = '2026-12-21'

describe('ferramentas por papel', () => {
  it('operador só tem operação', () => {
    expect(ferramentasDoPapel('operador')).toEqual(['vendas', 'cmv_produtos', 'estoque_insumos'])
    expect(ferramentasDoPapel('admin')).toContain('resumo_caixa')
    expect(validarChamada('extrato', {}, 'operador', HOJE)).toEqual({ ok: false, erro: 'Ferramenta não disponível para este usuário.' })
    expect(validarChamada('sql_livre', {}, 'admin', HOJE).ok).toBe(false)
  })
})

describe('validarChamada', () => {
  it('aplica padrões de período', () => {
    expect(validarChamada('vendas', {}, 'admin', HOJE)).toEqual({ ok: true, args: { nome: 'vendas', periodo: { inicio: '2026-11-21', fim: HOJE }, canal: 'todos' } })
    const c = validarChamada('contas_a_pagar', {}, 'admin', HOJE)
    expect(c).toEqual({ ok: true, args: { nome: 'contas_a_pagar', periodo: { inicio: '2026-10-22', fim: '2027-01-20' }, status: 'pendentes' } })
  })
  it('recusa datas inválidas, invertidas ou longas demais', () => {
    expect(validarChamada('vendas', { inicio: '2026-02-30' }, 'admin', HOJE).ok).toBe(false)
    expect(validarChamada('vendas', { inicio: '2026-12-20', fim: '2026-12-01' }, 'admin', HOJE).ok).toBe(false)
    expect(validarChamada('vendas', { inicio: '2025-01-01', fim: HOJE }, 'admin', HOJE).ok).toBe(false)
    expect(validarChamada('vendas', { canal: 'whatsapp; drop table' }, 'admin', HOJE).ok).toBe(false)
    expect(validarChamada('vendas', [1], 'admin', HOJE).ok).toBe(false)
  })
  it('limita linhas e limpa a busca', () => {
    const r = validarChamada('extrato', { limite: 9999, busca: "Atacadão%,or(id.gt.0)" }, 'admin', HOJE)
    expect(r.ok && r.args.nome === 'extrato' && r.args.limite).toBe(60)
    expect(r.ok && r.args.nome === 'extrato' && r.args.busca).toBe('Atacadão or id.gt.0')
    expect(buscaSegura('a')).toBeNull()
    expect(buscaSegura(42)).toBeNull()
  })
})

describe('datas', () => {
  it('valida calendário e fuso de Brasília', () => {
    expect(dataValida('2024-02-29')).toBe(true)
    expect(dataValida('2026-13-01')).toBe(false)
    expect(diaLocal('2026-12-21T02:30:00+00:00')).toBe('2026-12-20')
    expect(hojeLocal(Date.parse('2026-12-21T01:00:00Z'))).toBe('2026-12-20')
  })
})

describe('resumirSaldos', () => {
  it('consolida só contas da empresa com saldo conhecido', () => {
    const r = resumirSaldos([
      { nome: 'Banco A', tipo: 'checking_account', saldo_atual: '100.5', saldo_atualizado_em: '2026-12-20T10:00:00Z', pessoal: false },
      { nome: 'Pessoal', tipo: 'checking_account', saldo_atual: 999, saldo_atualizado_em: null, pessoal: true },
      { nome: 'Cartão', tipo: 'cartao_credito', saldo_atual: 300, saldo_atualizado_em: null, pessoal: false },
      { nome: 'Caixa', tipo: null, saldo_atual: null, saldo_atualizado_em: null, pessoal: false },
    ])
    expect(r.saldo_consolidado_empresa).toBe(100.5)
    expect(r.fatura_cartao_empresa).toBe(300)
    expect(r.contas_sem_saldo).toEqual(['Caixa'])
    expect(r.contas.find((c) => c.conta === 'Cartão')?.saldo).toBe(-300)
  })
  it('sem nenhum saldo: consolidado é null, não zero', () => {
    expect(resumirSaldos([{ nome: 'X', tipo: null, saldo_atual: null, saldo_atualizado_em: null, pessoal: false }]).saldo_consolidado_empresa).toBeNull()
  })
})

describe('agregarVendas', () => {
  it('soma por canal e dia', () => {
    const p = (dia: string, canal: string, total: number) => ({ data_pedido: dia, canal, subtotal: total, taxa_entrega: 0, taxa_plataforma: 1, desconto: 0, total })
    const r = agregarVendas([p('2026-12-01', 'ifood', 50), p('2026-12-01', 'anotaai', 30), p('2026-12-02', 'ifood', 20)])
    expect(r.geral).toMatchObject({ pedidos: 3, total: 100, taxa_plataforma: 3 })
    expect(r.geral.ticket_medio).toBe(33.33)
    expect(r.por_canal.ifood.total).toBe(70)
    expect(r.por_dia.map((d) => d.dia)).toEqual(['2026-12-01', '2026-12-02'])
  })
})

describe('texto e histórico', () => {
  it('limpa mensagem e corta resultado', () => {
    expect(limparMensagem('  oi\u0000 ')).toBe('oi')
    expect(limparMensagem('')).toBeNull()
    expect(limparMensagem('x'.repeat(2001))).toBeNull()
    expect(limitarTexto('abcdef', 3)).toMatch(/^abc\n…\[cortado: 3/)
  })
  it('histórico começa pelo usuário e só tem texto', () => {
    const h = montarHistorico([
      { papel: 'assistant', conteudo: 'sobra' },
      { papel: 'user', conteudo: 'p1' },
      { papel: 'assistant', conteudo: 'r1' },
      { papel: 'system', conteudo: 'x' },
      { papel: 'user', conteudo: '  ' },
    ])
    expect(h).toEqual([{ role: 'user', content: 'p1' }, { role: 'assistant', content: 'r1' }])
  })
})

describe('escolherProvedor', () => {
  it('Gemini (gratuito) é o padrão quando há chave', () => {
    expect(escolherProvedor({ temGemini: true, temAnthropic: true })).toBe('gemini')
    expect(escolherProvedor({ temGemini: false, temAnthropic: true })).toBe('anthropic')
    expect(escolherProvedor({ temGemini: false, temAnthropic: false })).toBeNull()
  })
  it('SUPORTE_PROVEDOR manda, mas exige a chave dele', () => {
    expect(escolherProvedor({ provedor: 'anthropic', temGemini: true, temAnthropic: true })).toBe('anthropic')
    expect(escolherProvedor({ provedor: ' Gemini ', temGemini: true, temAnthropic: false })).toBe('gemini')
    expect(escolherProvedor({ provedor: 'anthropic', temGemini: true, temAnthropic: false })).toBeNull()
    expect(escolherProvedor({ provedor: 'outro', temGemini: false, temAnthropic: true })).toBe('anthropic')
  })
})

describe('DEFINICOES', () => {
  it('toda ferramenta tem descrição e esquema de objeto', () => {
    for (const nome of ferramentasDoPapel('admin')) {
      expect(DEFINICOES[nome].descricao.length).toBeGreaterThan(20)
      expect(DEFINICOES[nome].parametros.type).toBe('object')
    }
  })
})
