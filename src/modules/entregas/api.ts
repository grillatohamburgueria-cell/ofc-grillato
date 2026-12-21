// Leitura e gravação do módulo Entregas.
// - Modo demonstração: dados de exemplo em memória (somem ao recarregar a página).
// - Banco sem as tabelas novas (migração 20261221070000 não aplicada): as telas avisam e não gravam nada.
// - Cozinha (operador) só usa fn_entregadores, fn_entregas_pedidos_do_dia e a tabela entregas.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { dateBR, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { baseDemo, ENTREGADORES_DEMO, regrasDemo, type BaseDemo, type Entregador, type PedidoEntrega } from './demo'
import type { Entrega, FaixaKm, RegraPagamento, ValorBairro } from './regras'

export type { Entregador, PedidoEntrega }

// As tabelas e funções novas ainda não estão em database.types.ts (gerado): cliente sem tipos só para elas.
const db = supabase as unknown as SupabaseClient

export type Origem = 'demo' | 'banco' | 'sem_migracao'
export const MIGRACAO = '20261221070000_entregas_fechamento_caixa.sql'

type Erro = { code?: string; message?: string } | null
export const faltaMigracao = (e: Erro) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883' ||
    /does not exist|could not find the (table|function)/i.test(e.message ?? ''))

function ok<T>(res: { data: T | null; error: Erro }): T {
  if (res.error) throw new Error(res.error.message ?? 'Erro no banco')
  return (res.data ?? []) as T
}

// ───────────── Demo em memória ─────────────

let demoBase: BaseDemo | null = null
let demoRegras: RegraPagamento[] | null = null
let demoEntregadores: Entregador[] | null = null
let demoLoja: { lat: number | null; lng: number | null } = { lat: null, lng: null }
function demo() {
  if (!demoBase) demoBase = baseDemo(today())
  if (!demoRegras) demoRegras = regrasDemo(today())
  if (!demoEntregadores) demoEntregadores = [...ENTREGADORES_DEMO]
  return { base: demoBase, regras: demoRegras, entregadores: demoEntregadores }
}
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

// ───────────── Conversões ─────────────

type LinhaEntrega = {
  id: string; data: string; numero_pedido: string | null; canal: string | null; quem_entregou: 'loja' | 'plataforma'; colaborador_id: string | null
  bairro: string | null; distancia_km: number | string | null; taxa_cobrada: number | string | null; valor_pago: number | string | null
  pagamento_id: string | null; observacao: string | null
  // Colunas da integração Foody (migração 20261221110000); ausentes se ela não foi aplicada.
  origem?: 'manual' | 'foody' | null; entregador_foody?: string | null; coletado_em?: string | null; entregue_em?: string | null
}
const num = (v: number | string | null) => (v == null ? null : Number(v))
const deEntrega = (r: LinhaEntrega): Entrega => ({
  id: r.id, data: r.data, numeroPedido: r.numero_pedido, canal: r.canal, quemEntregou: r.quem_entregou, colaboradorId: r.colaborador_id,
  bairro: r.bairro, distanciaKm: num(r.distancia_km), taxaCobrada: num(r.taxa_cobrada), valorPago: num(r.valor_pago), pagamentoId: r.pagamento_id,
  observacao: r.observacao, origem: r.origem ?? 'manual', entregadorFoody: r.entregador_foody ?? null, coletadoEm: r.coletado_em ?? null, entregueEm: r.entregue_em ?? null,
})
const COLS_ENTREGA = 'id, data, numero_pedido, canal, quem_entregou, colaborador_id, bairro, distancia_km, taxa_cobrada, valor_pago, pagamento_id, observacao'
const COLS_FOODY = `${COLS_ENTREGA}, origem, entregador_foody, coletado_em, entregue_em`
const faltaColuna = (e: Erro) => !!e && (e.code === '42703' || /column .* does not exist/i.test(e.message ?? ''))

/** Lê entregas com as colunas do Foody; se a migração do Foody ainda não foi aplicada, lê sem elas. */
async function lerEntregas<R>(montar: (cols: string) => PromiseLike<R & { error: Erro }>): Promise<R & { error: Erro }> {
  const r = await montar(COLS_FOODY)
  return faltaColuna(r.error) ? montar(COLS_ENTREGA) : r
}

type LinhaRegra = {
  id: string; colaborador_id: string; modo: RegraPagamento['modo']; diaria: number | string; valor_entrega: number | string | null; valor_padrao: number | string | null
  faixas_km: { ate_km: number; valor: number }[] | null; bairros: { bairro: string; valor: number }[] | null; vigente_desde: string; observacao: string | null
}
const deRegra = (r: LinhaRegra): RegraPagamento => ({
  id: r.id, colaboradorId: r.colaborador_id, modo: r.modo, diaria: Number(r.diaria) || 0, valorEntrega: num(r.valor_entrega), valorPadrao: num(r.valor_padrao),
  faixasKm: (r.faixas_km ?? []).map((f) => ({ ateKm: Number(f.ate_km), valor: Number(f.valor) })),
  bairros: (r.bairros ?? []).map((b) => ({ bairro: String(b.bairro), valor: Number(b.valor) })),
  vigenteDesde: r.vigente_desde, observacao: r.observacao,
})

// ───────────── Dia (cozinha e gestor) ─────────────

export type Dia = { origem: Origem; entregadores: Entregador[]; pedidos: PedidoEntrega[]; entregas: Entrega[] }

export async function carregarDia(data: string): Promise<Dia> {
  if (isDemo()) {
    const d = demo()
    const doDia = (iso: string) => {
      const x = new Date(iso)
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` === data
    }
    return { origem: 'demo', entregadores: d.entregadores, pedidos: d.base.pedidos.filter((p) => doDia(p.criadoEm)), entregas: d.base.entregas.filter((e) => e.data === data) }
  }
  const [ent, ped, lista] = await Promise.all([
    db.rpc('fn_entregadores'),
    db.rpc('fn_entregas_pedidos_do_dia', { p_data: data }),
    lerEntregas((cols) => db.from('entregas').select(cols).eq('data', data).order('created_at')),
  ])
  if (faltaMigracao(ent.error) || faltaMigracao(ped.error) || faltaMigracao(lista.error)) return { origem: 'sem_migracao', entregadores: [], pedidos: [], entregas: [] }
  const pedidos = ok(ped as { data: { numero_pedido: string; canal: string; criado_em: string; bairro: string | null; taxa_entrega: number | string | null; distancia_km: number | string | null }[] | null; error: Erro })
  return {
    origem: 'banco',
    entregadores: ok(ent as { data: Entregador[] | null; error: Erro }),
    pedidos: pedidos.map((p) => ({ numeroPedido: p.numero_pedido, canal: p.canal, criadoEm: p.criado_em, bairro: p.bairro, taxaEntrega: num(p.taxa_entrega), distanciaKm: num(p.distancia_km) })),
    entregas: ok(lista as { data: LinhaEntrega[] | null; error: Erro }).map(deEntrega),
  }
}

export type Marcacao = {
  data: string
  pedido: PedidoEntrega | null // null = entrega avulsa (sem pedido no sistema)
  quemEntregou: 'loja' | 'plataforma'
  colaboradorId: string | null
  registradoPor: string | null
  bairro?: string | null
  taxa?: number | null
  observacao?: string | null
}

const CANAIS = ['ifood', 'anotaai', 'whatsapp', 'balcao']

/** Marca (ou troca) quem entregou o pedido. */
export async function marcarEntrega(m: Marcacao, existente: Entrega | null): Promise<void> {
  if (m.quemEntregou === 'loja' && !m.colaboradorId) throw new Error('Escolha o entregador.')
  const linha = {
    data: m.data, numero_pedido: m.pedido?.numeroPedido ?? null, canal: CANAIS.includes(m.pedido?.canal ?? '') ? m.pedido!.canal : 'outro', quem_entregou: m.quemEntregou,
    colaborador_id: m.quemEntregou === 'loja' ? m.colaboradorId : null,
    bairro: m.pedido?.bairro ?? m.bairro ?? null, distancia_km: m.pedido?.distanciaKm ?? null,
    taxa_cobrada: m.pedido ? m.pedido.taxaEntrega : m.taxa ?? null,
    registrado_por: m.registradoPor?.trim().slice(0, 60) || null, observacao: m.observacao?.trim().slice(0, 200) || null,
  }
  if (isDemo()) {
    const d = demo()
    const nova: Entrega = {
      id: existente?.id ?? novoId(), data: linha.data, numeroPedido: linha.numero_pedido, canal: linha.canal, quemEntregou: linha.quem_entregou,
      colaboradorId: linha.colaborador_id, bairro: linha.bairro, distanciaKm: linha.distancia_km, taxaCobrada: linha.taxa_cobrada,
      valorPago: existente?.valorPago ?? null, pagamentoId: existente?.pagamentoId ?? null, observacao: linha.observacao,
    }
    d.base.entregas = existente ? d.base.entregas.map((e) => (e.id === existente.id ? nova : e)) : [...d.base.entregas, nova]
    return
  }
  if (existente) ok(await db.from('entregas').update(linha).eq('id', existente.id).select('id'))
  else ok(await db.from('entregas').insert(linha).select('id'))
}

export async function desmarcarEntrega(e: Entrega): Promise<void> {
  if (e.pagamentoId) throw new Error('Esta entrega já entrou num pagamento. Cancele o pagamento antes.')
  if (isDemo()) { const d = demo(); d.base.entregas = d.base.entregas.filter((x) => x.id !== e.id); return }
  ok(await db.from('entregas').delete().eq('id', e.id).select('id'))
}

/** Marca vários pedidos de uma vez com o mesmo entregador. */
export async function marcarVarios(data: string, pedidos: PedidoEntrega[], quemEntregou: 'loja' | 'plataforma', colaboradorId: string | null, registradoPor: string | null): Promise<void> {
  for (const p of pedidos) await marcarEntrega({ data, pedido: p, quemEntregou, colaboradorId, registradoPor }, null)
}

export function assinarEntregas(aoMudar: () => void): () => void {
  if (isDemo()) return () => {}
  let t: ReturnType<typeof setTimeout> | undefined
  const ch = supabase.channel(`entregas-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'entregas' }, () => { clearTimeout(t); t = setTimeout(aoMudar, 300) })
    .subscribe()
  return () => { clearTimeout(t); void supabase.removeChannel(ch) }
}

// ───────────── Gestor: período, regras e pagamentos ─────────────

export type PagamentoInfo = { id: string; colaboradorId: string; valor: number; status: string; dataPrevista: string; dataPagamento: string | null; periodoIni: string; periodoFim: string }
export type Motoboy = { id: string; nome: string; chavePix: string | null; ativo: boolean }

export type Periodo = {
  origem: Origem
  entregas: Entrega[]
  regras: RegraPagamento[]
  motoboys: Motoboy[]
  pagamentos: PagamentoInfo[]
  loja: { lat: number | null; lng: number | null }
}

export async function carregarPeriodo(ini: string, fim: string): Promise<Periodo> {
  if (isDemo()) {
    const d = demo()
    return {
      origem: 'demo',
      entregas: d.base.entregas.filter((e) => e.data >= ini && e.data <= fim),
      regras: d.regras,
      motoboys: d.entregadores.map((e) => ({ id: e.id, nome: e.nome, chavePix: null, ativo: true })),
      pagamentos: d.base.pagos.map((p) => ({ id: p.id, colaboradorId: p.colaboradorId, valor: p.valor, status: p.status, dataPrevista: p.dataPrevista, dataPagamento: null, periodoIni: ini, periodoFim: fim })),
      loja: demoLoja,
    }
  }
  const [ent, reg, cfg] = await Promise.all([
    lerEntregas((cols) => db.from('entregas').select(cols).gte('data', ini).lte('data', fim).order('data').limit(5000)),
    db.from('entregas_regras').select('id, colaborador_id, modo, diaria, valor_entrega, valor_padrao, faixas_km, bairros, vigente_desde, observacao').order('vigente_desde'),
    db.from('entregas_config').select('loja_lat, loja_lng').eq('id', 1).maybeSingle(),
  ])
  if (faltaMigracao(ent.error) || faltaMigracao(reg.error) || faltaMigracao(cfg.error)) {
    return { origem: 'sem_migracao', entregas: [], regras: [], motoboys: [], pagamentos: [], loja: { lat: null, lng: null } }
  }
  const entregas = ok(ent as { data: LinhaEntrega[] | null; error: Erro }).map(deEntrega)
  const colabs = must(await supabase.from('colaboradores').select('id, nome, chave_pix, ativo, vinculo, funcao').order('nome'))
  const motoboys = colabs
    .filter((c) => c.vinculo === 'motoboy' || /motoboy|entreg/i.test(c.funcao ?? ''))
    .map((c) => ({ id: c.id, nome: c.nome, chavePix: c.chave_pix, ativo: c.ativo }))
  const ids = motoboys.map((m) => m.id)
  const pags = ids.length
    ? must(await supabase.from('pagamentos_equipe').select('id, colaborador_id, valor, status, data_prevista, data_pagamento, periodo_ini, periodo_fim').in('colaborador_id', ids).gte('periodo_fim', ini).order('data_prevista', { ascending: false }).limit(500))
    : []
  const c = (cfg.data ?? null) as { loja_lat: number | string | null; loja_lng: number | string | null } | null
  return {
    origem: 'banco',
    entregas,
    regras: ok(reg as { data: LinhaRegra[] | null; error: Erro }).map(deRegra),
    motoboys,
    pagamentos: pags.map((p) => ({ id: p.id, colaboradorId: p.colaborador_id, valor: Number(p.valor), status: p.status, dataPrevista: p.data_prevista, dataPagamento: p.data_pagamento, periodoIni: p.periodo_ini, periodoFim: p.periodo_fim })),
    loja: { lat: num(c?.loja_lat ?? null), lng: num(c?.loja_lng ?? null) },
  }
}

/** Entrega ainda não paga: sem pagamento, ou com pagamento cancelado. */
export function naoPaga(e: Entrega, pagamentos: PagamentoInfo[]): boolean {
  if (!e.pagamentoId) return true
  const p = pagamentos.find((x) => x.id === e.pagamentoId)
  return !!p && p.status === 'cancelado'
}

export async function salvarRegra(r: RegraPagamento): Promise<void> {
  const faixas: FaixaKm[] = r.faixasKm.filter((f) => f.ateKm > 0 && f.valor >= 0)
  const bairros: ValorBairro[] = r.bairros.filter((b) => b.bairro.trim() && b.valor >= 0)
  if (r.modo === 'fixo' && r.valorEntrega == null && !r.diaria) throw new Error('Informe o valor por entrega ou a diária.')
  if (r.modo === 'km' && !faixas.length) throw new Error('Cadastre ao menos uma faixa de distância.')
  if (r.modo === 'bairro' && !bairros.length && r.valorPadrao == null) throw new Error('Cadastre ao menos um bairro ou um valor padrão.')
  if (isDemo()) {
    const d = demo()
    const nova = { ...r, faixasKm: faixas, bairros, id: r.id ?? novoId() }
    demoRegras = [...d.regras.filter((x) => !(x.colaboradorId === r.colaboradorId && x.vigenteDesde === r.vigenteDesde) && x.id !== r.id), nova]
    return
  }
  const linha = {
    colaborador_id: r.colaboradorId, modo: r.modo, diaria: r.diaria || 0, valor_entrega: r.valorEntrega, valor_padrao: r.valorPadrao,
    faixas_km: faixas.map((f) => ({ ate_km: f.ateKm, valor: f.valor })), bairros: bairros.map((b) => ({ bairro: b.bairro.trim(), valor: b.valor })),
    vigente_desde: r.vigenteDesde, observacao: r.observacao?.trim() || null, updated_at: new Date().toISOString(),
  }
  ok(await db.from('entregas_regras').upsert(linha, { onConflict: 'colaborador_id,vigente_desde' }).select('id'))
}

export async function salvarLoja(lat: number | null, lng: number | null): Promise<void> {
  if (isDemo()) { demoLoja = { lat, lng }; return }
  ok(await db.from('entregas_config').upsert({ id: 1, loja_lat: lat, loja_lng: lng, updated_at: new Date().toISOString() }).select('id'))
}

/** Cadastra um entregador novo como colaborador (vínculo motoboy). Empresa de entrega: use o nome da empresa. */
export async function novoEntregador(nome: string, chavePix: string | null): Promise<void> {
  const n = nome.trim()
  if (!n) throw new Error('Escreva o nome.')
  if (isDemo()) { const d = demo(); demoEntregadores = [...d.entregadores, { id: novoId(), nome: n }]; return }
  must(await supabase.from('colaboradores').insert({ nome: n.slice(0, 80), vinculo: 'motoboy', funcao: 'Entregas', chave_pix: chavePix?.trim() || null, pagamento_frequencia: 'semanal', ativo: true }).select('id'))
}

/**
 * Gera o pagamento das entregas: conta a pagar (origem 'entregas', entra na projeção de caixa e é baixada
 * sozinha pelo extrato) + pagamentos_equipe (aparece na tela da Equipe) e liga as entregas a ele
 * (valor_pago de cada uma), para não pagar duas vezes.
 */
export async function gerarPagamento(args: {
  colaborador: { id: string; nome: string }
  ini: string; fim: string
  valor: number
  dataPrevista: string
  porEntrega: Map<string, number | null>
  observacao: string | null
}): Promise<void> {
  const { colaborador: c, ini, fim, valor, dataPrevista, porEntrega, observacao } = args
  if (!(valor > 0)) throw new Error('Não há valor a pagar.')
  const ids = [...porEntrega.keys()]
  if (isDemo()) {
    const d = demo()
    const id = novoId()
    d.base.pagos.push({ id, colaboradorId: c.id, valor, status: 'aberto', dataPrevista })
    d.base.entregas = d.base.entregas.map((e) => (porEntrega.has(e.id) ? { ...e, pagamentoId: id, valorPago: porEntrega.get(e.id) ?? null } : e))
    return
  }
  const obs = [`${ids.length} entrega(s)`, observacao?.trim()].filter(Boolean).join(' · ')
  const conta = await supabase.from('contas_a_pagar').insert({
    descricao: `Entregas: ${c.nome} (${dateBR(ini).slice(0, 5)} a ${dateBR(fim)})`, categoria: 'Entregas', valor, data_emissao: today(),
    data_vencimento: dataPrevista, status: 'aberto', forma_pagamento: 'Pix', origem: 'entregas', colaborador_id: c.id, observacoes: obs,
  }).select('id').single()
  if (conta.error || !conta.data) throw new Error(conta.error?.message ?? 'Falha ao gravar a conta a pagar.')
  const pag = await supabase.from('pagamentos_equipe').insert({
    colaborador_id: c.id, periodo_ini: ini, periodo_fim: fim, valor, data_prevista: dataPrevista, status: 'aberto',
    conta_a_pagar_id: conta.data.id, observacao: `Entregas · ${obs}`.slice(0, 300),
  }).select('id').single()
  if (pag.error || !pag.data) {
    await supabase.from('contas_a_pagar').delete().eq('id', conta.data.id)
    throw new Error(pag.error?.message ?? 'Falha ao gravar o pagamento.')
  }
  // Agrupa por valor para gravar com poucas chamadas.
  const porValor = new Map<string, string[]>()
  for (const [id, v] of porEntrega) {
    const k = v == null ? 'null' : String(v)
    porValor.set(k, [...(porValor.get(k) ?? []), id])
  }
  for (const [k, lista] of porValor) {
    for (let i = 0; i < lista.length; i += 200) {
      ok(await db.from('entregas').update({ pagamento_id: pag.data.id, valor_pago: k === 'null' ? null : Number(k) }).in('id', lista.slice(i, i + 200)).select('id'))
    }
  }
}

// ───────────── Relatório: dados de conferência ─────────────

export type Conferencia = {
  /** Pedidos com entrega no período (iFood + Anota Aí). null = não foi possível ler. */
  pedidosComEntrega: number | null
  /** Números dos pedidos com entrega, para saber quantos ficaram sem marcação. */
  refs: string[]
  /** Saídas do extrato classificadas como "Entregas e motoboy" no período (valor positivo). null = sem acesso/extrato. */
  extratoEntregas: number | null
}

const isoDia = (d: string, fimDoDia = false) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd + (fimDoDia ? 1 : 0)).toISOString() }

export async function conferencia(ini: string, fim: string): Promise<Conferencia> {
  if (isDemo()) {
    const d = demo()
    const refs = d.base.pedidos.filter((p) => { const x = p.criadoEm; return x >= isoDia(ini) && x < isoDia(fim, true) }).map((p) => p.numeroPedido)
    return { pedidosComEntrega: refs.length, refs, extratoEntregas: null }
  }
  const refs: string[] = []
  let falhou = false
  for (let de = 0; de < 20000; de += 1000) {
    const r = await db.from('anotaai_eventos').select('pedido_ref').eq('tipo', 'DELIVERY')
      .gte('payload->>createdAt', isoDia(ini)).lt('payload->>createdAt', isoDia(fim, true)).order('id').range(de, de + 999)
    if (r.error) { falhou = true; break }
    const lote = (r.data ?? []) as { pedido_ref: string | null }[]
    for (const x of lote) if (x.pedido_ref) refs.push(x.pedido_ref)
    if (lote.length < 1000) break
  }
  const unicos = [...new Set(refs)]
  const ex = await supabase.from('extrato_bancario').select('valor').eq('grupo', 'entregas').lt('valor', 0).gte('data', ini).lte('data', fim).limit(5000)
  return {
    pedidosComEntrega: falhou ? null : unicos.length,
    refs: unicos,
    extratoEntregas: ex.error ? null : Math.round((ex.data ?? []).reduce((s, x) => s - Number(x.valor), 0) * 100) / 100,
  }
}
