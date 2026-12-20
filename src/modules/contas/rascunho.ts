// Rascunho do "Novo boleto": o que o usuário preencheu (ou o que foi lido do boleto) → contas a salvar.
import { gerarParcelas, lerValor, normalizar } from './regras'

export type Rascunho = {
  fornecedorTexto: string
  descricao: string
  valorTxt: string
  vencimento: string
  forma: string
  parcelas: string
  linha: string | null
  origem: 'manual' | 'boleto_foto' | 'boleto_pdf' | 'linha_digitavel'
}

export const RASCUNHO_VAZIO: Rascunho = { fornecedorTexto: '', descricao: '', valorTxt: '', vencimento: '', forma: 'Boleto', parcelas: '1', linha: null, origem: 'manual' }

export type FornecedorRef = { id: string; nome: string; cnpj: string | null }

/** Acha o fornecedor pelo nome exato (sem acento/maiúscula) ou pelo CNPJ. */
export function acharFornecedor(lista: FornecedorRef[], nome: string, cnpj?: string | null): FornecedorRef | null {
  const so = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')
  if (so(cnpj).length >= 8) {
    const f = lista.find((x) => so(x.cnpj) && so(x.cnpj) === so(cnpj))
    if (f) return f
  }
  const n = normalizar(nome).trim()
  if (!n) return null
  return lista.find((x) => normalizar(x.nome).trim() === n) ?? null
}

export type ContaNova = {
  descricao: string; fornecedor_id: string | null; valor: number; data_vencimento: string; forma_pagamento: string
  linha_digitavel: string | null; origem: string; observacoes: string | null; categoria: string | null
}

/** Valida e monta as contas. Devolve a lista de problemas quando algo falta (nunca inventa valor ou data). */
export function montarContas(r: Rascunho, fornecedores: FornecedorRef[]): { ok: true; contas: ContaNova[] } | { ok: false; problemas: string[] } {
  const problemas: string[] = []
  const valor = lerValor(r.valorTxt)
  const forn = acharFornecedor(fornecedores, r.fornecedorTexto)
  const fTxt = r.fornecedorTexto.trim()
  const desc = r.descricao.trim()
  if (!desc && !fTxt) problemas.push('Informe o fornecedor ou uma descrição.')
  if (valor == null) problemas.push('Informe o valor.')
  else if (valor <= 0) problemas.push('O valor precisa ser maior que zero.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.vencimento)) problemas.push('Informe o vencimento.')
  const n = r.linha ? 1 : Number(r.parcelas)
  if (!Number.isInteger(n) || n < 1 || n > 60) problemas.push('Parcelas: de 1 a 60.')
  if (problemas.length) return { ok: false, problemas }

  const descricao = desc && fTxt && !forn ? `${fTxt} — ${desc}` : desc || fTxt
  const forma = r.forma === 'Cartão de crédito' ? 'cartao_credito' : r.forma
  const obs = fTxt && !forn ? `Fornecedor (não cadastrado): ${fTxt}` : null
  return {
    ok: true,
    contas: gerarParcelas(descricao, valor!, r.vencimento, n).map((p) => ({
      descricao: p.descricao, fornecedor_id: forn?.id ?? null, valor: p.valor, data_vencimento: p.data_vencimento,
      forma_pagamento: forma, linha_digitavel: r.linha, origem: r.origem, observacoes: obs, categoria: null,
    })),
  }
}
