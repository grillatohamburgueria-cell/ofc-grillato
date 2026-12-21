// Leitura e gravação do módulo Compras.
// - Modo demonstração: tudo fica na memória desta aba, nada vai para o banco.
// - Pedidos e recebimento usam tabelas novas (migração 20261221060000). Sem elas, a tela avisa e não grava.
// Gravações no banco (todas pedidas pelo gestor na tela, nunca automáticas):
//   nf_entrada_item (ligar item → insumo), depara_nf_insumo (lembrar a ligação para as próximas notas),
//   commit_nf_entrada (dar entrada da nota no estoque), contas_a_pagar.nf_entrada_id (ligar boleto ↔ nota),
//   fornecedores (contato), pedidos_compra / itens_pedido_compra, fn_registrar_recebimento.
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import type { TablesUpdate } from '../../lib/database.types'
import { must } from '../../lib/useAsync'
import { criarDemoCompras, type DemoCompras } from './demo'
import { converter, normalizar } from './regras'
import type { BaseCompras, Boleto, Fornecedor, InsumoC, ItemNota, ItemRecebido, NotaEntrada, Pedido, Recebimento, StatusPedido } from './tipos'


let memoria: DemoCompras | null = null
const demo = () => (memoria ??= criarDemoCompras())
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)
const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** Erro de tabela/função que ainda não existe no banco (migração não aplicada). */
export const faltaNoBanco = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883' || /does not exist|could not find the (table|function)/i.test(e.message ?? ''))
export class MigracaoPendente extends Error {
  constructor() { super('As tabelas de pedidos e recebimento ainda não existem no banco.') }
}

async function todas<T>(q: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += 1000) {
    const rows = must(await q(de, de + 999))
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

// ───────────── Base (fornecedores, insumos, notas, preços, boletos) ─────────────

export async function carregarBase(): Promise<BaseCompras> {
  if (isDemo()) {
    const { pedidos: _p, recebimentos: _r, ...b } = clone(demo())
    return b
  }
  const [forn, ins, cats, alerta, notas, itens, dp, bol, hist] = await Promise.all([
    supabase.from('fornecedores').select('id, nome, cnpj, contato, telefone, email, endereco, observacoes, ativo').order('nome').limit(2000),
    supabase.from('insumos').select('id, nome, categoria_id, unidade_uso, unidade_compra, fator_conversao, custo_unitario, estoque_atual, estoque_minimo, fornecedor_principal_id, ativo').order('nome'),
    supabase.from('categorias_insumo').select('id, nome'),
    supabase.from('v_estoque_alerta').select('id, consumo_diario'),
    // Sem xml_raw (pesado): só o que a tela usa.
    supabase.from('nf_entrada').select('id, chave_acesso, chave_gerada, fornecedor_id, numero_nf, data_emissao, valor_total, status, origem, created_at, confianca_extracao').order('data_emissao', { ascending: false }).limit(3000),
    todas((a, z) => supabase.from('nf_entrada_item').select('id, nf_entrada_id, num_item, ean, descricao_xml, unidade_xml, quantidade, valor_unitario, valor_total, insumo_id, depara_id, fator, qtd_convertida, status_match').order('id').range(a, z)),
    supabase.from('depara_nf_insumo').select('id, fornecedor_id, ean, descricao_norm, insumo_id, unidade_xml, fator_conversao_nf, ativo').eq('ativo', true).limit(5000),
    // Bloqueadas para operador (RLS): ficam null e a tela explica.
    supabase.from('contas_a_pagar').select('id, descricao, fornecedor_id, nf_entrada_id, valor, data_vencimento, data_emissao, status, origem, observacoes').neq('status', 'cancelado').order('data_vencimento').limit(3000),
    supabase.from('historico_precos').select('id, insumo_id, preco_anterior, preco_novo, variacao_pct, fonte, data_registro').order('data_registro').limit(5000),
  ])
  const nomeCat = new Map(must(cats).map((c) => [c.id, c.nome]))
  const consumo = new Map((alerta.data ?? []).map((a) => [a.id, num(a.consumo_diario)]))
  const insumos: InsumoC[] = must(ins).map((i) => {
    const custo = num(i.custo_unitario)
    const c = consumo.get(i.id)
    return {
      id: i.id, nome: i.nome, categoria: i.categoria_id ? nomeCat.get(i.categoria_id) ?? null : null,
      unidadeUso: i.unidade_uso ?? 'un', unidadeCompra: i.unidade_compra, fator: num(i.fator_conversao),
      custo: custo != null && custo > 0 ? custo : null, estoqueAtual: num(i.estoque_atual), estoqueMinimo: num(i.estoque_minimo),
      fornecedorPrincipalId: i.fornecedor_principal_id, consumoDiario: alerta.error ? null : c != null && c > 0 ? c : null, ativo: i.ativo !== false,
    }
  })
  return {
    demo: false,
    fornecedores: must(forn).map((f) => ({ ...f, ativo: f.ativo !== false })) as Fornecedor[],
    insumos,
    notas: must(notas).map((n): NotaEntrada => ({
      id: n.id, chave: n.chave_acesso, chaveGerada: !!n.chave_gerada, fornecedorId: n.fornecedor_id, numero: n.numero_nf, dataEmissao: n.data_emissao,
      valorTotal: num(n.valor_total), status: n.status ?? 'pendente', origem: n.origem, criadaEm: n.created_at, confianca: num(n.confianca_extracao),
    })),
    itens: itens.map((i): ItemNota => ({
      id: i.id, nfId: i.nf_entrada_id!, numItem: i.num_item, ean: i.ean, descricao: i.descricao_xml ?? '(sem descrição)', unidade: i.unidade_xml,
      quantidade: num(i.quantidade), valorUnitario: num(i.valor_unitario), valorTotal: num(i.valor_total), insumoId: i.insumo_id, deparaId: i.depara_id,
      fator: num(i.fator), qtdConvertida: num(i.qtd_convertida), statusMatch: i.status_match ?? 'pendente',
    })),
    depara: must(dp).map((d) => ({ id: d.id, fornecedorId: d.fornecedor_id, ean: d.ean, descricaoNorm: d.descricao_norm, insumoId: d.insumo_id, unidade: d.unidade_xml, fator: num(d.fator_conversao_nf) })),
    boletos: bol.error ? null : (bol.data ?? []).map((b): Boleto => ({
      id: b.id, descricao: b.descricao, fornecedorId: b.fornecedor_id, nfEntradaId: b.nf_entrada_id, valor: Number(b.valor), vencimento: b.data_vencimento,
      emissao: b.data_emissao, status: b.status ?? 'aberto', origem: b.origem, observacoes: b.observacoes,
    })),
    historico: hist.error ? null : (hist.data ?? []).filter((h) => h.insumo_id).map((h) => ({
      id: h.id, insumoId: h.insumo_id!, precoAnterior: num(h.preco_anterior), precoNovo: num(h.preco_novo), variacaoPct: num(h.variacao_pct), fonte: h.fonte, data: h.data_registro ?? '',
    })),
    fontes: ['fornecedores', 'insumos', 'v_estoque_alerta', 'nf_entrada', 'nf_entrada_item', 'depara_nf_insumo', 'contas_a_pagar', 'historico_precos'],
  }
}

// ───────────── Itens da nota → insumo ─────────────

/**
 * Liga um item da nota a um insumo, com o fator (quantas unidades de uso há em 1 unidade da nota).
 * Também grava o "de-para" do fornecedor (as próximas notas desse fornecedor já vêm ligadas)
 * e aplica a mesma ligação aos itens iguais de outras notas ainda pendentes. Devolve quantos outros itens foram ligados.
 */
export async function ligarItem(base: BaseCompras, item: ItemNota, insumoId: string, fator: number): Promise<number> {
  if (!(fator > 0)) throw new Error('O fator de conversão precisa ser maior que zero.')
  const nota = base.notas.find((n) => n.id === item.nfId)
  const fornecedorId = nota?.fornecedorId ?? null
  const norm = normalizar(item.descricao)
  const iguais = base.itens.filter((o) => o.id !== item.id && o.statusMatch === 'pendente' && !o.insumoId
    && base.notas.find((n) => n.id === o.nfId)?.fornecedorId === fornecedorId && fornecedorId
    && ((item.ean && o.ean === item.ean) || normalizar(o.descricao) === norm) && (o.unidade ?? '') === (item.unidade ?? ''))

  if (isDemo()) {
    const m = demo()
    let dp = m.depara.find((d) => d.fornecedorId === fornecedorId && d.descricaoNorm === norm)
    if (fornecedorId && !dp) { dp = { id: novoId(), fornecedorId, ean: item.ean, descricaoNorm: norm, insumoId, unidade: item.unidade, fator }; m.depara.push(dp) }
    else if (dp) Object.assign(dp, { insumoId, fator })
    for (const alvo of [item, ...iguais]) {
      const x = m.itens.find((i) => i.id === alvo.id)
      if (x) Object.assign(x, { insumoId, fator, qtdConvertida: converter(x.quantidade, fator), statusMatch: 'manual', deparaId: dp?.id ?? null })
    }
    return iguais.length
  }

  let deparaId: string | null = null
  if (fornecedorId) {
    // Sem índice único no banco: procura antes de inserir para não duplicar.
    let q = supabase.from('depara_nf_insumo').select('id').eq('fornecedor_id', fornecedorId).eq('ativo', true)
    q = item.ean ? q.or(`ean.eq.${item.ean},descricao_norm.eq."${norm.replace(/"/g, '')}"`) : q.eq('descricao_norm', norm)
    const achou = must(await q.limit(1)) as { id: string }[]
    const dados = { insumo_id: insumoId, fator_conversao_nf: fator, unidade_xml: item.unidade, updated_at: new Date().toISOString() }
    if (achou[0]) { must(await supabase.from('depara_nf_insumo').update(dados).eq('id', achou[0].id).select('id')); deparaId = achou[0].id }
    else {
      const novo = must(await supabase.from('depara_nf_insumo').insert({ ...dados, fornecedor_id: fornecedorId, ean: item.ean, descricao_xml: item.descricao, descricao_norm: norm, ativo: true }).select('id')) as { id: string }[]
      deparaId = novo[0]?.id ?? null
    }
  }
  for (const alvo of [item, ...iguais]) {
    must(await supabase.from('nf_entrada_item').update({
      insumo_id: insumoId, fator, qtd_convertida: converter(alvo.quantidade, fator), status_match: 'manual', depara_id: deparaId,
    }).eq('id', alvo.id).select('id'))
  }
  return iguais.length
}

/** Item que não é insumo (frete, brinde, equipamento): não entra no estoque. */
export async function ignorarItem(itemId: string, ignorar: boolean): Promise<void> {
  const campos = ignorar ? { statusMatch: 'ignorado' } : { statusMatch: 'pendente', insumoId: null, fator: null, qtdConvertida: null, deparaId: null }
  if (isDemo()) { const x = demo().itens.find((i) => i.id === itemId); if (x) Object.assign(x, campos); return }
  must(await supabase.from('nf_entrada_item').update(ignorar ? { status_match: 'ignorado' } : { status_match: 'pendente', insumo_id: null, fator: null, qtd_convertida: null, depara_id: null }).eq('id', itemId).select('id'))
}

/** Dá entrada da nota no estoque (commit_nf_entrada): soma no saldo, atualiza custo médio e o histórico de preços. */
export async function darEntrada(nfId: string): Promise<void> {
  if (isDemo()) { const n = demo().notas.find((x) => x.id === nfId); if (n) n.status = 'commitada'; return }
  const { data, error } = await supabase.rpc('commit_nf_entrada', { p_id: nfId })
  if (error) throw new Error(error.message)
  if (!data) throw new Error('O banco não deu entrada: ainda há item sem insumo ou sem quantidade convertida. Se houver item "ignorado", o banco precisa da atualização da migração de compras (fale com o responsável pelo sistema).')
}

// ───────────── Nota ↔ boleto ─────────────

export async function ligarBoleto(boletoId: string, nfId: string | null, fornecedorId: string | null): Promise<void> {
  if (isDemo()) {
    const b = demo().boletos?.find((x) => x.id === boletoId)
    if (b) { b.nfEntradaId = nfId; if (nfId && !b.fornecedorId) b.fornecedorId = fornecedorId }
    return
  }
  const campos: TablesUpdate<'contas_a_pagar'> = { nf_entrada_id: nfId, updated_at: new Date().toISOString() }
  if (nfId && fornecedorId) {
    const atual = must(await supabase.from('contas_a_pagar').select('fornecedor_id').eq('id', boletoId).limit(1))
    if (!atual[0]?.fornecedor_id) campos.fornecedor_id = fornecedorId
  }
  must(await supabase.from('contas_a_pagar').update(campos).eq('id', boletoId).select('id'))
}

// ───────────── Fornecedor ─────────────

export async function salvarContato(id: string, c: Pick<Fornecedor, 'contato' | 'telefone' | 'email' | 'observacoes'>): Promise<void> {
  const limpo = { contato: c.contato?.trim() || null, telefone: c.telefone?.trim() || null, email: c.email?.trim() || null, observacoes: c.observacoes?.trim() || null }
  if (isDemo()) { const f = demo().fornecedores.find((x) => x.id === id); if (f) Object.assign(f, limpo); return }
  must(await supabase.from('fornecedores').update({ ...limpo, updated_at: new Date().toISOString() }).eq('id', id).select('id'))
}

// ───────────── Importar nota (funções que já existem no servidor) ─────────────

export type ResultadoImportacao = {
  status: 'commitada' | 'aguardando_depara' | 'duplicada' | string
  nfId: string | null
  itens: number | null
  pendentes: number | null
  aviso: string | null
}

export class FuncaoIndisponivel extends Error {}

async function chamar(nome: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke(nome, { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (error.name === 'FunctionsFetchError' || error.name === 'FunctionsRelayError' || ctx?.status === 404) throw new FuncaoIndisponivel('Essa leitura não está disponível no servidor agora.')
    let msg = error.message
    try { const j = await ctx?.json(); if (j?.error || j?.erro) msg = j.error ?? j.erro } catch { /* resposta sem JSON */ }
    if (ctx?.status === 429) msg = `Muitas tentativas seguidas. ${msg}`
    if (ctx?.status === 401 || ctx?.status === 403) msg = 'Seu usuário não tem permissão para esta leitura.'
    throw new Error(msg)
  }
  if (data?.error) throw new Error(String(data.error))
  return (data ?? {}) as Record<string, unknown>
}

const resultado = (r: Record<string, unknown>): ResultadoImportacao => ({
  status: String(r.status ?? ''),
  nfId: (r.nf_entrada_id as string) ?? null,
  itens: num(r.itens_importados ?? r.itens_extraidos),
  pendentes: num(r.itens_pendentes),
  aviso: (r.aviso as string) ?? null,
})

const demoImport = (): ResultadoImportacao => { throw new FuncaoIndisponivel('No modo demonstração nenhuma nota é importada.') }

export async function importarXml(xml: string): Promise<ResultadoImportacao> {
  if (isDemo()) return demoImport()
  return resultado(await chamar('importar-xml', { xml }))
}
export async function importarFoto(base64: string, mime: string): Promise<ResultadoImportacao> {
  if (isDemo()) return demoImport()
  return resultado(await chamar('ingest-foto', { imagem: base64, media_type: mime }))
}
export async function importarQrCode(conteudo: string): Promise<ResultadoImportacao> {
  if (isDemo()) return demoImport()
  return resultado(await chamar('consultar-nfce-qrcode', { conteudo }))
}
/** Só consulta se a nota existe para o CNPJ da loja (não importa: a função devolve apenas o status). */
export async function consultarChave(chave: string): Promise<{ encontrada: boolean | null; detalhe: string }> {
  if (isDemo()) return demoImport() as never
  const r = await chamar('consultar-nfe-chave', { chave })
  const st = num(r.focus_status)
  if (st === 200) return { encontrada: true, detalhe: 'A nota existe e está disponível para a loja.' }
  if (st === 404) return { encontrada: false, detalhe: 'A nota não foi encontrada para o CNPJ da loja (pode demorar algumas horas para aparecer).' }
  return { encontrada: null, detalhe: `O serviço de consulta respondeu com o código ${st ?? 'desconhecido'}.` }
}

// ───────────── Pedidos de compra (tabela nova) ─────────────

type LinhaPedido = {
  id: string; fornecedor_id: string | null; status: StatusPedido; data_pedido: string; previsao_entrega: string | null; observacoes: string | null
  enviado_em: string | null; nf_entrada_id: string | null; created_at: string
  itens_pedido_compra: { id: string; insumo_id: string | null; descricao: string; quantidade: number; unidade: string | null; quantidade_uso: number | null; preco_estimado: number | null; quantidade_recebida: number | null; ordem: number }[]
}

export async function listarPedidos(): Promise<Pedido[]> {
  if (isDemo()) return clone(demo().pedidos).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
  const res = await supabase.from('pedidos_compra')
    .select('id, fornecedor_id, status, data_pedido, previsao_entrega, observacoes, enviado_em, nf_entrada_id, created_at, itens_pedido_compra(id, insumo_id, descricao, quantidade, unidade, quantidade_uso, preco_estimado, quantidade_recebida, ordem)')
    .order('created_at', { ascending: false }).limit(300)
  if (faltaNoBanco(res.error)) throw new MigracaoPendente()
  return (must(res) as LinhaPedido[]).map((p) => ({
    id: p.id, fornecedorId: p.fornecedor_id, status: p.status, dataPedido: p.data_pedido, previsaoEntrega: p.previsao_entrega, observacoes: p.observacoes,
    enviadoEm: p.enviado_em, nfEntradaId: p.nf_entrada_id, criadoEm: p.created_at,
    itens: [...p.itens_pedido_compra].sort((a, b) => a.ordem - b.ordem).map((i) => ({
      id: i.id, insumoId: i.insumo_id, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade,
      quantidadeUso: num(i.quantidade_uso), precoEstimado: num(i.preco_estimado), quantidadeRecebida: num(i.quantidade_recebida),
    })),
  }))
}

export type NovoPedido = { fornecedorId: string | null; observacoes: string | null; previsaoEntrega: string | null; itens: Omit<Pedido['itens'][number], 'id' | 'quantidadeRecebida'>[] }

/** Cria o pedido como rascunho. Devolve o id. */
export async function criarPedido(p: NovoPedido): Promise<string> {
  const itens = p.itens.filter((i) => i.quantidade > 0)
  if (!itens.length) throw new Error('O pedido precisa de pelo menos um item com quantidade.')
  if (isDemo()) {
    const id = novoId()
    demo().pedidos.push({
      id, fornecedorId: p.fornecedorId, status: 'rascunho', dataPedido: new Date().toISOString().slice(0, 10), previsaoEntrega: p.previsaoEntrega, observacoes: p.observacoes,
      enviadoEm: null, nfEntradaId: null, criadoEm: new Date().toISOString(), itens: itens.map((i) => ({ ...i, id: novoId(), quantidadeRecebida: null })),
    })
    return id
  }
  const cab = await supabase.from('pedidos_compra').insert({ fornecedor_id: p.fornecedorId, observacoes: p.observacoes?.trim() || null, previsao_entrega: p.previsaoEntrega || null }).select('id')
  if (faltaNoBanco(cab.error)) throw new MigracaoPendente()
  const id = (must(cab) as { id: string }[])[0].id
  const r = await supabase.from('itens_pedido_compra').insert(itens.map((i, k) => ({
    pedido_id: id, insumo_id: i.insumoId, descricao: i.descricao.slice(0, 200), quantidade: i.quantidade, unidade: i.unidade, quantidade_uso: i.quantidadeUso, preco_estimado: i.precoEstimado, ordem: k,
  }))).select('id')
  if (r.error) {
    await supabase.from('pedidos_compra').delete().eq('id', id)
    throw new Error(r.error.message)
  }
  return id
}

export async function mudarStatusPedido(id: string, status: StatusPedido, texto?: string): Promise<void> {
  const extra = status === 'enviado' ? { enviado_em: new Date().toISOString(), texto_enviado: texto?.slice(0, 4000) ?? null } : {}
  if (isDemo()) {
    const p = demo().pedidos.find((x) => x.id === id)
    if (p) { p.status = status; if (status === 'enviado') p.enviadoEm = new Date().toISOString() }
    return
  }
  const r = await supabase.from('pedidos_compra').update({ status, ...extra, updated_at: new Date().toISOString() }).eq('id', id).select('id')
  if (faltaNoBanco(r.error)) throw new MigracaoPendente()
  if (!must(r).length) throw new Error('Não foi possível alterar o pedido (sem permissão?).')
}

export async function alterarQuantidade(itemId: string, quantidade: number, quantidadeUso: number | null): Promise<void> {
  if (!(quantidade > 0)) throw new Error('A quantidade precisa ser maior que zero.')
  if (isDemo()) {
    for (const p of demo().pedidos) for (const i of p.itens) if (i.id === itemId) Object.assign(i, { quantidade, quantidadeUso })
    return
  }
  must(await supabase.from('itens_pedido_compra').update({ quantidade, quantidade_uso: quantidadeUso }).eq('id', itemId).select('id'))
}

// ───────────── Recebimento (tabela nova) ─────────────

type LinhaRec = {
  id: string; pedido_id: string | null; nf_entrada_id: string | null; recebido_por: string; recebido_em: string; status: Recebimento['status']; observacoes: string | null
  recebimentos_compra_itens: { item_pedido_id: string | null; nf_item_id: string | null; insumo_id: string | null; descricao: string; conservacao: ItemRecebido['conservacao']; quantidade_esperada: number | null; quantidade_recebida: number | null; unidade: string | null; temperatura: number | null; validade: string | null; embalagem_ok: boolean; divergencia: string | null }[]
}

export async function listarRecebimentos(): Promise<Recebimento[]> {
  if (isDemo()) return clone(demo().recebimentos).sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm))
  const res = await supabase.from('recebimentos_compra')
    .select('id, pedido_id, nf_entrada_id, recebido_por, recebido_em, status, observacoes, recebimentos_compra_itens(item_pedido_id, nf_item_id, insumo_id, descricao, conservacao, quantidade_esperada, quantidade_recebida, unidade, temperatura, validade, embalagem_ok, divergencia)')
    .order('recebido_em', { ascending: false }).limit(100)
  if (faltaNoBanco(res.error)) throw new MigracaoPendente()
  return (must(res) as LinhaRec[]).map((r) => ({
    id: r.id, pedidoId: r.pedido_id, nfEntradaId: r.nf_entrada_id, recebidoPor: r.recebido_por, recebidoEm: r.recebido_em, status: r.status, observacoes: r.observacoes,
    itens: r.recebimentos_compra_itens.map((i) => ({
      itemPedidoId: i.item_pedido_id, nfItemId: i.nf_item_id, insumoId: i.insumo_id, descricao: i.descricao, conservacao: i.conservacao,
      quantidadeEsperada: num(i.quantidade_esperada), quantidadeRecebida: num(i.quantidade_recebida), unidade: i.unidade, temperatura: num(i.temperatura),
      validade: i.validade, embalagemOk: i.embalagem_ok, divergencia: i.divergencia,
    })),
  }))
}

export async function registrarRecebimento(r: Omit<Recebimento, 'id' | 'recebidoEm'>): Promise<void> {
  if (isDemo()) {
    const m = demo()
    m.recebimentos.push({ ...clone(r), id: novoId(), recebidoEm: new Date().toISOString() })
    const p = r.pedidoId ? m.pedidos.find((x) => x.id === r.pedidoId) : null
    if (p && r.status !== 'recusado') {
      for (const i of r.itens) {
        const ip = p.itens.find((x) => x.id === i.itemPedidoId)
        if (ip) ip.quantidadeRecebida = (ip.quantidadeRecebida ?? 0) + (i.quantidadeRecebida ?? 0)
      }
      p.status = p.itens.every((i) => (i.quantidadeRecebida ?? 0) >= i.quantidade) ? 'recebido' : 'recebido_parcial'
      p.nfEntradaId ??= r.nfEntradaId
    }
    return
  }
  // Os parâmetros da função aceitam nulo; o gerador de tipos não sabe disso (por isso o `as string`).
  const { error } = await supabase.rpc('fn_registrar_recebimento', {
    p_pedido: r.pedidoId as string, p_nf: r.nfEntradaId as string, p_recebido_por: r.recebidoPor, p_status: r.status, p_observacoes: r.observacoes as string,
    p_itens: r.itens.map((i) => ({
      item_pedido_id: i.itemPedidoId, nf_item_id: i.nfItemId, insumo_id: i.insumoId, descricao: i.descricao, conservacao: i.conservacao,
      quantidade_esperada: i.quantidadeEsperada, quantidade_recebida: i.quantidadeRecebida, unidade: i.unidade, temperatura: i.temperatura,
      validade: i.validade, embalagem_ok: i.embalagemOk, divergencia: i.divergencia,
    })),
  })
  if (faltaNoBanco(error)) throw new MigracaoPendente()
  if (error) throw new Error(error.message)
}

// ───────────── Responsável (lembrado neste aparelho) ─────────────

const CHAVE_RESP = 'gos-compras-recebedor'
export const lerRecebedor = () => { try { return localStorage.getItem(CHAVE_RESP) ?? '' } catch { return '' } }
export const gravarRecebedor = (n: string) => { try { localStorage.setItem(CHAVE_RESP, n.slice(0, 60)) } catch { /* sem armazenamento */ } }
