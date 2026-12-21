// Leitura do histórico de mudanças (public.auditoria_acesso). Só gestores enxergam (RLS).
// No modo demonstração devolve dados inventados.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import { DEMO_USUARIOS, demoEventos } from './demo'
import type { Evento } from './frases'

// A tabela ainda não está nos tipos gerados (database.types.ts): cliente sem tipos só aqui.
const sb = supabase as unknown as SupabaseClient

export const MUDANCAS = ['INSERT', 'UPDATE', 'DELETE', 'EXCLUSAO']
export const POR_PAGINA = 150

export type Filtro = {
  desde: string | null        // YYYY-MM-DD (inclusive)
  ate: string | null          // YYYY-MM-DD (inclusive)
  ator: string | null         // uuid, ou 'sistema' (sem usuário)
  tabelas: string[] | null    // área escolhida
  acoes: string[] | null      // INSERT/UPDATE/DELETE...
  acessos: boolean            // incluir logins e configurações
  item: { tabela: string; id: string } | null
  antesDe: string | null      // paginação: criado_em do último já carregado
}

const COLS = 'id, criado_em, ator, ator_papel, ator_email, ator_nome, origem, acao, alvo, alvo_id, qtd, detalhe'
const fimDoDia = (d: string) => new Date(`${d}T23:59:59.999`).toISOString()
const inicioDoDia = (d: string) => new Date(`${d}T00:00:00`).toISOString()

/** Mesmo filtro aplicado aos dados de exemplo (e testável sem banco). */
export function filtrarLocal(evs: Evento[], f: Filtro): Evento[] {
  return evs.filter((e) => {
    if (f.item) return e.alvo === f.item.tabela && (e.alvo_id === f.item.id || (e.detalhe?.ids ?? []).includes(f.item.id))
    if (f.desde && e.criado_em < inicioDoDia(f.desde)) return false
    if (f.ate && e.criado_em > fimDoDia(f.ate)) return false
    if (f.antesDe && e.criado_em >= f.antesDe) return false
    if (f.ator === 'sistema' ? e.ator !== null : f.ator && e.ator !== f.ator) return false
    if (f.tabelas && !f.tabelas.includes(e.alvo ?? '')) return false
    const acoes = f.acoes ?? (f.acessos ? null : MUDANCAS)
    if (acoes && !acoes.includes(e.acao)) return false
    return true
  })
}

export async function carregar(f: Filtro): Promise<{ eventos: Evento[]; temMais: boolean }> {
  if (isDemo()) {
    const evs = filtrarLocal(demoEventos(), f)
    return { eventos: evs, temMais: false }
  }
  if (f.item) {
    // Registros da linha + resumos de lote que a incluem.
    const [a, b] = await Promise.all([
      sb.from('auditoria_acesso').select(COLS).eq('alvo', f.item.tabela).eq('alvo_id', f.item.id).order('criado_em', { ascending: false }).limit(POR_PAGINA),
      sb.from('auditoria_acesso').select(COLS).eq('alvo', f.item.tabela).is('alvo_id', null).contains('detalhe', { ids: [f.item.id] }).order('criado_em', { ascending: false }).limit(50),
    ])
    if (a.error) throw new Error(a.error.message)
    if (b.error) throw new Error(b.error.message)
    const evs = [...(a.data ?? []), ...(b.data ?? [])] as Evento[]
    evs.sort((x, y) => (x.criado_em < y.criado_em ? 1 : -1))
    return { eventos: evs, temMais: false }
  }
  let q = sb.from('auditoria_acesso').select(COLS)
  if (f.desde) q = q.gte('criado_em', inicioDoDia(f.desde))
  if (f.ate) q = q.lte('criado_em', fimDoDia(f.ate))
  if (f.antesDe) q = q.lt('criado_em', f.antesDe)
  if (f.ator === 'sistema') q = q.is('ator', null)
  else if (f.ator) q = q.eq('ator', f.ator)
  if (f.tabelas) q = q.in('alvo', f.tabelas)
  const acoes = f.acoes ?? (f.acessos ? null : MUDANCAS)
  if (acoes) q = q.in('acao', acoes)
  const { data, error } = await q.order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(POR_PAGINA + 1)
  if (error) {
    if (/permission|denied|row-level/i.test(error.message)) throw new Error('Só gestores podem ver o histórico de mudanças.')
    throw new Error(error.message)
  }
  const evs = (data ?? []) as Evento[]
  return { eventos: evs.slice(0, POR_PAGINA), temMais: evs.length > POR_PAGINA }
}

export type Usuario = { ator: string; nome: string | null; email: string | null }

export async function usuarios(): Promise<Usuario[]> {
  if (isDemo()) return DEMO_USUARIOS
  const { data, error } = await sb.rpc('fn_historico_usuarios')
  if (error) return [] // função ainda não criada (migração pendente): filtro "Quem" fica só com "Rotinas e sistema"
  return (data ?? []) as Usuario[]
}
