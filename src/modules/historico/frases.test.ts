import { describe, expect, it } from 'vitest'
import { filtrarLocal, type Filtro } from './api'
import { demoEventos } from './demo'
import * as F from './frases'
import { nomeCampo, origemTexto, primeiroNome, quem, type Evento } from './frases'

// Intl usa espaço não separável em "R$ 1,00": normaliza para comparar.
const sp = (s: string) => s.replace(/\u00a0/g, ' ')
const frase = (e: Evento) => sp(F.frase(e))
const valorTexto = (c: string, v: unknown) => sp(F.valorTexto(c, v))
const diff = (e: Evento) => F.diff(e).map((l) => ({ campo: l.campo, antes: l.antes && sp(l.antes), depois: l.depois && sp(l.depois) }))
const agrupar = (evs: Evento[]) => F.agrupar(evs).map((g) => ({ ...g, frase: sp(g.frase) }))

let n = 1
const ev = (p: Partial<Evento>): Evento => ({
  id: n++, criado_em: '2026-12-20T15:00:00.000Z', ator: null, ator_papel: null, ator_email: null, ator_nome: null,
  origem: 'app', acao: 'UPDATE', alvo: 'contas_a_pagar', alvo_id: 'x', qtd: 1, detalhe: {}, ...p,
})
const ana = { ator: 'u1', ator_email: 'ana.souza@exemplo.com' }

describe('quem fez', () => {
  it('usa o primeiro nome do usuário ou do e-mail', () => {
    expect(primeiroNome('Beto Fictício', null)).toBe('Beto')
    expect(primeiroNome(null, 'ana.souza@exemplo.com')).toBe('Ana')
    expect(primeiroNome(null, null)).toBeNull()
  })
  it('descreve rotinas e integrações quando não há pessoa', () => {
    expect(quem(ev({ origem: 'rotina:contas_diario' }))).toBe('A rotina automática das contas')
    expect(quem(ev({ origem: 'rotina:outra' }))).toBe('A rotina automática')
    expect(quem(ev({ origem: 'sincronizacao_banco' }))).toBe('A sincronização do banco')
    expect(quem(ev({ origem: 'importacao_anotaai' }))).toBe('A importação do Anota Aí')
    expect(quem(ev({ origem: 'servidor', detalhe: { rota: '/rpc/fn_registrar_boleto_dda' } }))).toBe('A leitura de boletos do e-mail')
    expect(quem(ev({ origem: 'sql_direto' }))).toBe('Uma alteração direta no banco')
    expect(quem(ev({ ator: 'u9' }))).toBe('Um usuário do sistema')
  })
  it('rótulo curto da origem', () => {
    expect(origemTexto('app')).toBe('pelo app')
    expect(origemTexto('rotina:contas_diario')).toBe('rotina automática')
  })
})

describe('frases', () => {
  it('boleto marcado como pago', () => {
    const e = ev({ ...ana, detalhe: { ref: { descricao: 'Laticínios Serra', valor: 364.68, forma_pagamento: 'Boleto' }, mudou: { status: { de: 'aberto', para: 'pago' } } } })
    expect(frase(e)).toBe('Ana marcou o boleto “Laticínios Serra” (R$ 364,68) como pago')
  })
  it('conta (feminino) paga, cancelada e pagamento desfeito', () => {
    const ref = { descricao: 'Aluguel', valor: 2200 }
    expect(frase(ev({ ...ana, detalhe: { ref, mudou: { status: { de: 'aberto', para: 'pago' } } } }))).toBe('Ana marcou a conta a pagar “Aluguel” (R$ 2.200,00) como paga')
    expect(frase(ev({ ...ana, detalhe: { ref, mudou: { status: { de: 'aberto', para: 'cancelado' } } } }))).toBe('Ana cancelou a conta a pagar “Aluguel” (R$ 2.200,00)')
    expect(frase(ev({ ...ana, detalhe: { ref, mudou: { status: { de: 'pago', para: 'aberto' } } } }))).toBe('Ana desfez o pagamento da conta a pagar “Aluguel” (R$ 2.200,00)')
  })
  it('alteração comum lista os campos com nomes amigáveis', () => {
    const e = ev({ ...ana, detalhe: { ref: { descricao: 'Internet', valor: 130 }, mudou: { valor: { de: 120, para: 130 }, data_vencimento: { de: '2026-12-10', para: '2026-12-12' } } } })
    expect(frase(e)).toBe('Ana alterou valor e vencimento da conta a pagar “Internet” (R$ 130,00)')
  })
  it('inclusão e exclusão', () => {
    expect(frase(ev({ origem: 'rotina:contas_diario', acao: 'INSERT', detalhe: { linha: { descricao: 'Energia', valor: 500 } } })))
      .toBe('A rotina automática das contas criou a conta a pagar “Energia” (R$ 500,00)')
    expect(frase(ev({ ...ana, acao: 'DELETE', alvo: 'regras_extrato', detalhe: { linha: { padrao: 'MERCADO' } } })))
      .toBe('Ana excluiu a regra de classificação do extrato “MERCADO”')
  })
  it('desativar colaborador e estoque usam nomes ligados', () => {
    expect(frase(ev({ ...ana, alvo: 'colaboradores', detalhe: { ref: { nome: 'Carla' }, mudou: { ativo: { de: true, para: false } } } })))
      .toBe('Ana desativou o colaborador “Carla”')
    expect(frase(ev({ ...ana, acao: 'INSERT', alvo: 'movimentacoes_estoque', detalhe: { ref: { insumo: 'Pão', quantidade: 2 } } })))
      .toBe('Ana criou o movimento de estoque “Pão” (qtd 2)')
  })
  it('lotes viram uma frase só', () => {
    expect(frase(ev({ origem: 'sincronizacao_banco', acao: 'INSERT', alvo: 'extrato_bancario', alvo_id: null, qtd: 37, detalhe: { lote: true } })))
      .toBe('A sincronização do banco trouxe 37 lançamentos do extrato')
    expect(frase(ev({ ...ana, alvo: 'extrato_bancario', alvo_id: null, qtd: 40, detalhe: { lote: true, campos: ['categoria'] } })))
      .toBe('Ana reclassificou 40 lançamentos do extrato')
    expect(frase(ev({ ...ana, alvo: 'escala', alvo_id: null, qtd: 31, detalhe: { lote: true, campos: ['turno'] } })))
      .toBe('Ana alterou turno de 31 turnos da escala')
    expect(frase(ev({ ...ana, acao: 'EXCLUSAO', alvo: 'pedidos', alvo_id: null, qtd: null, detalhe: { qtd: 5, linhas: [{}, {}, {}, {}, {}] } })))
      .toBe('Ana excluiu 5 pedidos')
  })
  it('eventos de acesso', () => {
    expect(frase(ev({ ...ana, acao: 'LOGIN', alvo: 'auth.users', detalhe: null }))).toBe('Ana entrou no sistema')
    expect(frase(ev({ ...ana, acao: 'CONFIG_UPDATE', alvo: 'configuracoes', alvo_id: 'pluggy' }))).toBe('Ana alterou a configuração “pluggy”')
  })
})

describe('antes → depois', () => {
  it('alteração mostra só o que mudou, formatado', () => {
    const e = ev({ detalhe: { mudou: { valor: { de: 120, para: 130.5 }, data_pagamento: { de: null, para: '2026-12-20' }, status: { de: 'aberto', para: 'pago' }, chave_pix: { de: '(oculto)', para: '(oculto)' } } } })
    expect(diff(e)).toEqual([
      { campo: 'valor', antes: 'R$ 120,00', depois: 'R$ 130,50' },
      { campo: 'data de pagamento', antes: '(vazio)', depois: '20/12/2026' },
      { campo: 'situação', antes: 'em aberto', depois: 'pago' },
      { campo: 'chave Pix', antes: '(oculto por privacidade)', depois: '(oculto por privacidade)' },
    ])
  })
  it('inclusão só tem "depois" e esconde ids e carimbos', () => {
    const e = ev({ acao: 'INSERT', detalhe: { linha: { id: 'a1b2c3d4-0000-0000-0000-000000000000', descricao: 'Gás', created_at: '2026-12-20T10:00:00Z', ativo: true, fornecedor_id: 'a1b2c3d4-0000-0000-0000-000000000001' } } })
    expect(diff(e)).toEqual([
      { campo: 'descrição', antes: null, depois: 'Gás' },
      { campo: 'ativo', antes: null, depois: 'sim' },
    ])
  })
  it('exclusão só tem "antes"', () => {
    expect(diff(ev({ acao: 'DELETE', detalhe: { linha: { valor: 10 } } }))).toEqual([{ campo: 'valor', antes: 'R$ 10,00', depois: null }])
  })
  it('valores e nomes de campo', () => {
    expect(valorTexto('preco_ifood', '39.9')).toBe('R$ 39,90')
    expect(valorTexto('quantidade', 2.5)).toBe('2,5')
    expect(valorTexto('confirmado', false)).toBe('não')
    expect(nomeCampo('origem_classificacao')).toBe('como foi classificado')
    expect(nomeCampo('campo_novo_id')).toBe('campo novo')
  })
})

describe('agrupar', () => {
  it('junta registros do mesmo comando e separa os demais', () => {
    const base = { origem: 'rotina:contas_diario', acao: 'INSERT' }
    const evs = [
      ev({ ...base, alvo_id: 'a', detalhe: { tx: '7', linha: { descricao: 'A' } } }),
      ev({ ...base, alvo_id: 'b', detalhe: { tx: '7', linha: { descricao: 'B' } } }),
      ev({ ...base, alvo_id: 'c', detalhe: { tx: '7', linha: { descricao: 'C' } } }),
      ev({ ...ana, alvo_id: 'd', detalhe: { tx: '8', ref: { descricao: 'D' }, mudou: { valor: { de: 1, para: 2 } } } }),
    ]
    const g = agrupar(evs)
    expect(g).toHaveLength(2)
    expect(g[0].frase).toBe('A rotina automática das contas criou 3 contas a pagar')
    expect(g[1].frase).toBe('Ana alterou valor da conta a pagar “D”')
  })
})

describe('filtros (modo demonstração)', () => {
  const f: Filtro = { desde: null, ate: null, ator: null, tabelas: null, acoes: null, acessos: false, item: null, antesDe: null }
  it('por padrão esconde logins; com acessos mostra', () => {
    const evs = demoEventos()
    expect(filtrarLocal(evs, f).some((e) => e.acao === 'LOGIN')).toBe(false)
    expect(filtrarLocal(evs, { ...f, acessos: true }).some((e) => e.acao === 'LOGIN')).toBe(true)
  })
  it('filtra por item, pessoa e "sistema"', () => {
    const evs = demoEventos()
    expect(filtrarLocal(evs, { ...f, item: { tabela: 'contas_a_pagar', id: 'demo-cp1' } })).toHaveLength(1)
    expect(filtrarLocal(evs, { ...f, ator: 'demo-u2' }).every((e) => e.ator === 'demo-u2')).toBe(true)
    expect(filtrarLocal(evs, { ...f, ator: 'sistema' }).every((e) => e.ator === null)).toBe(true)
  })
  it('todas as frases de exemplo saem sem "undefined"', () => {
    for (const e of demoEventos()) expect(frase(e)).not.toMatch(/undefined|null|\[object/)
  })
})
