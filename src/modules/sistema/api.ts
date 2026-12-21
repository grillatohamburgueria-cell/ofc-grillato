// Dados das telas Sistema → Alertas no celular e Cópias de segurança.
// Aparelhos: tabela push_inscricoes (RLS: cada pessoa só vê os seus). Envio e cópias: edge functions
// `alertas` e `backup-semanal`. No modo demonstração devolve dados inventados, sem chamar o servidor.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import type { Prefs } from './aparelho'
import { DEMO_APARELHOS, DEMO_COPIAS } from './demo'

// Tabelas novas ainda não estão nos tipos gerados (database.types.ts): cliente sem tipos só aqui.
const sb = supabase as unknown as SupabaseClient

export type Aparelho = {
  id: string
  endpoint: string
  aparelho: string
  prefs: Prefs
  created_at: string
  last_ok: string | null
  ultimo_erro: string | null
}

export type Copia = { nome: string; data: string | null; manual: boolean; bytes: number | null; criado_em: string | null }

async function chamar(nome: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke(nome, { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (error.name === 'FunctionsFetchError' || error.name === 'FunctionsRelayError' || (ctx?.status === 404 && !ctx.headers.get('content-type')?.includes('json'))) {
      throw new Error('Este recurso ainda não está disponível no servidor. Avise o administrador.')
    }
    let msg = error.message
    try { const j = await ctx?.json(); if (j?.error || j?.erro) msg = j.error ?? j.erro } catch { /* resposta sem JSON */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(String(data.error))
  return (data ?? {}) as Record<string, unknown>
}

const erroTabela = (m: string) =>
  /relation .* does not exist|schema cache|Could not find the table/i.test(m)
    ? 'Os alertas ainda não foram instalados no banco (falta aplicar a migração). Avise o administrador.'
    : m

// ───────────── Aparelhos ─────────────

let demoLista: Aparelho[] | null = null
const demo = () => (demoLista ??= DEMO_APARELHOS())

export async function meusAparelhos(): Promise<Aparelho[]> {
  if (isDemo()) return demo()
  const { data, error } = await sb.from('push_inscricoes')
    .select('id, endpoint, aparelho, prefs, created_at, last_ok, ultimo_erro')
    .order('created_at', { ascending: true })
  if (error) throw new Error(erroTabela(error.message))
  return (data ?? []) as Aparelho[]
}

export async function chavePublica(): Promise<string> {
  const r = await chamar('alertas', { acao: 'chave' })
  if (typeof r.publica !== 'string') throw new Error('O servidor não devolveu a chave dos alertas.')
  return r.publica
}

export async function salvarInscricao(dados: { endpoint: string; p256dh: string; auth: string }, aparelho: string): Promise<string> {
  const { data, error } = await sb.rpc('fn_push_inscrever', { p_endpoint: dados.endpoint, p_p256dh: dados.p256dh, p_auth: dados.auth, p_aparelho: aparelho })
  if (error) throw new Error(erroTabela(error.message))
  return String(data)
}

export async function salvarPrefs(id: string, prefs: Prefs): Promise<void> {
  if (isDemo()) { demo().forEach((a) => { if (a.id === id) a.prefs = prefs }); return }
  const { error } = await sb.from('push_inscricoes').update({ prefs }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function renomear(id: string, nome: string): Promise<void> {
  const n = nome.trim().slice(0, 60)
  if (!n) throw new Error('Dê um nome ao aparelho.')
  if (isDemo()) { demo().forEach((a) => { if (a.id === id) a.aparelho = n }); return }
  const { error } = await sb.from('push_inscricoes').update({ aparelho: n }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function remover(id: string): Promise<void> {
  if (isDemo()) { demoLista = demo().filter((a) => a.id !== id); return }
  const { error } = await sb.from('push_inscricoes').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export async function removerPorEndpoint(endpoint: string): Promise<void> {
  if (isDemo()) return
  const { error } = await sb.from('push_inscricoes').delete().eq('endpoint', endpoint)
  if (error) throw new Error(error.message)
}

export async function enviarTeste(inscricaoId?: string): Promise<{ enviados: number; total: number; erros: string[] }> {
  if (isDemo()) return { enviados: 0, total: 0, erros: ['No modo demonstração nenhum alerta é enviado.'] }
  const r = await chamar('alertas', { teste: true, ...(inscricaoId ? { inscricao_id: inscricaoId } : {}) })
  return { enviados: Number(r.enviados ?? 0), total: Number(r.total ?? 0), erros: (r.erros as string[]) ?? [] }
}

// ───────────── Cópias de segurança ─────────────

export async function listarCopias(): Promise<Copia[]> {
  if (isDemo()) return DEMO_COPIAS()
  const r = await chamar('backup-semanal', { acao: 'listar' })
  return (r.copias as Copia[]) ?? []
}

export async function linkDownload(nome: string): Promise<string> {
  if (isDemo()) throw new Error('No modo demonstração não há arquivo para baixar.')
  const r = await chamar('backup-semanal', { acao: 'baixar', nome })
  if (typeof r.url !== 'string') throw new Error('O servidor não devolveu o link.')
  return r.url
}

export async function copiaAgora(): Promise<{ nome: string; linhas: number; bytes: number }> {
  if (isDemo()) throw new Error('No modo demonstração nenhuma cópia é feita.')
  const r = await chamar('backup-semanal', { acao: 'agora' })
  return { nome: String(r.nome), linhas: Number(r.linhas ?? 0), bytes: Number(r.bytes ?? 0) }
}
