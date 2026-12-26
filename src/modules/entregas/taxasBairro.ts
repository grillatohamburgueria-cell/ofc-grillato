// Taxas por bairro: o que o cliente paga de entrega (cadastrado no Anota Aí/iFood),
// o que o entregador recebe (cadastrado na tabela da Foody) e quanto a loja fica.
// - Modo demonstração: dados de exemplo em memória (não lê o banco).
// - Banco: tabela public.taxas_bairro (RLS: só gestor autorizado; operador bloqueado).
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import type { Origem } from './api'
import { normBairro } from './regras'

export type TaxaBairro = {
  id: string
  bairro: string
  kmReferencia: number | null
  taxaCliente: number
  taxaEntregador: number
  ativo: boolean
  observacao: string | null
}

/** O que a loja fica: taxa do cliente menos o que o entregador recebe. */
export const lojaFica = (t: Pick<TaxaBairro, 'taxaCliente' | 'taxaEntregador'>): number =>
  Math.round((t.taxaCliente - t.taxaEntregador) * 100) / 100

/** Entrega grátis para o cliente quando a taxa do cliente é zero. */
export const entregaGratis = (t: Pick<TaxaBairro, 'taxaCliente'>): boolean => t.taxaCliente === 0

export type ResumoTaxas = { total: number; ativos: number; gratis: number; lojaPaga: number }

export function resumoTaxas(lista: TaxaBairro[]): ResumoTaxas {
  const ativos = lista.filter((t) => t.ativo)
  return {
    total: lista.length,
    ativos: ativos.length,
    gratis: ativos.filter(entregaGratis).length,
    // Bairros em que a loja banca parte da entrega (fica negativo).
    lojaPaga: ativos.filter((t) => lojaFica(t) < 0).length,
  }
}

/** Régua de referência combinada com o cliente (texto de apoio, não é cálculo). */
export const REGUA = 'até 1,5 km grátis; 1,5–3 km R$ 7; 3–5 km R$ 9–10; +5 km R$ 12'

export function ordenarPorKm(lista: TaxaBairro[]): TaxaBairro[] {
  // km nulo vai para o fim; empate desempata pelo nome.
  return [...lista].sort((a, b) => {
    const ka = a.kmReferencia ?? Infinity
    const kb = b.kmReferencia ?? Infinity
    return ka !== kb ? ka - kb : a.bairro.localeCompare(b.bairro, 'pt-BR')
  })
}

// ───────────── Validação ─────────────

const num = (v: number | string | null) => (v == null ? null : Number(v))

/** Campos do formulário validados (números ≥ 0). Lança erro com mensagem clara. */
export function validarTaxa(f: { bairro: string; kmReferencia: string; taxaCliente: string; taxaEntregador: string }): {
  bairro: string; kmReferencia: number | null; taxaCliente: number; taxaEntregador: number
} {
  const bairro = f.bairro.trim()
  if (!bairro) throw new Error('Escreva o nome do bairro.')
  const n = (s: string, obrigatorio: boolean): number | null => {
    const t = s.trim().replace(',', '.')
    if (!t) { if (obrigatorio) throw new Error('Informe um valor (use números, ex.: 7 ou 9,50).'); return null }
    const v = Number(t)
    if (!Number.isFinite(v) || v < 0) throw new Error('Valor inválido. Use números iguais ou maiores que zero, ex.: 7 ou 9,50.')
    return v
  }
  return {
    bairro: bairro.slice(0, 80),
    kmReferencia: n(f.kmReferencia, false),
    taxaCliente: n(f.taxaCliente, true) as number,
    taxaEntregador: n(f.taxaEntregador, true) as number,
  }
}

// ───────────── Conferência: cadastrado x cobrado ─────────────

export type ConferenciaBairro = { bairro: string; cadastrada: number | null; cobradaMedia: number; entregas: number; diferente: boolean }

/** Compara a taxa cadastrada com a taxa realmente cobrada nas entregas (agrupadas por bairro). */
export function conferirCobranca(
  entregas: { bairro: string | null; taxaCobrada: number | null }[],
  taxas: TaxaBairro[],
): ConferenciaBairro[] {
  const porBairro = new Map<string, { nome: string; soma: number; n: number }>()
  for (const e of entregas) {
    const nome = e.bairro?.trim()
    if (!nome || e.taxaCobrada == null) continue
    const k = normBairro(nome)
    const g = porBairro.get(k) ?? { nome, soma: 0, n: 0 }
    g.soma += e.taxaCobrada
    g.n += 1
    porBairro.set(k, g)
  }
  const cadastrada = new Map(taxas.map((t) => [normBairro(t.bairro), t.taxaCliente]))
  const centavos = (v: number) => Math.round(v * 100) / 100
  return [...porBairro.entries()].map(([k, g]) => {
    const media = centavos(g.soma / g.n)
    const cad = cadastrada.get(k) ?? null
    return { bairro: g.nome, cadastrada: cad, cobradaMedia: media, entregas: g.n, diferente: cad != null && Math.abs(cad - media) >= 0.01 }
  }).sort((a, b) => b.entregas - a.entregas)
}

// ───────────── Dados de demonstração (sintéticos; não é o banco) ─────────────

let demoLista: TaxaBairro[] | null = null
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

function demo(): TaxaBairro[] {
  if (!demoLista) {
    demoLista = [
      { id: 'd1', bairro: 'Centro', kmReferencia: 0.4, taxaCliente: 0, taxaEntregador: 3, ativo: true, observacao: 'Perto: entrega grátis pro cliente' },
      { id: 'd2', bairro: 'Vila Exemplo', kmReferencia: 1.2, taxaCliente: 4, taxaEntregador: 3, ativo: true, observacao: null },
      { id: 'd3', bairro: 'Jardim Demonstração', kmReferencia: 2.8, taxaCliente: 7, taxaEntregador: 5, ativo: true, observacao: null },
      { id: 'd4', bairro: 'Parque Amostra', kmReferencia: 4.1, taxaCliente: 9, taxaEntregador: 6, ativo: true, observacao: null },
      { id: 'd5', bairro: 'Bairro Longe', kmReferencia: 6.5, taxaCliente: 12, taxaEntregador: 13, ativo: true, observacao: 'A loja está bancando parte' },
      { id: 'd6', bairro: 'Vila Antiga', kmReferencia: 5.2, taxaCliente: 12, taxaEntregador: 10, ativo: false, observacao: 'Não entregamos mais' },
    ]
  }
  return demoLista
}

/** Entregas de exemplo com bairro, só para mostrar a conferência no modo demonstração. */
export const ENTREGAS_DEMO_CONFERENCIA: { bairro: string | null; taxaCobrada: number | null }[] = [
  { bairro: 'Centro', taxaCobrada: 0 },
  { bairro: 'Centro', taxaCobrada: 0 },
  { bairro: 'Vila Exemplo', taxaCobrada: 4 },
  { bairro: 'Jardim Demonstração', taxaCobrada: 5 }, // cobrado diferente do cadastrado (7)
  { bairro: 'Jardim Demonstração', taxaCobrada: 7 },
  { bairro: 'Parque Amostra', taxaCobrada: 9 },
]

// ───────────── Banco ─────────────

type Erro = { code?: string; message?: string } | null
const semTabela = (e: Erro) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? ''))
const bairroDuplicado = (e: Erro) => !!e && e.code === '23505'

type Linha = {
  id: string; bairro: string; km_referencia: number | string | null; taxa_cliente: number | string
  taxa_entregador: number | string; ativo: boolean; observacao: string | null
}
const deLinha = (r: Linha): TaxaBairro => ({
  id: r.id, bairro: r.bairro, kmReferencia: num(r.km_referencia), taxaCliente: Number(r.taxa_cliente),
  taxaEntregador: Number(r.taxa_entregador), ativo: r.ativo, observacao: r.observacao,
})
const COLS = 'id, bairro, km_referencia, taxa_cliente, taxa_entregador, ativo, observacao'

export type Carga = { origem: Origem; taxas: TaxaBairro[] }

export async function carregarTaxas(): Promise<Carga> {
  if (isDemo()) return { origem: 'demo', taxas: ordenarPorKm(demo()) }
  const r = await supabase.from('taxas_bairro').select(COLS).order('km_referencia', { nullsFirst: false }).order('bairro').limit(2000)
  if (semTabela(r.error)) return { origem: 'sem_migracao', taxas: [] }
  if (r.error) throw new Error(r.error.message)
  return { origem: 'banco', taxas: ordenarPorKm((r.data ?? []).map((x) => deLinha(x as Linha))) }
}

type DadosTaxa = { bairro: string; kmReferencia: number | null; taxaCliente: number; taxaEntregador: number; ativo: boolean; observacao: string | null }

export async function novaTaxa(d: DadosTaxa): Promise<void> {
  if (isDemo()) {
    const lista = demo()
    if (lista.some((t) => normBairro(t.bairro) === normBairro(d.bairro))) throw new Error(`Já existe uma taxa para o bairro “${d.bairro}”. Edite a que já está na lista.`)
    demoLista = [...lista, { id: novoId(), bairro: d.bairro, kmReferencia: d.kmReferencia, taxaCliente: d.taxaCliente, taxaEntregador: d.taxaEntregador, ativo: d.ativo, observacao: d.observacao }]
    return
  }
  const r = await supabase.from('taxas_bairro').insert({
    bairro: d.bairro, km_referencia: d.kmReferencia, taxa_cliente: d.taxaCliente, taxa_entregador: d.taxaEntregador, ativo: d.ativo, observacao: d.observacao?.trim() || null,
  }).select('id')
  if (bairroDuplicado(r.error)) throw new Error(`Já existe uma taxa para o bairro “${d.bairro}”. Edite a que já está na lista.`)
  if (r.error) throw new Error(r.error.message)
}

export async function salvarTaxa(id: string, d: DadosTaxa): Promise<void> {
  if (isDemo()) {
    const lista = demo()
    if (lista.some((t) => t.id !== id && normBairro(t.bairro) === normBairro(d.bairro))) throw new Error(`Já existe outra taxa para o bairro “${d.bairro}”.`)
    demoLista = lista.map((t) => (t.id === id ? { ...t, bairro: d.bairro, kmReferencia: d.kmReferencia, taxaCliente: d.taxaCliente, taxaEntregador: d.taxaEntregador, ativo: d.ativo, observacao: d.observacao } : t))
    return
  }
  const r = await supabase.from('taxas_bairro').update({
    bairro: d.bairro, km_referencia: d.kmReferencia, taxa_cliente: d.taxaCliente, taxa_entregador: d.taxaEntregador, ativo: d.ativo, observacao: d.observacao?.trim() || null, updated_at: new Date().toISOString(),
  }).eq('id', id).select('id')
  if (bairroDuplicado(r.error)) throw new Error(`Já existe outra taxa para o bairro “${d.bairro}”.`)
  if (r.error) throw new Error(r.error.message)
}

export async function apagarTaxa(id: string): Promise<void> {
  if (isDemo()) { demoLista = demo().filter((t) => t.id !== id); return }
  const r = await supabase.from('taxas_bairro').delete().eq('id', id).select('id')
  if (r.error) throw new Error(r.error.message)
}

/** Entregas com bairro no banco, só para a conferência (hoje costuma vir vazio). */
export async function entregasComBairro(): Promise<{ bairro: string | null; taxaCobrada: number | null }[]> {
  if (isDemo()) return ENTREGAS_DEMO_CONFERENCIA
  const r = await supabase.from('entregas').select('bairro, taxa_cobrada').not('bairro', 'is', null).limit(5000)
  if (r.error) return []
  return (r.data ?? []).map((x) => ({ bairro: (x as { bairro: string | null }).bairro, taxaCobrada: num((x as { taxa_cobrada: number | string | null }).taxa_cobrada) }))
}
