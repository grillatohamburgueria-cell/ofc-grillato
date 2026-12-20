import { describe, expect, it } from 'vitest'
import { acharFornecedor, montarContas, RASCUNHO_VAZIO } from './rascunho'

// Fornecedores inventados.
const FORN = [
  { id: 'f1', nome: 'Açougue Exemplo', cnpj: '11.111.111/0001-11' },
  { id: 'f2', nome: 'Embalagens Modelo', cnpj: null },
]

describe('fornecedor', () => {
  it('acha por nome sem acento ou por CNPJ', () => {
    expect(acharFornecedor(FORN, 'acougue exemplo')?.id).toBe('f1')
    expect(acharFornecedor(FORN, 'outro nome', '11111111000111')?.id).toBe('f1')
    expect(acharFornecedor(FORN, 'Desconhecido')).toBeNull()
    expect(acharFornecedor(FORN, '')).toBeNull()
  })
})

describe('montar contas do rascunho', () => {
  it('exige valor, vencimento e descrição — sem inventar zero', () => {
    const r = montarContas(RASCUNHO_VAZIO, FORN)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.problemas).toHaveLength(3)
  })
  it('fornecedor cadastrado vira fornecedor_id; parcelas viram N contas', () => {
    const r = montarContas({ ...RASCUNHO_VAZIO, fornecedorTexto: 'Embalagens Modelo', descricao: 'Caixas', valorTxt: '300,00', vencimento: '2027-01-10', parcelas: '3' }, FORN)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.contas).toHaveLength(3)
    expect(r.contas[0]).toMatchObject({ fornecedor_id: 'f2', descricao: 'Caixas (1/3)', valor: 300, forma_pagamento: 'Boleto', observacoes: null })
    expect(r.contas[2].data_vencimento).toBe('2027-03-10')
  })
  it('fornecedor em texto livre entra na descrição e na observação', () => {
    const r = montarContas({ ...RASCUNHO_VAZIO, fornecedorTexto: 'Gráfica Nova', descricao: 'Cardápios', valorTxt: '80', vencimento: '2027-01-10', forma: 'Cartão de crédito' }, FORN)
    expect(r.ok && r.contas[0]).toMatchObject({ fornecedor_id: null, descricao: 'Gráfica Nova — Cardápios', forma_pagamento: 'cartao_credito' })
  })
  it('com linha digitável é sempre uma conta só', () => {
    const r = montarContas({ ...RASCUNHO_VAZIO, descricao: 'Luz', valorTxt: '90', vencimento: '2027-01-10', parcelas: '5', linha: '8'.repeat(48), origem: 'linha_digitavel' }, FORN)
    expect(r.ok && r.contas).toHaveLength(1)
  })
})
