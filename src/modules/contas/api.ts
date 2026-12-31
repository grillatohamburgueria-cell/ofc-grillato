// Acesso ao banco da tela "Boletos e contas". No modo demonstração tudo acontece só na memória do navegador.
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, money, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { demoDados, type ContaBancaria, type Fornecedor } from './demo'
import type { ContaNova } from './rascunho'
import { mesesParaGerar, type Conta, type Movimento, type Sugestao } from './regras'

export type { ContaBancaria, Fornecedor }
export type Dados = { contas: Conta[]; extrato: Movimento[]; bancos: ContaBancaria[]; fornecedores: Fornecedor[] }

let memoria: Dados | null = null
const demoMem = () => (memoria ??= demoDados())

function falhou(error: { message: string; code?: string } | null) {
  if (!error) return
  if (error.code === '23505') throw new Error('Já existe uma conta com essa linha digitável.')
  throw new Error(error.message)
}

const COLS = 'id, descricao, fornecedor_id, categoria, valor, data_vencimento, data_pagamento, conta_bancaria_id, forma_pagamento, status, observacoes, linha_digitavel, origem, extrato_id, pago_automaticamente, fornecedores(nome)'

export async function carregar(): Promise<Dados> {
  if (isDemo()) {
    const m = demoMem()
    return { contas: m.contas.map((c) => ({ ...c })), extrato: [...m.extrato], bancos: m.bancos, fornecedores: m.fornecedores }
  }
  const [rc, rb, rf] = await Promise.all([
    supabase.from('contas_a_pagar').select(COLS).neq('status', 'cancelado').order('data_vencimento').limit(3000),
    supabase.from('contas_bancarias').select('id, nome, pessoal').eq('ativo', true).order('nome'),
    supabase.from('fornecedores').select('id, nome, cnpj').order('nome').limit(2000),
  ])
  falhou(rc.error); falhou(rb.error); falhou(rf.error)
  const contas: Conta[] = (rc.data ?? []).map(({ fornecedores, ...c }) => ({
    ...c, valor: Number(c.valor), fornecedor: (fornecedores as { nome: string } | null)?.nome ?? null,
  }))
  const bancos = (rb.data ?? []) as ContaBancaria[]
  const nomeBanco = new Map(bancos.map((b) => [b.id, b.nome]))

  // Extrato: da menor janela necessária (vencimento mais antigo em aberto − 7 dias) até hoje.
  const h = today()
  const abertas = contas.filter((c) => c.status === 'aberto' || c.status === 'atrasado').map((c) => c.data_vencimento).sort()
  const desde = [addDays(h, -75), abertas[0] ? addDays(abertas[0], -7) : h].sort()[0]
  const sel = 'id, data, descricao, valor, categoria_pluggy, grupo, conta_bancaria_id'
  const re = await supabase.from('extrato_bancario').select(sel).lt('valor', 0).gte('data', desde).order('data', { ascending: false }).limit(5000)
  falhou(re.error)
  const extrato = re.data ?? []
  const tem = new Set(extrato.map((e) => e.id))
  const faltam = [...new Set(contas.map((c) => c.extrato_id).filter((x): x is string => !!x && !tem.has(x)))]
  if (faltam.length) {
    const r2 = await supabase.from('extrato_bancario').select(sel).in('id', faltam.slice(0, 300))
    falhou(r2.error)
    extrato.push(...(r2.data ?? []))
  }
  return {
    contas,
    extrato: extrato.map((e) => ({ ...e, valor: Number(e.valor), conta: e.conta_bancaria_id ? nomeBanco.get(e.conta_bancaria_id) ?? null : null })),
    bancos,
    fornecedores: (rf.data ?? []) as Fornecedor[],
  }
}

async function atualizar(id: string, campos: Partial<Conta>) {
  if (isDemo()) {
    const c = demoMem().contas.find((x) => x.id === id)
    if (c) Object.assign(c, campos)
    return
  }
  const { fornecedor: _f, ...resto } = campos
  const { error } = await supabase.from('contas_a_pagar').update({ ...resto, updated_at: new Date().toISOString() }).eq('id', id)
  falhou(error)
}

export const marcarPago = (id: string, data: string, contaBancariaId: string | null, obs?: string | null) =>
  atualizar(id, { status: 'pago', data_pagamento: data, conta_bancaria_id: contaBancariaId, pago_automaticamente: false, ...(obs !== undefined ? { observacoes: obs } : {}) })

export function confirmarSugestao(c: Conta, s: Sugestao) {
  const nota = Math.abs(s.valorReal - c.valor) >= 0.01
    ? `Valor previsto ${money(c.valor)} ajustado para o valor pago ${money(s.valorReal)} (extrato de ${dateBR(s.mov.data)}).`
    : null
  return atualizar(c.id, {
    status: 'pago', data_pagamento: s.mov.data, extrato_id: s.mov.id, valor: s.valorReal,
    conta_bancaria_id: s.mov.conta_bancaria_id, pago_automaticamente: false,
    observacoes: nota ? [c.observacoes, nota].filter(Boolean).join(' ') : c.observacoes,
  })
}

export const desfazerPagamento = (c: Conta) => atualizar(c.id, {
  status: c.data_vencimento < today() ? 'atrasado' : 'aberto', data_pagamento: null, extrato_id: null, pago_automaticamente: false,
})

export const editar = (c: Conta, valor: number, vencimento: string) => atualizar(c.id, {
  valor, data_vencimento: vencimento,
  ...(c.status === 'aberto' || c.status === 'atrasado' ? { status: vencimento < today() ? 'atrasado' : 'aberto' } : {}),
})

export const cancelar = (id: string) => atualizar(id, { status: 'cancelado' })

/** Pausa a conta: ainda não entrou em prática (ex.: custo fixo do plano). Sai dos totais e do caixa, mas continua guardada. */
export const inativar = (id: string) => atualizar(id, { status: 'inativo' })

/** Reativa uma conta pausada: volta para aberto ou atrasado conforme o vencimento. */
export const reativar = (c: Conta) => atualizar(c.id, { status: c.data_vencimento < today() ? 'atrasado' : 'aberto' })

/** Gera as contas fixas do mês atual e do próximo. Devolve quantas foram criadas. */
export async function gerarFixas(): Promise<number> {
  if (isDemo()) return 0
  let total = 0
  for (const mes of mesesParaGerar(today())) {
    const { data, error } = await supabase.rpc('fn_gerar_contas_fixas', { p_mes: mes })
    falhou(error)
    total += Number(data ?? 0)
  }
  return total
}

/** Marca atrasadas e baixa as que casam com o extrato. */
export async function reconferir(): Promise<{ atrasadas: number; baixadas: number }> {
  if (isDemo()) return { atrasadas: 0, baixadas: 0 }
  const a = await supabase.rpc('fn_marcar_atrasadas')
  falhou(a.error)
  const b = await supabase.rpc('fn_baixar_contas_pelo_extrato')
  falhou(b.error)
  return { atrasadas: Number(a.data ?? 0), baixadas: Number(b.data ?? 0) }
}

/** Conta já cadastrada com a mesma linha digitável (para não duplicar). */
export async function buscarPorLinha(linha: string): Promise<Conta | null> {
  if (isDemo()) return demoMem().contas.find((c) => c.linha_digitavel === linha) ?? null
  const { data, error } = await supabase.from('contas_a_pagar').select(COLS).eq('linha_digitavel', linha).limit(1)
  falhou(error)
  const r = data?.[0]
  if (!r) return null
  const { fornecedores, ...c } = r
  return { ...c, valor: Number(c.valor), fornecedor: (fornecedores as { nome: string } | null)?.nome ?? null }
}

export async function carregarFornecedores(): Promise<Fornecedor[]> {
  if (isDemo()) return demoMem().fornecedores
  const { data, error } = await supabase.from('fornecedores').select('id, nome, cnpj').order('nome').limit(2000)
  falhou(error)
  return (data ?? []) as Fornecedor[]
}

export async function salvarNovas(lista: ContaNova[]): Promise<number> {
  const h = today()
  const linhas = lista.map((n) => ({ ...n, data_emissao: h, status: n.data_vencimento < h ? 'atrasado' : 'aberto', competencia: `${n.data_vencimento.slice(0, 7)}-01` }))
  if (isDemo()) {
    const m = demoMem()
    for (const [i, n] of linhas.entries()) {
      if (n.linha_digitavel && m.contas.some((c) => c.linha_digitavel === n.linha_digitavel)) throw new Error('Já existe uma conta com essa linha digitável.')
      m.contas.push({
        ...n, id: `demo-novo-${Date.now()}-${i}`, fornecedor: m.fornecedores.find((f) => f.id === n.fornecedor_id)?.nome ?? null,
        data_pagamento: null, conta_bancaria_id: null, extrato_id: null, pago_automaticamente: false,
      })
    }
    return linhas.length
  }
  const { error } = await supabase.from('contas_a_pagar').insert(linhas)
  falhou(error)
  return linhas.length
}

export type LidoPelaIA = { linha_digitavel: string | null; valor: number | null; vencimento: string | null; beneficiario: string | null; cnpj_beneficiario: string | null }

export class FuncaoIndisponivel extends Error {}

/** Envia a foto (ou PDF) para a função ler-boleto. Lança FuncaoIndisponivel se ela ainda não foi publicada. */
export async function lerComIA(base64: string, mime: string): Promise<LidoPelaIA> {
  if (isDemo()) throw new FuncaoIndisponivel('No modo demonstração a leitura por foto não é feita.')
  const { data, error } = await supabase.functions.invoke('ler-boleto', { body: { image_base64: base64, mime } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const status = ctx?.status
    if (error.name === 'FunctionsFetchError' || error.name === 'FunctionsRelayError' || status === 404) {
      throw new FuncaoIndisponivel('A leitura por foto ainda não está ativa no servidor.')
    }
    let msg = error.message
    try { const j = await ctx?.json(); if (j?.error) msg = j.error } catch { /* resposta sem JSON */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(String(data.error))
  return data as LidoPelaIA
}

/** Ouve mudanças em contas_a_pagar (tempo real). Devolve a função que desliga. */
export function ouvirMudancas(aoMudar: () => void): () => void {
  if (isDemo()) return () => {}
  const canal = supabase
    .channel(`contas-a-pagar-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'contas_a_pagar' }, () => aoMudar())
    .subscribe()
  return () => { void supabase.removeChannel(canal) }
}
