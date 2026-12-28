// Leitura e gravação do módulo Estoque.
// - Modo demonstração: tudo em memória (dados de exemplo), nada vai para o banco.
// - Contagem: usa as tabelas que já existem (inventario_sessoes / inventario_itens). Com a migração
//   20261221050000 aplicada, grava pelas funções novas (fn_contagem_registrar / fn_contagem_finalizar);
//   sem ela, cai nas funções antigas (fn_confirmar_inventario) e a tela avisa a diferença.
// - Perdas: precisam da migração (tabela estoque_perdas + fn_registrar_perda). Sem ela, a tela avisa.
import { isDemo } from '../../lib/demo'
import { addDays, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { criarDemoEstoque, type DemoEstoque } from './demo'
import { custoMedio } from './entrada'
import { divergencia, explodirProduto } from './regras'
import type {
  BaseEstoque, Categoria, Contagem, InsumoLote, ItemContagem, ItemEstoque, LinhaFicha, MotivoPerda, Movimento, Perda, Producao, ProdutoSimples, StatusContagem, SubReceita, TipoMov,
} from './tipos'

type Erro = { code?: string; message?: string } | null
type Res<T> = { data: T | null; error: { message: string; code?: string } | null }

export const faltaTabela = (e: Erro) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? ''))
export const faltaFuncao = (e: Erro) => !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message ?? ''))

let demoBase: DemoEstoque | null = null
const demo = () => (demoBase ??= criarDemoEstoque())
let seq = 0
const novoId = (p: string) => `${p}-${Date.now()}-${++seq}`

const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

/** Lê todas as linhas em páginas de 1000 (limite padrão da API). */
async function todas<T>(q: (de: number, ate: number) => PromiseLike<Res<T[]>>): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += 1000) {
    const rows = must(await q(de, de + 999))
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

/** Modo demonstração: insumo cadastrado na hora (Entrada rápida) entra também no estoque de exemplo. */
export function incluirInsumoDemo(i: ItemEstoque) {
  if (isDemo() && !demo().itens.some((x) => x.id === i.id)) demo().itens.push(i)
}

/** Dias de movimentos carregados nas telas de saldo e parados. */
export const JANELA_DIAS = 180

// ───────────── Base: insumos e movimentos ─────────────

type LinhaMov = { insumo_id: string; tipo: TipoMov; quantidade: number | string; valor_total: number | string | null; custo_unit_momento: number | string | null; referencia_tipo: string | null; created_at: string }
const deMov = (m: LinhaMov): Movimento => ({
  insumoId: m.insumo_id, tipo: m.tipo, quantidade: Number(m.quantidade), valor: num(m.valor_total), custoMomento: num(m.custo_unit_momento), referenciaTipo: m.referencia_tipo, em: m.created_at,
})

/** Movimentos entre dois instantes ISO (de exclusivo, até inclusivo). */
export async function carregarMovimentos(de: string, ate: string): Promise<Movimento[]> {
  if (isDemo()) return demo().movimentos.filter((m) => m.em > de && m.em <= ate)
  const rows = await todas<LinhaMov>((a, b) => supabase.from('movimentacoes_estoque')
    .select('insumo_id, tipo, quantidade, valor_total, custo_unit_momento, referencia_tipo, created_at')
    .gt('created_at', de).lte('created_at', ate).order('created_at').order('id').range(a, b).overrideTypes<LinhaMov[], { merge: false }>())
  return rows.map(deMov)
}

export async function carregarBase(): Promise<BaseEstoque> {
  const desde = addDays(today(), -JANELA_DIAS)
  if (isDemo()) {
    const d = demo()
    return { demo: true, itens: d.itens.map((i) => ({ ...i })), categorias: d.categorias, movimentos: d.movimentos.filter((m) => m.em.slice(0, 10) >= desde), desde, fontes: ['dados de exemplo'] }
  }
  const [ins, cats, movs] = await Promise.all([
    supabase.from('insumos').select('id, nome, categoria_id, unidade_uso, unidade_compra, fator_conversao, custo_unitario, estoque_atual, estoque_minimo').eq('ativo', true).order('nome'),
    supabase.from('categorias_insumo').select('id, nome').order('nome'),
    todas<LinhaMov>((a, b) => supabase.from('movimentacoes_estoque')
      .select('insumo_id, tipo, quantidade, valor_total, custo_unit_momento, referencia_tipo, created_at')
      .gte('created_at', new Date(`${desde}T00:00:00`).toISOString()).order('created_at').order('id').range(a, b).overrideTypes<LinhaMov[], { merge: false }>()),
  ])
  const categorias: Categoria[] = must(cats)
  const nomeCat = new Map(categorias.map((c) => [c.id, c.nome]))
  const itens: ItemEstoque[] = must(ins).map((i) => {
    const fator = num(i.fator_conversao)
    const custo = num(i.custo_unitario)
    return {
      id: i.id, nome: i.nome, categoriaId: i.categoria_id, categoria: i.categoria_id ? nomeCat.get(i.categoria_id) ?? null : null,
      unidadeUso: i.unidade_uso ?? 'un', unidadeCompra: i.unidade_compra ?? i.unidade_uso ?? 'un',
      fator: fator != null && fator > 0 ? fator : null,
      custoUso: custo != null && custo > 0 ? custo : null,
      saldo: num(i.estoque_atual), minimo: num(i.estoque_minimo),
    }
  })
  return { demo: false, itens, categorias, movimentos: movs.map(deMov), desde, fontes: ['insumos', 'categorias_insumo', 'movimentacoes_estoque'] }
}

/** Lista leve de insumos (sem movimentos), para a tela de códigos de barras. Inclui inativos, para mostrar o nome. */
export type InsumoLista = { id: string; nome: string; unidadeCompra: string; ativo: boolean }
export async function carregarInsumosLista(): Promise<InsumoLista[]> {
  if (isDemo()) return demo().itens.map((i) => ({ id: i.id, nome: i.nome, unidadeCompra: i.unidadeCompra, ativo: true }))
  const rows = await todas((a, b) => supabase.from('insumos').select('id, nome, unidade_compra, unidade_uso, ativo').order('nome').order('id').range(a, b))
  return rows.map((i) => ({ id: i.id, nome: i.nome, unidadeCompra: i.unidade_compra ?? i.unidade_uso ?? 'un', ativo: i.ativo !== false }))
}

// ───────────── Contagem ─────────────

const PAPEIS_BANCO = new Set(['authenticated', 'postgres', 'service_role', 'anon', 'supabase_admin'])
type LinhaSessao = {
  id: string; tipo: string; status: StatusContagem; descricao: string | null; filtro: string | null; aberta_em: string; aberta_por: string | null
  confirmada_em: string | null; confirmada_por: string | null; justificativa: string | null; total_itens: number | null; itens_contados: number | null
  itens_divergentes: number | null; valor_divergencia: number | string | null
}
const pessoa = (v: string | null | undefined) => (v && !PAPEIS_BANCO.has(v) ? v : null)
const deSessao = (s: LinhaSessao): Contagem => ({
  id: s.id, tipo: s.tipo, status: s.status, descricao: s.descricao, filtro: s.filtro, abertaEm: s.aberta_em,
  abertaPor: pessoa(s.aberta_por) ?? s.descricao?.match(/aberta por (.+)$/i)?.[1] ?? null,
  finalizadaEm: s.confirmada_em,
  finalizadaPor: pessoa(s.confirmada_por) ?? s.justificativa?.match(/finalizada por ([^·]+)/i)?.[1]?.trim() ?? null,
  justificativa: s.justificativa, totalItens: s.total_itens ?? 0, itensContados: s.itens_contados ?? 0,
  itensDivergentes: s.status === 'confirmada' ? s.itens_divergentes : null, valorDivergencia: s.status === 'confirmada' ? num(s.valor_divergencia) : null,
})

export async function listarContagens(): Promise<Contagem[]> {
  if (isDemo()) return demo().contagens.map((c) => ({ ...c }))
  const rows = must(await supabase.from('inventario_sessoes')
    .select('id, tipo, status, descricao, filtro, aberta_em, aberta_por, confirmada_em, confirmada_por, justificativa, total_itens, itens_contados, itens_divergentes, valor_divergencia')
    .order('aberta_em', { ascending: false }).limit(60) as unknown as Res<LinhaSessao[]>)
  return rows.map(deSessao)
}

type LinhaItemCont = { insumo_id: string; estoque_teorico: number | string; qtd_contada: number | string | null; recontagem: number | string | null; fator: number | string | null; custo_unitario: number | string | null; contado_em: string | null; contado_por: string | null }
export async function itensDaContagem(sessaoId: string): Promise<ItemContagem[]> {
  if (isDemo()) return (demo().itensContagem.get(sessaoId) ?? []).map((i) => ({ ...i }))
  const rows = await todas<LinhaItemCont>((a, b) => supabase.from('inventario_itens')
    .select('insumo_id, estoque_teorico, qtd_contada, recontagem, fator, custo_unitario, contado_em, contado_por')
    .eq('sessao_id', sessaoId).order('id').range(a, b))
  return rows.map((r) => ({
    insumoId: r.insumo_id, teorico: Number(r.estoque_teorico ?? 0), contado: num(r.recontagem) ?? num(r.qtd_contada),
    fator: num(r.fator) ?? 1, custo: num(r.custo_unitario) ?? 0, contadoEm: r.contado_em, contadoPor: r.contado_por,
  }))
}

export type NovaContagem = { escopo: 'tudo' | 'categoria'; categoriaId: string | null; categoriaNome: string | null; responsavel: string }

export async function abrirContagem(n: NovaContagem): Promise<string> {
  const desc = `${n.escopo === 'tudo' ? 'Contagem geral' : `Contagem: ${n.categoriaNome ?? 'categoria'}`} · aberta por ${n.responsavel.trim()}`.slice(0, 200)
  if (isDemo()) {
    const d = demo()
    if (d.contagens.some((c) => c.status === 'aberta')) throw new Error('Já existe uma contagem aberta. Termine ou cancele antes de começar outra.')
    const id = novoId('dcont')
    const itens = d.itens.filter((i) => n.escopo === 'tudo' || i.categoriaId === n.categoriaId)
    if (!itens.length) throw new Error('Nenhum insumo nesta categoria.')
    d.itensContagem.set(id, itens.map((i) => ({ insumoId: i.id, teorico: i.saldo ?? 0, contado: null, fator: i.fator ?? 1, custo: i.custoUso ?? 0, contadoEm: null, contadoPor: null })))
    d.contagens.unshift({ id, tipo: n.escopo === 'tudo' ? 'GERAL' : 'CATEGORIA', status: 'aberta', descricao: desc, filtro: n.categoriaId, abertaEm: new Date().toISOString(), abertaPor: n.responsavel.trim(), finalizadaEm: null, finalizadaPor: null, justificativa: null, totalItens: itens.length, itensContados: 0, itensDivergentes: null, valorDivergencia: null })
    return id
  }
  const { data, error } = await supabase.rpc('fn_abrir_inventario', { p_tipo: n.escopo === 'tudo' ? 'GERAL' : 'CATEGORIA', p_desc: desc, p_filtro: n.escopo === 'tudo' ? undefined : n.categoriaId ?? undefined })
  if (error) throw new Error(traduzir(error.message))
  return data as string
}

export async function cancelarContagem(sessaoId: string): Promise<void> {
  if (isDemo()) {
    const c = demo().contagens.find((x) => x.id === sessaoId)
    if (c) c.status = 'cancelada'
    return
  }
  must(await supabase.from('inventario_sessoes').update({ status: 'cancelada' }).eq('id', sessaoId).eq('status', 'aberta').select('id'))
}

/** Resultado de gravação: `antigo` = banco sem a migração (gravou pelo caminho antigo). */
export type ModoGravacao = 'novo' | 'antigo' | 'demo'

/** Resultado de registrarContagem: `gravados` = itens que o banco gravou (null = não sabe, caminho antigo). */
export type Gravacao = { modo: ModoGravacao; gravados: number | null }

/**
 * Grava as quantidades contadas (unidade de compra). quantidade null = apagar a contagem do item.
 * Item que não estava na lista da contagem (insumo novo ou criado depois de abrir) entra ao gravar,
 * se tiver quantidade (migração 20261222090000; sem ela o banco ignora e `gravados` sai menor).
 */
export async function registrarContagem(sessaoId: string, itens: { insumoId: string; quantidade: number | null }[], responsavel: string): Promise<Gravacao> {
  if (!itens.length) return { modo: isDemo() ? 'demo' : 'novo', gravados: 0 }
  if (isDemo()) {
    const d = demo()
    const lista = d.itensContagem.get(sessaoId) ?? []
    if (!d.itensContagem.has(sessaoId)) d.itensContagem.set(sessaoId, lista)
    const porId = new Map(d.itens.map((i) => [i.id, i]))
    const agora = new Date().toISOString()
    let gravados = 0
    for (const it of itens) {
      let alvo = lista.find((l) => l.insumoId === it.insumoId)
      if (!alvo) {
        const ins = porId.get(it.insumoId)
        if (it.quantidade == null || !ins) continue
        alvo = { insumoId: ins.id, teorico: ins.saldo ?? 0, contado: null, fator: ins.fator ?? 1, custo: ins.custoUso ?? 0, contadoEm: null, contadoPor: null }
        lista.push(alvo)
      }
      alvo.contado = it.quantidade
      alvo.teorico = it.quantidade == null ? alvo.teorico : porId.get(it.insumoId)?.saldo ?? 0
      alvo.contadoEm = it.quantidade == null ? null : agora
      alvo.contadoPor = it.quantidade == null ? null : responsavel.trim() || null
      gravados++
    }
    const c = d.contagens.find((x) => x.id === sessaoId)
    if (c) { c.itensContados = lista.filter((l) => l.contado != null).length; c.totalItens = lista.length }
    return { modo: 'demo', gravados }
  }
  const { data, error } = await supabase.rpc('fn_contagem_registrar', { p_sessao: sessaoId, p_itens: itens.map((i) => ({ insumo_id: i.insumoId, quantidade: i.quantidade })), p_responsavel: responsavel.trim() || undefined })
  if (!error) return { modo: 'novo', gravados: num(data) }
  if (!faltaFuncao(error)) throw new Error(traduzir(error.message))

  // Caminho antigo (sem a migração): grava direto, com o saldo do sistema deste momento.
  const sessao = must(await supabase.from('inventario_sessoes').select('status').eq('id', sessaoId).single() as unknown as Res<{ status: string }>)
  if (sessao.status !== 'aberta') throw new Error('Esta contagem já foi finalizada ou cancelada.')
  const ids = itens.map((i) => i.insumoId)
  const ins = must(await supabase.from('insumos').select('id, estoque_atual, custo_unitario, fator_conversao, ativo').in('id', ids))
  const porId = new Map(ins.map((i) => [i.id, i]))
  const agora = new Date().toISOString()
  for (let k = 0; k < itens.length; k += 10) {
    await Promise.all(itens.slice(k, k + 10).map(async (it) => {
      const i = porId.get(it.insumoId)
      const dados = it.quantidade == null
        ? { qtd_contada: null, contado_em: null, contado_por: null }
        : { qtd_contada: it.quantidade, recontagem: null, contado_em: agora, contado_por: responsavel.trim() || null, estoque_teorico: num(i?.estoque_atual) ?? 0, custo_unitario: num(i?.custo_unitario) ?? 0, fator: num(i?.fator_conversao) || 1 }
      const feitos = must(await supabase.from('inventario_itens').update(dados).eq('sessao_id', sessaoId).eq('insumo_id', it.insumoId).select('id'))
      // Fora da lista da contagem: entra agora (só com quantidade e insumo ativo).
      if (!feitos.length && it.quantidade != null && i && i.ativo !== false) {
        must(await supabase.from('inventario_itens').insert({ ...dados, estoque_teorico: num(i.estoque_atual) ?? 0, sessao_id: sessaoId, insumo_id: it.insumoId }).select('id'))
      }
    }))
  }
  const { count } = await supabase.from('inventario_itens').select('id', { count: 'exact', head: true }).eq('sessao_id', sessaoId).not('qtd_contada', 'is', null)
  if (count != null) await supabase.from('inventario_sessoes').update({ itens_contados: count }).eq('id', sessaoId)
  return { modo: 'antigo', gravados: null }
}

export type Finalizacao = { itensContados: number; itensDivergentes: number; modo: ModoGravacao }

export async function finalizarContagem(sessaoId: string, responsavel: string, observacao: string): Promise<Finalizacao> {
  const quem = responsavel.trim()
  const obs = observacao.trim()
  if (isDemo()) {
    const d = demo()
    const c = d.contagens.find((x) => x.id === sessaoId)
    if (!c || c.status !== 'aberta') throw new Error('Esta contagem já foi finalizada ou cancelada.')
    const lista = d.itensContagem.get(sessaoId) ?? []
    const contados = lista.filter((l) => l.contado != null)
    if (!contados.length) throw new Error('Nenhum item foi contado.')
    const agora = new Date().toISOString()
    let div = 0, abs = 0
    for (const l of contados) {
      const dv = divergencia(l)!
      if (dv.diferenca === 0) continue
      div++; abs += Math.abs(dv.valor ?? 0)
      const it = d.itens.find((i) => i.id === l.insumoId)
      if (it) it.saldo = (it.saldo ?? 0) + dv.diferenca
      d.movimentos.push({ insumoId: l.insumoId, tipo: 'ajuste_inventario', quantidade: dv.diferenca, valor: dv.valor, custoMomento: l.custo, referenciaTipo: 'inventario', em: agora })
    }
    Object.assign(c, { status: 'confirmada', finalizadaEm: agora, finalizadaPor: quem || null, justificativa: `contagem${obs ? `: ${obs}` : ''}`, itensContados: contados.length, itensDivergentes: div, valorDivergencia: abs })
    return { itensContados: contados.length, itensDivergentes: div, modo: 'demo' }
  }
  const { data, error } = await supabase.rpc('fn_contagem_finalizar', { p_sessao: sessaoId, p_responsavel: quem || undefined, p_observacao: obs || undefined })
  if (!error) {
    const r = data as { itens_contados: number; itens_divergentes: number }
    return { itensContados: r.itens_contados, itensDivergentes: r.itens_divergentes, modo: 'novo' }
  }
  if (!faltaFuncao(error)) throw new Error(traduzir(error.message))
  // Caminho antigo: fn_confirmar_inventario (exige justificativa; o "quem" vai no texto).
  const just = `contagem · finalizada por ${quem || 'não informado'}${obs ? ` · ${obs}` : ''}`.slice(0, 300)
  const r2 = await supabase.rpc('fn_confirmar_inventario', { p_sessao: sessaoId, p_justificativa: just })
  if (r2.error) throw new Error(traduzir(r2.error.message))
  const linha = (Array.isArray(r2.data) ? r2.data[0] : r2.data) as { itens_ajustados?: number } | null
  return { itensContados: NaN, itensDivergentes: linha?.itens_ajustados ?? NaN, modo: 'antigo' }
}

/** Foto de uma contagem finalizada (para o CMV real): só itens contados. */
export async function fotoDaContagem(c: Contagem) {
  const itens = await itensDaContagem(c.id)
  return {
    em: c.finalizadaEm ?? c.abertaEm,
    itens: new Map(itens.filter((i) => i.contado != null).map((i) => [i.insumoId, { qtd: i.contado!, fator: i.fator, custo: i.custo }])),
  }
}

// ───────────── Perdas ─────────────

export type BasePerdas = { disponivel: boolean; perdas: Perda[]; produtos: ProdutoSimples[]; fichas: LinhaFicha[] }

type LinhaPerda = { id: string; ocorrida_em: string; tipo_item: 'insumo' | 'produto'; insumo_id: string | null; produto_id: string | null; quantidade: number | string; unidade: string; motivo: MotivoPerda; observacao: string | null; registrado_por: string | null; valor_custo: number | string | null; itens_sem_custo: number | null; estornada_em: string | null }

export async function carregarPerdas(desde: string): Promise<BasePerdas> {
  if (isDemo()) {
    const d = demo()
    return { disponivel: true, perdas: d.perdas.filter((p) => p.em.slice(0, 10) >= desde).map((p) => ({ ...p })), produtos: d.produtos, fichas: d.fichas }
  }
  const [per, prods, cats, fichas] = await Promise.all([
    supabase.from('estoque_perdas').select('id, ocorrida_em, tipo_item, insumo_id, produto_id, quantidade, unidade, motivo, observacao, registrado_por, valor_custo, itens_sem_custo, estornada_em')
      .gte('ocorrida_em', new Date(`${desde}T00:00:00`).toISOString()).order('ocorrida_em', { ascending: false }).limit(1000),
    supabase.from('produtos').select('id, nome, categoria_id, ativo').order('nome'),
    supabase.from('categorias_produto').select('id, nome'),
    todas((a, b) => supabase.from('fichas_tecnicas').select('produto_id, insumo_id, produto_componente_id, quantidade').order('id').range(a, b)),
  ])
  const nomeCat = new Map(must(cats).map((c) => [c.id, c.nome]))
  const produtos = must(prods).filter((p) => p.ativo !== false).map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria_id ? nomeCat.get(p.categoria_id) ?? null : null }))
  const linhas: LinhaFicha[] = fichas.map((f) => ({ produtoId: f.produto_id, insumoId: f.insumo_id, componenteId: f.produto_componente_id, quantidade: Number(f.quantidade) }))
  if (faltaTabela(per.error)) return { disponivel: false, perdas: [], produtos, fichas: linhas }
  const rows = must(per as unknown as Res<LinhaPerda[]>)
  return {
    disponivel: true, produtos, fichas: linhas,
    perdas: rows.map((r) => ({
      id: r.id, em: r.ocorrida_em, tipoItem: r.tipo_item, insumoId: r.insumo_id, produtoId: r.produto_id, quantidade: Number(r.quantidade), unidade: r.unidade,
      motivo: r.motivo, observacao: r.observacao, registradoPor: r.registrado_por, valor: num(r.valor_custo), itensSemCusto: r.itens_sem_custo ?? 0, estornada: !!r.estornada_em,
    })),
  }
}

export type NovaPerda = { tipo: 'insumo' | 'produto'; itemId: string; quantidadeUso: number; motivo: MotivoPerda; observacao: string; responsavel: string }

export async function registrarPerda(p: NovaPerda): Promise<void> {
  if (!(p.quantidadeUso > 0)) throw new Error('Informe a quantidade.')
  if (isDemo()) {
    const d = demo()
    const qtds = p.tipo === 'produto' ? explodirProduto(p.itemId, p.quantidadeUso, d.fichas) : { insumos: new Map([[p.itemId, p.quantidadeUso]]), ciclo: false, semFicha: false }
    if (p.tipo === 'produto' && qtds.semFicha) throw new Error('Este produto não tem ficha técnica: não dá para saber o que foi perdido. Registre os insumos.')
    const em = new Date().toISOString()
    const id = novoId('dperda')
    let valor = 0, sem = 0
    for (const [ins, q] of qtds.insumos) {
      const it = d.itens.find((i) => i.id === ins)
      const c = it?.custoUso ?? null
      if (c == null) sem++; else valor += q * c
      if (it) it.saldo = (it.saldo ?? 0) - q / (it.fator ?? 1)
      d.movimentos.push({ insumoId: ins, tipo: 'saida_perda', quantidade: -q, valor: c != null ? q * c : null, custoMomento: c ?? 0, referenciaTipo: 'perda', em })
    }
    const unidade = p.tipo === 'produto' ? 'un' : d.itens.find((i) => i.id === p.itemId)?.unidadeUso ?? 'un'
    d.perdas.unshift({ id, em, tipoItem: p.tipo, insumoId: p.tipo === 'insumo' ? p.itemId : null, produtoId: p.tipo === 'produto' ? p.itemId : null, quantidade: p.quantidadeUso, unidade, motivo: p.motivo, observacao: p.observacao.trim() || null, registradoPor: p.responsavel.trim() || null, valor, itensSemCusto: sem, estornada: false })
    return
  }
  const { error } = await supabase.rpc('fn_registrar_perda', { p_tipo: p.tipo, p_item: p.itemId, p_quantidade: p.quantidadeUso, p_motivo: p.motivo, p_observacao: p.observacao.trim() || undefined, p_responsavel: p.responsavel.trim() || undefined })
  if (error) throw new Error(faltaFuncao(error) ? 'O banco ainda não tem o registro de perdas (falta aplicar a atualização do estoque).' : traduzir(error.message))
}

export async function estornarPerda(id: string, motivo: string): Promise<void> {
  if (isDemo()) {
    const d = demo()
    const p = d.perdas.find((x) => x.id === id)
    if (!p || p.estornada) throw new Error('Perda não encontrada ou já estornada.')
    p.estornada = true
    const qtds = p.produtoId ? explodirProduto(p.produtoId, p.quantidade, d.fichas).insumos : new Map([[p.insumoId!, p.quantidade]])
    const em = new Date().toISOString()
    for (const [ins, q] of qtds) {
      const it = d.itens.find((i) => i.id === ins)
      const c = it?.custoUso ?? null
      if (it) it.saldo = (it.saldo ?? 0) + q / (it.fator ?? 1)
      d.movimentos.push({ insumoId: ins, tipo: 'saida_perda', quantidade: q, valor: c != null ? -q * c : null, custoMomento: c ?? 0, referenciaTipo: 'perda_estorno', em })
    }
    return
  }
  const { error } = await supabase.rpc('fn_estornar_perda', { p_perda: id, p_motivo: motivo })
  if (error) throw new Error(traduzir(error.message))
}

// ───────────── Entrada rápida (sem nota fiscal) ─────────────
// Precisa da migração 20261222060000 (tabela entradas_rapidas + fn_entrada_rapida). Sem ela, a tela avisa.

export type FornecedorSimples = { id: string; nome: string }
export type EntradaFeita = {
  id: string; em: string; fornecedor: string | null; observacao: string | null; responsavel: string | null
  itens: number; itensSemValor: number; valor: number
}
export type BaseEntrada = { disponivel: boolean; fornecedores: FornecedorSimples[]; recentes: EntradaFeita[] }

const FORN_DEMO: FornecedorSimples[] = [
  { id: 'df-atacado', nome: 'Atacado Bom Preço (exemplo)' },
  { id: 'df-mercado', nome: 'Mercado da Esquina (exemplo)' },
  { id: 'df-hortifruti', nome: 'Hortifrúti Central (exemplo)' },
]
const entradasDemo: EntradaFeita[] = []
const lotesDemo = new Set<string>()

export async function carregarEntradaRapida(): Promise<BaseEntrada> {
  if (isDemo()) return { disponivel: true, fornecedores: FORN_DEMO, recentes: entradasDemo.map((e) => ({ ...e })) }
  const [forn, ent] = await Promise.all([
    supabase.from('fornecedores').select('id, nome, ativo').order('nome').limit(2000),
    supabase.from('entradas_rapidas').select('id, criada_em, fornecedor, observacao, responsavel, itens, itens_sem_valor, valor_total')
      .order('criada_em', { ascending: false }).limit(15),
  ])
  const fornecedores = must(forn).filter((f) => f.ativo !== false).map((f) => ({ id: f.id, nome: f.nome }))
  if (faltaTabela(ent.error)) return { disponivel: false, fornecedores, recentes: [] }
  return {
    disponivel: true, fornecedores,
    recentes: must(ent).map((e) => ({
      id: e.id, em: e.criada_em, fornecedor: e.fornecedor, observacao: e.observacao, responsavel: e.responsavel,
      itens: e.itens, itensSemValor: e.itens_sem_valor, valor: Number(e.valor_total),
    })),
  }
}

export type NovaEntrada = {
  lote: string
  itens: { insumo_id: string; quantidade: number; valor_total: number | null }[]
  fornecedorId: string | null
  fornecedor: string
  observacao: string
  responsavel: string
}
export type ResultadoEntrada = { repetida: boolean; itens: number; itensSemValor: number; valor: number }

export class EntradaIndisponivel extends Error {}

export async function darEntradaRapida(e: NovaEntrada): Promise<ResultadoEntrada> {
  if (!e.itens.length) throw new Error('Nenhum item para dar entrada.')
  if (isDemo()) {
    if (lotesDemo.has(e.lote)) {
      const ant = entradasDemo.find((x) => x.id === e.lote)!
      return { repetida: true, itens: ant.itens, itensSemValor: ant.itensSemValor, valor: ant.valor }
    }
    const d = demo()
    const agora = new Date().toISOString()
    let total = 0, sem = 0
    for (const it of e.itens) {
      if (!(it.quantidade > 0)) throw new Error('Quantidade inválida.')
      const ins = d.itens.find((i) => i.id === it.insumo_id)
      if (!ins) throw new Error('Insumo não encontrado.')
      const valor = it.valor_total && it.valor_total > 0 ? it.valor_total : null
      const novo = custoMedio(ins, it.quantidade, valor)
      ins.saldo = (ins.saldo ?? 0) + it.quantidade
      if (novo != null) ins.custoUso = novo
      const vu = valor != null ? valor / (it.quantidade * (ins.fator ?? 1)) : null
      d.movimentos.push({ insumoId: ins.id, tipo: 'entrada', quantidade: it.quantidade, valor, custoMomento: vu ?? ins.custoUso, referenciaTipo: 'entrada_rapida', em: agora })
      if (valor == null) sem++; else total += valor
    }
    lotesDemo.add(e.lote)
    const feita: EntradaFeita = {
      id: e.lote, em: agora, fornecedor: e.fornecedor.trim() || null, observacao: e.observacao.trim() || null, responsavel: e.responsavel.trim() || null,
      itens: e.itens.length, itensSemValor: sem, valor: Math.round(total * 100) / 100,
    }
    entradasDemo.unshift(feita)
    return { repetida: false, itens: feita.itens, itensSemValor: sem, valor: feita.valor }
  }
  const { data, error } = await supabase.rpc('fn_entrada_rapida', {
    p_lote: e.lote, p_itens: e.itens,
    p_fornecedor: e.fornecedor.trim() || undefined, p_fornecedor_id: e.fornecedorId ?? undefined,
    p_observacao: e.observacao.trim() || undefined, p_responsavel: e.responsavel.trim() || undefined,
  })
  if (faltaFuncao(error)) throw new EntradaIndisponivel('O banco ainda não tem a entrada rápida (falta aplicar a migração 20261222060000). Nada foi lançado.')
  if (error) throw new Error(traduzir(error.message))
  const r = data as { repetida: boolean; itens: number; itens_sem_valor: number; valor_total: number }
  return { repetida: !!r.repetida, itens: r.itens, itensSemValor: r.itens_sem_valor, valor: Number(r.valor_total) }
}

// ───────────── Produção de sub-receita em lote ─────────────
// Precisa da migração 20261228120000 (tabelas producao_* + fn_registrar_producao). Sem ela, a tela avisa.

export type BaseProducao = { disponivel: boolean; subReceitas: SubReceita[]; producoes: Producao[] }
export type NovaProducao = {
  lote: string
  subReceitaId: string
  lotes: number
  /** Rendimento real em unidade de USO (null = usa o esperado). */
  rendimentoRealUso: number | null
  responsavel: string
  observacao: string
}
export type ResultadoProducao = {
  repetida: boolean
  itens: number
  itensSemCusto: number
  creditadoUso: number
  custoTotal: number | null
  custoUnitUso: number | null
}

export class ProducaoIndisponivel extends Error {}

type LinhaProd = {
  id: string; criada_em: string; subreceita_id: string; subreceita_nome: string
  insumo_produzido_id: string; insumo_produzido_nome: string | null; unidade_produzido: string | null
  lotes: number | string; rendimento_esperado_uso: number | string; rendimento_real_uso: number | string | null
  creditado_uso: number | string; custo_total: number | string | null; custo_unit_uso: number | string | null
  itens: number | null; itens_sem_custo: number | null; responsavel: string | null; observacao: string | null
}

const deProducao = (p: LinhaProd): Producao => ({
  id: p.id, em: p.criada_em, subReceitaId: p.subreceita_id, subReceitaNome: p.subreceita_nome,
  insumoProduzidoId: p.insumo_produzido_id, insumoProduzidoNome: p.insumo_produzido_nome, unidadeProduzido: p.unidade_produzido ?? 'g',
  lotes: Number(p.lotes), rendimentoEsperadoUso: Number(p.rendimento_esperado_uso), rendimentoRealUso: num(p.rendimento_real_uso),
  creditadoUso: Number(p.creditado_uso), custoTotal: num(p.custo_total), custoUnitUso: num(p.custo_unit_uso),
  itens: p.itens ?? 0, itensSemCusto: p.itens_sem_custo ?? 0, responsavel: p.responsavel, observacao: p.observacao,
})

export async function carregarProducao(): Promise<BaseProducao> {
  if (isDemo()) {
    const d = demo()
    return { disponivel: true, subReceitas: d.subReceitas.map((s) => ({ ...s, insumos: s.insumos.map((i) => ({ ...i })) })), producoes: d.producoes.map((p) => ({ ...p })) }
  }
  const [subs, linhas, prods] = await Promise.all([
    supabase.from('producao_subreceitas').select('id, nome, insumo_produzido_id, rendimento_uso, ativo, observacao').order('nome'),
    todas<{ subreceita_id: string; insumo_id: string; quantidade_uso: number | string }>((a, b) =>
      supabase.from('producao_subreceita_insumos').select('subreceita_id, insumo_id, quantidade_uso').order('id').range(a, b)),
    supabase.from('v_producoes').select('id, criada_em, subreceita_id, subreceita_nome, insumo_produzido_id, insumo_produzido_nome, unidade_produzido, lotes, rendimento_esperado_uso, rendimento_real_uso, creditado_uso, custo_total, custo_unit_uso, itens, itens_sem_custo, responsavel, observacao')
      .order('criada_em', { ascending: false }).limit(30),
  ])
  if (faltaTabela(subs.error)) return { disponivel: false, subReceitas: [], producoes: [] }
  const porSub = new Map<string, InsumoLote[]>()
  for (const l of linhas) porSub.set(l.subreceita_id, [...(porSub.get(l.subreceita_id) ?? []), { insumoId: l.insumo_id, quantidadeUso: Number(l.quantidade_uso) }])
  const subReceitas: SubReceita[] = must(subs as unknown as Res<{ id: string; nome: string; insumo_produzido_id: string; rendimento_uso: number | string; ativo: boolean; observacao: string | null }[]>)
    .map((s) => ({ id: s.id, nome: s.nome, insumoProduzidoId: s.insumo_produzido_id, rendimentoUso: Number(s.rendimento_uso), ativo: s.ativo !== false, observacao: s.observacao, insumos: porSub.get(s.id) ?? [] }))
  const producoes = faltaTabela(prods.error) ? [] : must(prods as unknown as Res<LinhaProd[]>).map(deProducao)
  return { disponivel: true, subReceitas, producoes }
}

export async function registrarProducao(p: NovaProducao): Promise<ResultadoProducao> {
  if (!(p.lotes > 0)) throw new Error('Informe quantos lotes foram batidos.')
  if (p.rendimentoRealUso != null && !(p.rendimentoRealUso > 0)) throw new Error('Rendimento real inválido.')
  if (isDemo()) {
    const d = demo()
    const ja = d.producoes.find((x) => x.id === p.lote)
    if (ja) return { repetida: true, itens: ja.itens, itensSemCusto: ja.itensSemCusto, creditadoUso: ja.creditadoUso, custoTotal: ja.custoTotal, custoUnitUso: ja.custoUnitUso }
    const sub = d.subReceitas.find((s) => s.id === p.subReceitaId)
    if (!sub) throw new Error('Receita de produção não encontrada.')
    if (!sub.ativo) throw new Error('Esta receita de produção está inativa.')
    const porId = new Map(d.itens.map((i) => [i.id, i]))
    const em = new Date().toISOString()
    let custo = 0, sem = 0, n = 0
    for (const li of sub.insumos) {
      const it = porId.get(li.insumoId)
      if (!it) continue
      n++
      const qtdUso = li.quantidadeUso * p.lotes
      const c = it.custoUso
      if (c == null) sem++; else custo += qtdUso * c
      it.saldo = (it.saldo ?? 0) - qtdUso / (it.fator ?? 1)
      d.movimentos.push({ insumoId: it.id, tipo: 'saida_producao', quantidade: -qtdUso, valor: c != null ? qtdUso * c : null, custoMomento: c ?? 0, referenciaTipo: 'producao', em })
    }
    if (!n) throw new Error('Esta receita não tem insumos de entrada.')
    const esperado = sub.rendimentoUso * p.lotes
    const creditado = p.rendimentoRealUso ?? esperado
    const custoUnit = sem === 0 && creditado > 0 ? custo / creditado : null
    const prodIns = porId.get(sub.insumoProduzidoId)
    if (prodIns) {
      if (custoUnit != null) {
        const saldoUso = Math.max(0, prodIns.saldo ?? 0) * (prodIns.fator ?? 1)
        const cur = prodIns.custoUso ?? 0
        prodIns.custoUso = saldoUso > 0 && cur > 0 ? (saldoUso * cur + creditado * custoUnit) / (saldoUso + creditado) : custoUnit
      }
      prodIns.saldo = (prodIns.saldo ?? 0) + creditado / (prodIns.fator ?? 1)
      d.movimentos.push({ insumoId: prodIns.id, tipo: 'entrada_producao', quantidade: creditado / (prodIns.fator ?? 1), valor: sem === 0 ? custo : null, custoMomento: custoUnit, referenciaTipo: 'producao', em })
    }
    const custoTotal = sem === 0 ? Math.round(custo * 100) / 100 : null
    d.producoes.unshift({
      id: p.lote, em, subReceitaId: sub.id, subReceitaNome: sub.nome, insumoProduzidoId: sub.insumoProduzidoId,
      insumoProduzidoNome: prodIns?.nome ?? null, unidadeProduzido: prodIns?.unidadeUso ?? 'g', lotes: p.lotes,
      rendimentoEsperadoUso: esperado, rendimentoRealUso: p.rendimentoRealUso, creditadoUso: creditado,
      custoTotal, custoUnitUso: custoUnit, itens: n, itensSemCusto: sem,
      responsavel: p.responsavel.trim() || null, observacao: p.observacao.trim() || null,
    })
    return { repetida: false, itens: n, itensSemCusto: sem, creditadoUso: creditado, custoTotal, custoUnitUso: custoUnit }
  }
  const { data, error } = await supabase.rpc('fn_registrar_producao', {
    p_lote: p.lote, p_subreceita: p.subReceitaId, p_qtd_lotes: p.lotes,
    p_rendimento_real: p.rendimentoRealUso ?? undefined,
    p_responsavel: p.responsavel.trim() || undefined, p_obs: p.observacao.trim() || undefined,
  })
  if (faltaFuncao(error)) throw new ProducaoIndisponivel('O banco ainda não tem a produção de lote (falta aplicar a migração 20261228120000). Nada foi lançado.')
  if (error) throw new Error(traduzir(error.message))
  const r = data as { repetida: boolean; itens: number; itens_sem_custo: number; creditado_uso: number; custo_total: number | null; custo_unit_uso: number | null }
  return { repetida: !!r.repetida, itens: r.itens, itensSemCusto: r.itens_sem_custo, creditadoUso: Number(r.creditado_uso), custoTotal: num(r.custo_total), custoUnitUso: num(r.custo_unit_uso) }
}

// ───────────── Mensagens ─────────────

function traduzir(m: string): string {
  if (/acesso negado|permission denied|42501/i.test(m)) return 'Seu usuário não tem permissão para isso.'
  if (/Ja existe sessao de inventario aberta/i.test(m)) return 'Já existe uma contagem aberta. Termine ou cancele antes de começar outra.'
  if (/Sessao nao esta aberta/i.test(m)) return 'Esta contagem já foi finalizada ou cancelada.'
  if (/aguardando recontagem/i.test(m)) return 'Há itens marcados para recontagem. Conte de novo antes de finalizar.'
  return m
}
