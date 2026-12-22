// Leitura do módulo CMV. Gravações: editar a ficha técnica (fichas_tecnicas) e publicar uma nova
// versão com fn_publicar_versao_ficha; e o cadastro de insumos (salvarInsumo, só gestor).
// No modo demonstração tudo fica em memória.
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

// ---------------------------------------------------------------------------
// Cadastro de insumo (gestor). Grava direto em insumos com o login do usuário (RLS);
// o gatilho gos_historico_* já registra a mudança no histórico.

export type CadastroInsumo = {
  id: string | null
  nome: string
  categoriaId: string | null
  unidadeCompra: string
  unidadeUso: string
  fator: number
  /** Em unidade de COMPRA. */
  estoqueAtual: number
  /** Em unidade de COMPRA. */
  estoqueMinimo: number
  /** Por unidade de USO. null = sem custo. */
  custo: number | null
  fornecedorId: string | null
  ativo: boolean
}
export type Opcao = { id: string; nome: string; ativo?: boolean }
export type DadosCadastro = { cadastro: CadastroInsumo; categorias: Opcao[]; fornecedores: Opcao[] }

const NOVO: CadastroInsumo = { id: null, nome: '', categoriaId: null, unidadeCompra: '', unidadeUso: 'un', fator: 1, estoqueAtual: 0, estoqueMinimo: 0, custo: null, fornecedorId: null, ativo: true }

// Extras do modo demonstração (o Insumo da tela não traz estoque nem fornecedor).
const demoExtra = new Map<string, { estoqueAtual: number; estoqueMinimo: number; fornecedorId: string | null }>([
  ['di-saco', { estoqueAtual: 2, estoqueMinimo: 1, fornecedorId: 'dfor-emb' }],
  ['di-pao', { estoqueAtual: 3, estoqueMinimo: 2, fornecedorId: 'dfor-pad' }],
  ['di-blend', { estoqueAtual: 4.5, estoqueMinimo: 5, fornecedorId: null }],
])
const DEMO_FORN: Opcao[] = [{ id: 'dfor-emb', nome: 'Embalagens Exemplo Ltda', ativo: true }, { id: 'dfor-pad', nome: 'Padaria Exemplo', ativo: true }]
const demoCatId = (nome: string) => `dcat-${nome.toLowerCase()}`

export async function carregarCadastro(id: string | null): Promise<DadosCadastro> {
  if (isDemo()) {
    const d = demo()
    const categorias = [...new Set(d.insumos.map((i) => i.categoria).filter((c): c is string => !!c))].sort().map((nome) => ({ id: demoCatId(nome), nome }))
    if (!id) return { cadastro: { ...NOVO }, categorias, fornecedores: DEMO_FORN }
    const i = d.insumos.find((x) => x.id === id)
    if (!i) throw new Error('Insumo não encontrado.')
    const ex = demoExtra.get(id) ?? { estoqueAtual: 0, estoqueMinimo: 0, fornecedorId: null }
    return {
      cadastro: { id, nome: i.nome, categoriaId: i.categoria ? demoCatId(i.categoria) : null, unidadeCompra: i.unidadeCompra ?? '', unidadeUso: i.unidadeUso, fator: i.fator ?? 1, custo: i.custo, ativo: i.ativo, ...ex },
      categorias, fornecedores: DEMO_FORN,
    }
  }
  const [cats, forns, row] = await Promise.all([
    supabase.from('categorias_insumo').select('id, nome').order('nome'),
    supabase.from('fornecedores').select('id, nome, ativo').order('nome').limit(2000),
    id ? supabase.from('insumos').select('id, nome, categoria_id, unidade_compra, unidade_uso, fator_conversao, estoque_atual, estoque_minimo, custo_unitario, fornecedor_principal_id, ativo').eq('id', id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  const categorias = must(cats).map((c) => ({ id: c.id, nome: c.nome }))
  const fornecedores = must(forns).map((f) => ({ id: f.id, nome: f.nome, ativo: f.ativo !== false }))
  if (!id) return { cadastro: { ...NOVO }, categorias, fornecedores }
  if (row.error) throw new Error(row.error.message)
  const r = row.data
  if (!r) throw new Error('Insumo não encontrado.')
  const custo = num(r.custo_unitario)
  return {
    cadastro: {
      id: r.id, nome: r.nome, categoriaId: r.categoria_id, unidadeCompra: r.unidade_compra ?? '', unidadeUso: r.unidade_uso ?? 'un',
      fator: num(r.fator_conversao) ?? 1, estoqueAtual: num(r.estoque_atual) ?? 0, estoqueMinimo: num(r.estoque_minimo) ?? 0,
      custo: custo != null && custo > 0 ? custo : null, fornecedorId: r.fornecedor_principal_id, ativo: r.ativo !== false,
    },
    categorias, fornecedores,
  }
}

/** Confere o formulário. Devolve a mensagem do primeiro problema, ou null. */
export function validarCadastro(c: CadastroInsumo): string | null {
  if (!c.nome.trim()) return 'Escreva o nome do insumo.'
  if (!c.unidadeCompra.trim()) return 'Informe a unidade de compra (como vem na nota: pct, cx, fd, kg…).'
  if (!c.unidadeUso.trim()) return 'Informe a unidade de uso (como vai na ficha técnica: g, ml ou un).'
  if (!(c.fator > 0)) return 'O fator de conversão precisa ser maior que zero.'
  if (!(c.estoqueMinimo >= 0)) return 'O estoque mínimo não pode ser negativo.'
  if (c.custo != null && !(c.custo >= 0)) return 'O custo não pode ser negativo.'
  return null
}

/**
 * Cria ou altera o insumo. `novoSaldo` é o estoque_atual a gravar quando o fator ou a unidade
 * de compra mudou (já convertido pela tela); a gravação só acontece se o saldo e o fator no banco
 * ainda forem os que a tela mostrou — senão pede para abrir de novo.
 */
export async function salvarInsumo(antes: CadastroInsumo | null, c: CadastroInsumo, novoSaldo: number | null): Promise<string> {
  const erro = validarCadastro(c)
  if (erro) throw new Error(erro)
  const custo = c.custo == null ? null : Math.round(c.custo * 10000) / 10000
  const campos = {
    nome: c.nome.trim(), categoria_id: c.categoriaId, unidade_compra: c.unidadeCompra.trim(), unidade_uso: c.unidadeUso.trim(),
    fator_conversao: c.fator, estoque_minimo: c.estoqueMinimo, fornecedor_principal_id: c.fornecedorId, ativo: c.ativo,
  }
  const mudouCusto = (antes?.custo ?? null) !== custo

  if (isDemo()) {
    const d = demo()
    const catNome = c.categoriaId ? c.categoriaId.replace(/^dcat-/, '') : null
    const categoria = catNome ? d.insumos.find((i) => i.categoria?.toLowerCase() === catNome)?.categoria ?? catNome : null
    const id = c.id ?? `di-novo-${++seq}`
    const base = d.insumos.find((i) => i.id === id)
    const novo = {
      ...(base ?? { estimativa: false, fonteCusto: null, atualizadoEm: null, atualizadoOrigem: null as Insumo['atualizadoOrigem'] }),
      id, nome: campos.nome, categoria, unidadeUso: campos.unidade_uso, unidadeCompra: campos.unidade_compra, fator: c.fator, custo, ativo: c.ativo,
      ...(mudouCusto ? { estimativa: false, fonteCusto: 'Ajuste manual no cadastro', atualizadoEm: new Date().toISOString(), atualizadoOrigem: 'historico' as const } : {}),
    }
    d.insumos = base ? d.insumos.map((i) => (i.id === id ? novo : i)) : [...d.insumos, novo]
    demoExtra.set(id, { estoqueAtual: novoSaldo ?? antes?.estoqueAtual ?? 0, estoqueMinimo: c.estoqueMinimo, fornecedorId: c.fornecedorId })
    return id
  }

  let id: string
  if (!antes || !c.id) {
    const r = must(await supabase.from('insumos').insert({ ...campos, custo_unitario: custo ?? 0 }).select('id'))
    if (!r[0]) throw new Error('O insumo não foi criado (sem permissão?).')
    id = r[0].id
  } else {
    id = c.id
    let q = supabase.from('insumos').update({
      ...campos,
      ...(mudouCusto ? { custo_unitario: custo ?? 0 } : {}),
      ...(novoSaldo != null ? { estoque_atual: novoSaldo } : {}),
      updated_at: new Date().toISOString(),
    }).eq('id', id)
    // Trava contra mudança no meio do caminho (uma entrada/baixa de estoque enquanto a tela estava aberta).
    if (novoSaldo != null) q = q.eq('estoque_atual', antes.estoqueAtual).eq('fator_conversao', antes.fator)
    const r = must(await q.select('id'))
    if (!r.length) {
      throw new Error(novoSaldo != null
        ? 'O estoque deste insumo mudou enquanto você editava (entrada ou baixa nova). Nada foi gravado: feche e abra o cadastro de novo para ver o saldo atual.'
        : 'Nada foi gravado: o insumo não foi encontrado ou seu acesso não permite alterar.')
    }
  }
  if (mudouCusto && custo != null && custo > 0) {
    const hoje = new Date()
    const ant = antes?.custo ?? null
    const h = await supabase.from('historico_precos').insert({
      insumo_id: id, preco_anterior: ant, preco_novo: custo,
      variacao_pct: ant ? Math.round((custo / ant - 1) * 10000) / 100 : null,
      fonte: 'Ajuste manual no cadastro (CMV → Insumos)',
      competencia: `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-01`,
    })
    if (h.error) throw new Error(`O cadastro foi gravado, mas o registro do novo custo no histórico de preços falhou: ${h.error.message}`)
  }
  return id
}
