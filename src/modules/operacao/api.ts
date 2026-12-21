// Leitura e gravação do módulo Operação.
// - Modo demonstração: tudo fica nesta aba (sessionStorage), nada vai para o banco.
// - Banco sem as tabelas novas (migração ainda não aplicada): guarda só neste aparelho (localStorage)
//   e a tela avisa. Depois da migração, passa a gravar no banco.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { addDays, ymd } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { CHECKLIST_SUGERIDO, PRESETS_SUGERIDOS, vendasDemo } from './demo'
import type { Conservacao, PresetEtiqueta, VendaItem } from './regras'

// As tabelas novas ainda não estão em database.types.ts (gerado): cliente sem tipos só para elas.
const db = supabase as unknown as SupabaseClient

export type Origem = 'demo' | 'banco' | 'local'
export type Turno = 'abertura' | 'fechamento'
export type ItemChecklist = { id: string; turno: Turno; texto: string; ordem: number }
export type RegistroChecklist = { id: string; itemId: string; data: string; feitoPor: string | null; feitoEm: string }

const T_PRESETS = 'operacao_etiqueta_presets'
const T_ITENS = 'operacao_checklist_itens'
const T_REG = 'operacao_checklist_registros'

const tabelaFalta = new Set<string>()
const faltaTabela = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? ''))

const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

function lerLocal<T>(chave: string, demo: boolean): T[] | null {
  try {
    const s = (demo ? sessionStorage : localStorage).getItem(chave)
    return s ? (JSON.parse(s) as T[]) : null
  } catch { return null }
}
function gravarLocal<T>(chave: string, demo: boolean, v: T[]) {
  try { (demo ? sessionStorage : localStorage).setItem(chave, JSON.stringify(v)) } catch { /* sem armazenamento */ }
}
const chave = (nome: string, demo: boolean) => (demo ? `gos-demo-op-${nome}` : `gos-operacao-${nome}-v1`)

/** Decide onde guardar: demo, banco ou (sem a tabela) neste aparelho. */
function origemPara(tabela: string): Origem {
  if (isDemo()) return 'demo'
  return tabelaFalta.has(tabela) ? 'local' : 'banco'
}

// ───────────── Validades (etiquetas) ─────────────

const presetsSugeridos = (): PresetEtiqueta[] => PRESETS_SUGERIDOS.map((p, i) => ({ ...p, id: novoId(), ordem: i }))

type LinhaPreset = { id: string; nome: string; conservacao: Conservacao; validade_horas: number | string; temperatura: string | null; observacao: string | null; ordem: number }
const dePreset = (r: LinhaPreset): PresetEtiqueta => ({ id: r.id, nome: r.nome, conservacao: r.conservacao, validadeHoras: Number(r.validade_horas), temperatura: r.temperatura, observacao: r.observacao, ordem: r.ordem })

export async function listarPresets(): Promise<{ itens: PresetEtiqueta[]; origem: Origem }> {
  let origem = origemPara(T_PRESETS)
  if (origem === 'banco') {
    const res = await db.from(T_PRESETS).select('id, nome, conservacao, validade_horas, temperatura, observacao, ordem').eq('ativo', true).order('ordem').order('nome')
    if (faltaTabela(res.error)) { tabelaFalta.add(T_PRESETS); origem = 'local' }
    else return { itens: must(res as { data: LinhaPreset[] | null; error: { message: string } | null }).map(dePreset), origem }
  }
  const demo = origem === 'demo'
  let itens = lerLocal<PresetEtiqueta>(chave('presets', demo), demo)
  if (!itens && demo) { itens = presetsSugeridos(); gravarLocal(chave('presets', demo), demo, itens) }
  return { itens: (itens ?? []).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)), origem }
}

export async function salvarPreset(p: Omit<PresetEtiqueta, 'id'> & { id?: string }): Promise<void> {
  const origem = origemPara(T_PRESETS)
  if (origem === 'banco') {
    const dados = { nome: p.nome.trim(), conservacao: p.conservacao, validade_horas: p.validadeHoras, temperatura: p.temperatura?.trim() || null, observacao: p.observacao?.trim() || null, ordem: p.ordem }
    if (p.id) must(await db.from(T_PRESETS).update({ ...dados, updated_at: new Date().toISOString() }).eq('id', p.id).select('id'))
    else must(await db.from(T_PRESETS).insert(dados).select('id'))
    return
  }
  const demo = origem === 'demo'
  const lista = lerLocal<PresetEtiqueta>(chave('presets', demo), demo) ?? []
  const item: PresetEtiqueta = { ...p, id: p.id ?? novoId(), nome: p.nome.trim(), temperatura: p.temperatura?.trim() || null, observacao: p.observacao?.trim() || null }
  gravarLocal(chave('presets', demo), demo, p.id ? lista.map((x) => (x.id === p.id ? item : x)) : [...lista, item])
}

export async function excluirPreset(id: string): Promise<void> {
  const origem = origemPara(T_PRESETS)
  if (origem === 'banco') { must(await db.from(T_PRESETS).update({ ativo: false, updated_at: new Date().toISOString() }).eq('id', id).select('id')); return }
  const demo = origem === 'demo'
  gravarLocal(chave('presets', demo), demo, (lerLocal<PresetEtiqueta>(chave('presets', demo), demo) ?? []).filter((x) => x.id !== id))
}

export async function usarPresetsSugeridos(): Promise<void> {
  const origem = origemPara(T_PRESETS)
  const itens = presetsSugeridos()
  if (origem === 'banco') {
    must(await db.from(T_PRESETS).insert(itens.map((p) => ({ nome: p.nome, conservacao: p.conservacao, validade_horas: p.validadeHoras, temperatura: p.temperatura, observacao: p.observacao, ordem: p.ordem }))).select('id'))
    return
  }
  const demo = origem === 'demo'
  gravarLocal(chave('presets', demo), demo, [...(lerLocal<PresetEtiqueta>(chave('presets', demo), demo) ?? []), ...itens])
}

// ───────────── Checklist ─────────────

const itensSugeridos = (): ItemChecklist[] => CHECKLIST_SUGERIDO.map((c, i) => ({ ...c, id: novoId(), ordem: i }))

export async function listarChecklist(data: string): Promise<{ itens: ItemChecklist[]; registros: RegistroChecklist[]; origem: Origem }> {
  let origem = origemPara(T_ITENS)
  if (origem === 'banco') {
    const [it, rg] = await Promise.all([
      db.from(T_ITENS).select('id, turno, texto, ordem').eq('ativo', true).order('ordem'),
      db.from(T_REG).select('id, item_id, data, feito_por, feito_em').eq('data', data),
    ])
    if (faltaTabela(it.error) || faltaTabela(rg.error)) { tabelaFalta.add(T_ITENS); origem = 'local' }
    else {
      const itens = must(it as { data: ItemChecklist[] | null; error: { message: string } | null })
      const regs = must(rg as { data: { id: string; item_id: string; data: string; feito_por: string | null; feito_em: string }[] | null; error: { message: string } | null })
      return { itens, registros: regs.map((r) => ({ id: r.id, itemId: r.item_id, data: r.data, feitoPor: r.feito_por, feitoEm: r.feito_em })), origem }
    }
  }
  const demo = origem === 'demo'
  let itens = lerLocal<ItemChecklist>(chave('check-itens', demo), demo)
  if (!itens && demo) { itens = itensSugeridos(); gravarLocal(chave('check-itens', demo), demo, itens) }
  const registros = (lerLocal<RegistroChecklist>(chave('check-reg', demo), demo) ?? []).filter((r) => r.data === data)
  return { itens: (itens ?? []).sort((a, b) => a.ordem - b.ordem), registros, origem }
}

export async function salvarItemChecklist(i: Omit<ItemChecklist, 'id'> & { id?: string }): Promise<void> {
  const origem = origemPara(T_ITENS)
  if (origem === 'banco') {
    if (i.id) must(await db.from(T_ITENS).update({ texto: i.texto.trim(), turno: i.turno, ordem: i.ordem }).eq('id', i.id).select('id'))
    else must(await db.from(T_ITENS).insert({ texto: i.texto.trim(), turno: i.turno, ordem: i.ordem }).select('id'))
    return
  }
  const demo = origem === 'demo'
  const lista = lerLocal<ItemChecklist>(chave('check-itens', demo), demo) ?? []
  const item = { ...i, id: i.id ?? novoId(), texto: i.texto.trim() }
  gravarLocal(chave('check-itens', demo), demo, i.id ? lista.map((x) => (x.id === i.id ? item : x)) : [...lista, item])
}

export async function excluirItemChecklist(id: string): Promise<void> {
  const origem = origemPara(T_ITENS)
  // No banco o item só é desativado: os registros dos dias anteriores continuam.
  if (origem === 'banco') { must(await db.from(T_ITENS).update({ ativo: false }).eq('id', id).select('id')); return }
  const demo = origem === 'demo'
  gravarLocal(chave('check-itens', demo), demo, (lerLocal<ItemChecklist>(chave('check-itens', demo), demo) ?? []).filter((x) => x.id !== id))
}

export async function usarChecklistSugerido(): Promise<void> {
  const origem = origemPara(T_ITENS)
  const itens = itensSugeridos()
  if (origem === 'banco') { must(await db.from(T_ITENS).insert(itens.map(({ turno, texto, ordem }) => ({ turno, texto, ordem }))).select('id')); return }
  const demo = origem === 'demo'
  gravarLocal(chave('check-itens', demo), demo, [...(lerLocal<ItemChecklist>(chave('check-itens', demo), demo) ?? []), ...itens])
}

export async function marcarItem(itemId: string, data: string, feitoPor: string | null): Promise<void> {
  const origem = origemPara(T_ITENS)
  if (origem === 'banco') {
    must(await db.from(T_REG).upsert({ item_id: itemId, data, feito_por: feitoPor?.trim() || null, feito_em: new Date().toISOString() }, { onConflict: 'item_id,data' }).select('id'))
    return
  }
  const demo = origem === 'demo'
  const lista = (lerLocal<RegistroChecklist>(chave('check-reg', demo), demo) ?? []).filter((r) => !(r.itemId === itemId && r.data === data))
  // Neste aparelho guarda só os últimos 30 dias.
  const corte = addDays(data, -30)
  gravarLocal(chave('check-reg', demo), demo, [...lista.filter((r) => r.data >= corte), { id: novoId(), itemId, data, feitoPor: feitoPor?.trim() || null, feitoEm: new Date().toISOString() }])
}

export async function desmarcarItem(itemId: string, data: string): Promise<void> {
  const origem = origemPara(T_ITENS)
  if (origem === 'banco') { must(await db.from(T_REG).delete().eq('item_id', itemId).eq('data', data).select('id')); return }
  const demo = origem === 'demo'
  gravarLocal(chave('check-reg', demo), demo, (lerLocal<RegistroChecklist>(chave('check-reg', demo), demo) ?? []).filter((r) => !(r.itemId === itemId && r.data === data)))
}

// ───────────── Vendas (para a produção do dia) ─────────────

/** Itens vendidos desde `desde` (somente leitura), com a data local do pedido. */
export async function carregarVendas(desde: string): Promise<VendaItem[]> {
  if (isDemo()) return vendasDemo().filter((v) => v.data >= desde)
  const inicio = new Date(`${desde}T00:00:00`).toISOString()
  const out: VendaItem[] = []
  for (let de = 0; ; de += 1000) {
    const rows = must(await supabase.from('itens_pedido')
      .select('produto_id, quantidade, pedidos!inner(data_pedido, status)')
      .gte('pedidos.data_pedido', inicio)
      .neq('pedidos.status', 'cancelado')
      .order('id').range(de, de + 999))
    for (const r of rows as unknown as { produto_id: string | null; quantidade: number | null; pedidos: { data_pedido: string | null } | null }[]) {
      if (!r.produto_id || !r.pedidos?.data_pedido) continue
      out.push({ data: ymd(new Date(r.pedidos.data_pedido)), produtoId: r.produto_id, quantidade: Number(r.quantidade ?? 1) })
    }
    if (rows.length < 1000) return out
  }
}

// ───────────── Responsável (lembrado neste aparelho; apagado ao sair) ─────────────

const CHAVE_RESP = 'gos-operacao-responsavel'
export const lerResponsavel = () => { try { return localStorage.getItem(CHAVE_RESP) ?? '' } catch { return '' } }
export const gravarResponsavel = (n: string) => { try { localStorage.setItem(CHAVE_RESP, n.slice(0, 60)) } catch { /* sem armazenamento */ } }
