// Leitura do módulo CMV. Única gravação: editar a ficha técnica (fichas_tecnicas) e
// publicar uma nova versão com fn_publicar_versao_ficha. No modo demonstração tudo fica em memória.
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { criarDemoCmv } from './demo'
import type { BaseCmv, Insumo, LinhaFicha, Produto, VersaoFicha } from './tipos'

let demoBase: BaseCmv | null = null
const demo = () => (demoBase ??= criarDemoCmv())
let seq = 0

const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
/** Texto da fonte do preço indica estimativa? (padrão usado nos registros: "ESTIMATIVA: ...") */
export const fonteEhEstimativa = (fonte: string | null | undefined) => !!fonte && /estimativ|estimad/i.test(fonte)

/** Lê todas as linhas em páginas de 1000 (limite padrão da API). */
async function todas<T>(q: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += 1000) {
    const rows = must(await q(de, de + 999))
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

export async function carregarBase(): Promise<BaseCmv> {
  if (isDemo()) {
    const d = demo()
    return { ...d, produtos: [...d.produtos], insumos: d.insumos.map((i) => ({ ...i })), fichas: d.fichas.map((f) => ({ ...f })), versoes: [...d.versoes], desatualizadas: new Set(d.desatualizadas) }
  }
  const [prods, catsProd, ins, catsIns, fichas, versoes, prem, desat, hist] = await Promise.all([
    supabase.from('produtos').select('id, nome, categoria_id, preco_venda, preco_direto, preco_ifood, ativo').order('nome'),
    supabase.from('categorias_produto').select('id, nome'),
    supabase.from('insumos').select('id, nome, categoria_id, unidade_uso, unidade_compra, fator_conversao, custo_unitario, ativo, updated_at').order('nome'),
    supabase.from('categorias_insumo').select('id, nome'),
    todas((a, b) => supabase.from('fichas_tecnicas').select('id, produto_id, insumo_id, produto_componente_id, quantidade').order('id').range(a, b)),
    supabase.from('recipe_versions').select('produto_id, numero_versao, publicado_em, motivo').eq('status', 'publicada').is('vigente_ate', null),
    supabase.from('plano_premissas').select('chave, valor'),
    supabase.from('v_fichas_desatualizadas').select('produto_id'),
    // Bloqueada para operador: sem ela não dá para saber quais custos são estimativa.
    supabase.from('historico_precos').select('insumo_id, fonte, data_registro').order('data_registro', { ascending: false }).limit(5000),
  ])
  const nomeCatP = new Map(must(catsProd).map((c) => [c.id, c.nome]))
  const nomeCatI = new Map(must(catsIns).map((c) => [c.id, c.nome]))
  const historicoLido = !hist.error
  const ultimo = new Map<string, { fonte: string | null; data: string | null }>()
  for (const h of hist.data ?? []) if (h.insumo_id && !ultimo.has(h.insumo_id)) ultimo.set(h.insumo_id, { fonte: h.fonte, data: h.data_registro })

  const produtos: Produto[] = must(prods).map((p) => ({
    id: p.id, nome: p.nome, categoria: p.categoria_id ? nomeCatP.get(p.categoria_id) ?? null : null,
    precoVenda: num(p.preco_venda), precoDireto: num(p.preco_direto), precoIfood: num(p.preco_ifood), ativo: p.ativo !== false,
  }))
  const insumos: Insumo[] = must(ins).map((i) => {
    const u = ultimo.get(i.id)
    const custo = num(i.custo_unitario)
    return {
      id: i.id, nome: i.nome, categoria: i.categoria_id ? nomeCatI.get(i.categoria_id) ?? null : null,
      unidadeUso: i.unidade_uso ?? 'un', unidadeCompra: i.unidade_compra, fator: num(i.fator_conversao),
      custo: custo != null && custo > 0 ? custo : null,
      estimativa: fonteEhEstimativa(u?.fonte),
      fonteCusto: u?.fonte ?? null,
      atualizadoEm: u?.data ?? i.updated_at ?? null,
      atualizadoOrigem: u ? 'historico' : i.updated_at ? 'cadastro' : null,
      ativo: i.ativo !== false,
    }
  })
  const linhas: LinhaFicha[] = fichas.map((f) => ({ id: f.id, produtoId: f.produto_id, insumoId: f.insumo_id, componenteId: f.produto_componente_id, quantidade: Number(f.quantidade) }))
  const vs: VersaoFicha[] = must(versoes).map((v) => ({ produtoId: v.produto_id, numero: v.numero_versao, publicadaEm: v.publicado_em, motivo: v.motivo }))
  const premissas: Record<string, number | null> = {}
  for (const r of must(prem)) premissas[r.chave] = num(r.valor)
  return {
    demo: false, produtos, insumos, fichas: linhas, versoes: vs, premissas,
    desatualizadas: new Set((desat.data ?? []).map((d) => d.produto_id).filter((x): x is string => !!x)),
    historicoLido,
    fontes: ['produtos', 'insumos', 'fichas_tecnicas', 'recipe_versions', 'historico_precos', 'plano_premissas', 'v_fichas_desatualizadas'],
  }
}

export type LinhaEditada = { id: string | null; insumoId: string | null; componenteId: string | null; quantidade: number }

/**
 * Grava a ficha (insere, altera e remove linhas em fichas_tecnicas) e publica uma nova versão.
 * A versão guarda o custo de cada insumo naquele momento; pedidos novos passam a usar essa versão.
 */
export async function salvarFicha(produtoId: string, originais: LinhaFicha[], novas: LinhaEditada[], motivo: string): Promise<void> {
  if (!novas.length) throw new Error('A ficha precisa de pelo menos um ingrediente.')
  if (novas.some((l) => !(l.quantidade > 0))) throw new Error('Toda quantidade precisa ser maior que zero.')
  const manter = new Set(novas.map((l) => l.id).filter(Boolean))
  const remover = originais.filter((o) => !manter.has(o.id)).map((o) => o.id)
  const alterar = novas.filter((l) => l.id && originais.find((o) => o.id === l.id)?.quantidade !== l.quantidade)
  const inserir = novas.filter((l) => !l.id)

  if (isDemo()) {
    const d = demo()
    d.fichas = d.fichas.filter((f) => !remover.includes(f.id)).map((f) => {
      const a = alterar.find((x) => x.id === f.id)
      return a ? { ...f, quantidade: a.quantidade } : f
    })
    for (const l of inserir) d.fichas.push({ id: `df-novo-${++seq}`, produtoId, insumoId: l.insumoId, componenteId: l.componenteId, quantidade: l.quantidade })
    const atual = d.versoes.find((v) => v.produtoId === produtoId)
    d.versoes = [...d.versoes.filter((v) => v.produtoId !== produtoId), { produtoId, numero: (atual?.numero ?? 0) + 1, publicadaEm: new Date().toISOString(), motivo }]
    d.desatualizadas.delete(produtoId)
    return
  }
  if (remover.length) must(await supabase.from('fichas_tecnicas').delete().in('id', remover).select('id'))
  for (const l of alterar) must(await supabase.from('fichas_tecnicas').update({ quantidade: l.quantidade }).eq('id', l.id!).select('id'))
  if (inserir.length) {
    must(await supabase.from('fichas_tecnicas').insert(inserir.map((l) => ({ produto_id: produtoId, insumo_id: l.insumoId, produto_componente_id: l.componenteId, quantidade: l.quantidade }))).select('id'))
  }
  const { error } = await supabase.rpc('fn_publicar_versao_ficha', { p_produto: produtoId, p_motivo: motivo })
  if (error) throw new Error(`A ficha foi gravada, mas a nova versão não foi publicada: ${error.message}`)
}
