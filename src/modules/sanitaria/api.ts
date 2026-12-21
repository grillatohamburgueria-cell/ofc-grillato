// Leitura e gravação da Vigilância sanitária.
// - Modo demonstração: tudo fica nesta aba (sessionStorage), com dados de exemplo.
// - Banco sem as tabelas (migração ainda não aplicada): guarda só neste aparelho (localStorage) e a tela avisa.
// - Banco com as tabelas: grava lá. As regras de acesso (RLS) decidem quem pode o quê: a cozinha (operador)
//   registra temperatura e limpeza; o resto (equipamentos, tarefas, manutenção, documentos) é do gestor.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import { demoInicial } from './demo'
import type { Frequencia, Modo, TipoDocumento, TipoEquipamento, Turno } from './regras'

// listar/salvar/excluir recebem o nome da tabela como parâmetro: o cliente tipado não confere colunas de uma
// tabela "variável". O formato de cada linha está em `Tabelas` (abaixo).
const db = supabase as unknown as SupabaseClient

export type Origem = 'demo' | 'banco' | 'local'

export type Equipamento = { id: string; nome: string; tipo: TipoEquipamento; modo: Modo; temp_min: number | null; temp_max: number | null; ordem: number; ativo: boolean }
export type Leitura = {
  id: string; equipamento_id: string; data: string; turno: Turno; valor: number
  faixa_min: number | null; faixa_max: number | null; fora_faixa: boolean; acao_corretiva: string | null
  feito_por: string; registrado_em: string
}
export type TarefaLimpeza = { id: string; nome: string; area: string; frequencia: Frequencia; instrucao: string | null; ordem: number; ativo: boolean }
export type RegistroLimpeza = { id: string; tarefa_id: string; data: string; feito_por: string; feito_em: string; observacao: string | null }
export type Manutencao = { id: string; nome: string; equipamento: string | null; periodicidade_meses: number | null; primeira_data: string | null; aviso_dias: number; fornecedor: string | null; observacao: string | null; ativo: boolean }
export type RegistroManutencao = { id: string; manutencao_id: string; data: string; custo: number | null; fornecedor: string | null; observacao: string | null }
export type Documento = { id: string; tipo: TipoDocumento; nome: string; pessoa: string | null; numero: string | null; emissao: string | null; validade: string | null; aviso_dias: number; observacao: string | null; ativo: boolean }

export type Tabelas = {
  equipamentos_frio: Equipamento
  leituras_temperatura: Leitura
  limpeza_tarefas: TarefaLimpeza
  limpeza_registros: RegistroLimpeza
  manutencoes: Manutencao
  manutencoes_registros: RegistroManutencao
  documentos_validade: Documento
}
export type Tabela = keyof Tabelas

const NUMERICAS: Partial<Record<Tabela, string[]>> = {
  equipamentos_frio: ['temp_min', 'temp_max'],
  leituras_temperatura: ['valor', 'faixa_min', 'faixa_max'],
  manutencoes_registros: ['custo'],
}
/** O PostgREST devolve numeric como texto: converte de volta. */
function normalizar<T>(t: Tabela, r: T): T {
  const cols = NUMERICAS[t]
  if (!cols) return r
  const o = { ...r } as Record<string, unknown>
  for (const c of cols) if (o[c] != null) o[c] = Number(o[c])
  return o as T
}

const tabelaFalta = new Set<Tabela>()
const faltaTabela = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? ''))
const semPermissao = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42501' || /permission denied|row-level security/i.test(e.message ?? ''))

export class SemPermissao extends Error {
  constructor() { super('Sua conta não tem permissão para isso. Peça ao gestor.') }
}
function falhar(e: { code?: string; message: string }): never {
  if (semPermissao(e)) throw new SemPermissao()
  throw new Error(e.message)
}

export const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

function origemPara(t: Tabela): Origem {
  if (isDemo()) return 'demo'
  return tabelaFalta.has(t) ? 'local' : 'banco'
}
const chave = (t: Tabela, demo: boolean) => (demo ? `gos-demo-san-${t}` : `gos-sanitaria-${t}-v1`)

function lerLocal<K extends Tabela>(t: K, demo: boolean): Tabelas[K][] {
  try {
    const s = (demo ? sessionStorage : localStorage).getItem(chave(t, demo))
    if (s) return JSON.parse(s) as Tabelas[K][]
  } catch { /* sem armazenamento */ }
  if (demo) {
    const ini = demoInicial()[t] as Tabelas[K][]
    gravarLocal(t, demo, ini)
    return ini
  }
  return []
}
function gravarLocal<K extends Tabela>(t: K, demo: boolean, v: Tabelas[K][]) {
  try { (demo ? sessionStorage : localStorage).setItem(chave(t, demo), JSON.stringify(v)) } catch { /* sem armazenamento */ }
}

export type Filtro = { col: string; op: 'eq' | 'gte' | 'lte'; v: string | number | boolean }
const passa = (r: Record<string, unknown>, f: Filtro) => {
  const x = r[f.col] as string | number | boolean
  return f.op === 'eq' ? x === f.v : f.op === 'gte' ? x >= f.v : x <= f.v
}

/** Lista linhas de uma tabela (com filtros simples). Em caso de "sem permissão", devolve `bloqueado`. */
export async function listar<K extends Tabela>(t: K, filtros: Filtro[] = [], ordem?: string): Promise<{ itens: Tabelas[K][]; origem: Origem; bloqueado?: boolean }> {
  let origem = origemPara(t)
  if (origem === 'banco') {
    let q = db.from(t).select('*')
    for (const f of filtros) q = f.op === 'eq' ? q.eq(f.col, f.v) : f.op === 'gte' ? q.gte(f.col, f.v) : q.lte(f.col, f.v)
    if (ordem) q = q.order(ordem)
    const res = await q.limit(5000)
    if (faltaTabela(res.error)) { tabelaFalta.add(t); origem = 'local' }
    else if (semPermissao(res.error)) return { itens: [], origem, bloqueado: true }
    else if (res.error) throw new Error(res.error.message)
    else return { itens: ((res.data ?? []) as Tabelas[K][]).map((r) => normalizar(t, r)), origem }
  }
  const demo = origem === 'demo'
  let itens = lerLocal(t, demo).filter((r) => filtros.every((f) => passa(r as Record<string, unknown>, f)))
  if (ordem) itens = [...itens].sort((a, b) => String((a as Record<string, unknown>)[ordem]).localeCompare(String((b as Record<string, unknown>)[ordem]), 'pt-BR', { numeric: true }))
  return { itens, origem }
}

/** Grava (cria se não tem id, senão atualiza). Campos calculados pelo banco (ex.: fora_faixa) voltam do banco. */
export async function salvar<K extends Tabela>(t: K, linha: Partial<Tabelas[K]> & { id?: string }): Promise<void> {
  const origem = origemPara(t)
  if (origem === 'banco') {
    const { id, ...dados } = linha as Record<string, unknown>
    const res = id ? await db.from(t).update(dados).eq('id', id).select('id') : await db.from(t).insert(dados).select('id')
    if (faltaTabela(res.error)) { tabelaFalta.add(t); return salvar(t, linha) }
    if (res.error) falhar(res.error)
    if (!res.data?.length) throw new SemPermissao() // RLS escondeu a linha: não gravou
    return
  }
  const demo = origem === 'demo'
  const lista = lerLocal(t, demo)
  if (linha.id && lista.some((x) => x.id === linha.id)) gravarLocal(t, demo, lista.map((x) => (x.id === linha.id ? { ...x, ...linha } : x)))
  else gravarLocal(t, demo, [...lista, { ...linha, id: linha.id ?? novoId() } as Tabelas[K]])
}

/** Apaga uma linha. No banco só o gestor apaga registros (a cozinha não consegue apagar leituras nem limpezas). */
export async function excluir(t: Tabela, id: string): Promise<void> {
  const origem = origemPara(t)
  if (origem === 'banco') {
    const res = await db.from(t).delete().eq('id', id).select('id')
    if (res.error) falhar(res.error)
    if (!res.data?.length) throw new SemPermissao()
    return
  }
  const demo = origem === 'demo'
  gravarLocal(t, demo, lerLocal(t, demo).filter((x) => x.id !== id))
}

// ───────────── Atalhos ─────────────

export const listarEquipamentos = () => listar('equipamentos_frio', [{ col: 'ativo', op: 'eq', v: true }], 'ordem')
export const listarLeituras = (de: string, ate: string) => listar('leituras_temperatura', [{ col: 'data', op: 'gte', v: de }, { col: 'data', op: 'lte', v: ate }], 'registrado_em')
export const listarTarefas = () => listar('limpeza_tarefas', [{ col: 'ativo', op: 'eq', v: true }], 'ordem')
export const listarRegistrosLimpeza = (de: string, ate: string) => listar('limpeza_registros', [{ col: 'data', op: 'gte', v: de }, { col: 'data', op: 'lte', v: ate }], 'feito_em')

/**
 * Última limpeza de cada tarefa. Busca os últimos 62 dias (cobre a tarefa mensal).
 * Tarefa sem registro nesse período aparece como "nunca feita".
 */
export async function ultimasLimpezas(hoje: string, de: string) {
  const r = await listarRegistrosLimpeza(de, hoje)
  const ultima = new Map<string, RegistroLimpeza>()
  for (const x of r.itens) { const u = ultima.get(x.tarefa_id); if (!u || x.data > u.data || (x.data === u.data && x.feito_em > u.feito_em)) ultima.set(x.tarefa_id, x) }
  return { ...r, ultima }
}

// ───────────── Quem está fazendo (só nesta aba; o nome do checklist fica no aparelho) ─────────────

const CHAVE_RESP = 'gos-operacao-responsavel' // mesma preferência do módulo Operação (mantida ao sair)
export const lerResponsavel = () => { try { return localStorage.getItem(CHAVE_RESP) ?? '' } catch { return '' } }
export const gravarResponsavel = (n: string) => { try { localStorage.setItem(CHAVE_RESP, n.trim().slice(0, 60)) } catch { /* sem armazenamento */ } }
