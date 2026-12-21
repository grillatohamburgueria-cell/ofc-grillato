// Leitura e gravação do fechamento de caixa.
// - Operador (cozinha/balcão): troco inicial, sangrias/suprimentos, contagem e fechar o dia. Não vê o esperado.
// - Gestor: vendas por forma de pagamento (anotaai_eventos), esperado x contado, e o que caiu no banco (extrato_bancario).
// - Modo demonstração: dados de exemplo em memória. Sem a migração: a tela avisa e não grava.
import { isDemo } from '../../lib/demo'
import { addDays, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import type { TablesInsert } from '../../lib/database.types'
import { faltaMigracao, type Origem } from '../entregas/api'
import { baseCaixaDemo, vendasDemo, type EntradaBancoDemo, type FechamentoDemo, type MovDemo } from './demo'
import { formaDoPagamento, type PagamentoBruto, type VendaDia } from './regras'

export type Fechamento = FechamentoDemo
export type Movimento = MovDemo
export type EntradaBanco = EntradaBancoDemo

type Erro = { code?: string; message?: string } | null
function ok<T>(res: { data: T | null; error: Erro }): T {
  if (res.error) throw new Error(res.error.message ?? 'Erro no banco')
  return (res.data ?? []) as T
}

let demoBase: ReturnType<typeof baseCaixaDemo> | null = null
const demo = () => (demoBase ??= baseCaixaDemo(today()))
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

type LinhaF = {
  id: string; data: string; troco_inicial: number | string | null; dinheiro_contado: number | string | null; status: 'aberto' | 'fechado'
  aberto_por: string | null; fechado_por: string | null; fechado_em: string | null; observacao: string | null
  conferido_por: string | null; conferido_em: string | null; nota_gestor: string | null
}
const n = (v: number | string | null) => (v == null ? null : Number(v))
const deF = (r: LinhaF): Fechamento => ({
  id: r.id, data: r.data, trocoInicial: n(r.troco_inicial), dinheiroContado: n(r.dinheiro_contado), status: r.status, abertoPor: r.aberto_por,
  fechadoPor: r.fechado_por, fechadoEm: r.fechado_em, observacao: r.observacao, conferidoPor: r.conferido_por, conferidoEm: r.conferido_em, notaGestor: r.nota_gestor,
})
const COLS_F = 'id, data, troco_inicial, dinheiro_contado, status, aberto_por, fechado_por, fechado_em, observacao, conferido_por, conferido_em, nota_gestor'
type LinhaM = { id: string; data: string; tipo: 'sangria' | 'suprimento'; valor: number | string; motivo: string | null; registrado_por: string | null; created_at: string }
const deM = (r: LinhaM): Movimento => ({ id: r.id, data: r.data, tipo: r.tipo, valor: Number(r.valor), motivo: r.motivo, registradoPor: r.registrado_por, criadoEm: r.created_at })

// ───────────── Vendas (gestor) ─────────────

const isoDia = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toISOString() }
const ymdLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Vendas de um intervalo de dias, com a forma de pagamento de cada parte. Só campos de valor (nada do cliente). */
export async function vendas(ini: string, fim: string): Promise<VendaDia[]> {
  if (isDemo()) {
    const out: VendaDia[] = []
    for (let d = ini; d <= fim; d = addDays(d, 1)) if (d < today() || d === today()) out.push(...vendasDemo(d))
    return out
  }
  type Ev = { ref: string | null; canal: string | null; criado: string | null; pagamentos: unknown }
  const vistos = new Set<string>()
  const out: VendaDia[] = []
  for (let de = 0; de < 30000; de += 1000) {
    const r = await supabase.from('anotaai_eventos').select('ref:pedido_ref,canal:payload->>salesChannel,criado:payload->>createdAt,pagamentos:payload->payments')
      .gte('payload->>createdAt', isoDia(ini)).lt('payload->>createdAt', isoDia(addDays(fim, 1))).order('id').range(de, de + 999)
    const lote = ok(r as { data: Ev[] | null; error: Erro })
    for (const e of lote) {
      if (!e.ref || !e.criado || !Array.isArray(e.pagamentos) || vistos.has(e.ref)) continue
      vistos.add(e.ref)
      out.push({
        id: e.ref, canal: e.canal, data: ymdLocal(e.criado),
        pagamentos: (e.pagamentos as PagamentoBruto[]).map((p) => ({ forma: formaDoPagamento(e.canal, p), valor: Number(p?.value) || 0 })),
      })
    }
    if (lote.length < 1000) break
  }
  return out.filter((v) => v.data >= ini && v.data <= fim)
}

/** Entradas do extrato num intervalo (null = sem acesso ao extrato). Exclui transferências internas e conta pessoal. */
export async function entradasBanco(ini: string, fim: string): Promise<{ itens: EntradaBanco[]; ultimaData: string | null } | null> {
  if (isDemo()) {
    const b = demo().banco
    return { itens: b.filter((x) => x.data >= ini && x.data <= fim), ultimaData: b.reduce<string | null>((m, x) => (!m || x.data > m ? x.data : m), null) }
  }
  const [r, ult] = await Promise.all([
    supabase.from('extrato_bancario').select('id, data, valor, descricao, grupo').gt('valor', 0).gte('data', ini).lte('data', fim).limit(5000),
    supabase.from('extrato_bancario').select('data').order('data', { ascending: false }).limit(1),
  ])
  if (r.error) return null
  return {
    itens: (r.data ?? []).filter((x) => !['transferencia_interna', 'conta_pessoal', 'aporte_socio', 'emprestimo_recebido'].includes(x.grupo ?? ''))
      .map((x) => ({ id: x.id, data: x.data, valor: Number(x.valor), descricao: x.descricao ?? '' })),
    ultimaData: ult.data?.[0]?.data ?? null,
  }
}

// ───────────── Caixa do dia ─────────────

export type DiaCaixa = { origem: Origem; fechamento: Fechamento | null; movimentos: Movimento[] }

export async function carregarCaixa(data: string): Promise<DiaCaixa> {
  if (isDemo()) {
    const d = demo()
    return { origem: 'demo', fechamento: d.fechamentos.find((f) => f.data === data) ?? null, movimentos: d.movimentos.filter((m) => m.data === data) }
  }
  const [f, m] = await Promise.all([
    supabase.from('caixa_fechamentos').select(COLS_F).eq('data', data).maybeSingle(),
    supabase.from('caixa_movimentos').select('id, data, tipo, valor, motivo, registrado_por, created_at').eq('data', data).order('created_at'),
  ])
  if (faltaMigracao(f.error) || faltaMigracao(m.error)) return { origem: 'sem_migracao', fechamento: null, movimentos: [] }
  if (f.error) throw new Error(f.error.message)
  return { origem: 'banco', fechamento: f.data ? deF(f.data as LinhaF) : null, movimentos: ok(m as { data: LinhaM[] | null; error: Erro }).map(deM) }
}

export type DadosCaixa = { trocoInicial: number | null; dinheiroContado: number | null; abertoPor: string | null; observacao: string | null }

/** Grava troco/contagem (cria o caixa do dia se ainda não existe). */
export async function salvarCaixa(data: string, atual: Fechamento | null, d: DadosCaixa, fechar: { por: string } | null): Promise<void> {
  if (fechar && d.dinheiroContado == null) throw new Error('Conte o dinheiro da gaveta e informe o valor antes de fechar.')
  if (fechar && !fechar.por.trim()) throw new Error('Escreva quem está fechando o caixa.')
  if (isDemo()) {
    const base = demo()
    const novo: Fechamento = {
      ...(atual ?? { id: novoId(), data, conferidoPor: null, conferidoEm: null, notaGestor: null, fechadoPor: null, fechadoEm: null, status: 'aberto' as const }),
      trocoInicial: d.trocoInicial, dinheiroContado: d.dinheiroContado, abertoPor: d.abertoPor, observacao: d.observacao,
      ...(fechar ? { status: 'fechado' as const, fechadoPor: fechar.por.trim(), fechadoEm: new Date().toISOString() } : {}),
    } as Fechamento
    base.fechamentos = atual ? base.fechamentos.map((x) => (x.id === atual.id ? novo : x)) : [...base.fechamentos, novo]
    return
  }
  const linha: TablesInsert<'caixa_fechamentos'> = {
    data, troco_inicial: d.trocoInicial, dinheiro_contado: d.dinheiroContado, aberto_por: d.abertoPor?.trim().slice(0, 60) || null,
    observacao: d.observacao?.trim().slice(0, 300) || null,
  }
  if (fechar) { linha.status = 'fechado'; linha.fechado_por = fechar.por.trim().slice(0, 60) }
  if (atual) ok(await supabase.from('caixa_fechamentos').update(linha).eq('id', atual.id).select('id'))
  else ok(await supabase.from('caixa_fechamentos').insert(linha).select('id'))
}

/** Gestor: reabre um caixa fechado (para corrigir a contagem). */
export async function reabrirCaixa(f: Fechamento): Promise<void> {
  if (isDemo()) { const b = demo(); b.fechamentos = b.fechamentos.map((x) => (x.id === f.id ? { ...x, status: 'aberto', fechadoEm: null, fechadoPor: null } : x)); return }
  ok(await supabase.from('caixa_fechamentos').update({ status: 'aberto', fechado_em: null, fechado_por: null, fechado_por_usuario: null }).eq('id', f.id).select('id'))
}

/** Gestor: marca o caixa como conferido, com uma nota (ex.: explicação da diferença). */
export async function conferirCaixa(f: Fechamento, por: string, nota: string | null): Promise<void> {
  if (!por.trim()) throw new Error('Escreva quem está conferindo.')
  if (isDemo()) { const b = demo(); b.fechamentos = b.fechamentos.map((x) => (x.id === f.id ? { ...x, conferidoPor: por.trim(), conferidoEm: new Date().toISOString(), notaGestor: nota } : x)); return }
  ok(await supabase.from('caixa_fechamentos').update({ conferido_por: por.trim().slice(0, 60), conferido_em: new Date().toISOString(), nota_gestor: nota?.trim().slice(0, 300) || null }).eq('id', f.id).select('id'))
}

export async function addMovimento(data: string, tipo: 'sangria' | 'suprimento', valor: number, motivo: string | null, por: string | null): Promise<void> {
  if (!(valor > 0)) throw new Error('Informe um valor maior que zero.')
  if (isDemo()) { demo().movimentos.push({ id: novoId(), data, tipo, valor, motivo, registradoPor: por, criadoEm: new Date().toISOString() }); return }
  ok(await supabase.from('caixa_movimentos').insert({ data, tipo, valor, motivo: motivo?.trim().slice(0, 120) || null, registrado_por: por?.trim().slice(0, 60) || null }).select('id'))
}

export async function removerMovimento(m: Movimento): Promise<void> {
  if (isDemo()) { const b = demo(); b.movimentos = b.movimentos.filter((x) => x.id !== m.id); return }
  ok(await supabase.from('caixa_movimentos').delete().eq('id', m.id).select('id'))
}

// ───────────── Histórico (gestor) ─────────────

export type Historico = { origem: Origem; fechamentos: Fechamento[]; movimentos: Movimento[]; vendas: VendaDia[] }

export async function historico(ini: string, fim: string): Promise<Historico> {
  if (isDemo()) {
    const d = demo()
    return { origem: 'demo', fechamentos: d.fechamentos.filter((f) => f.data >= ini && f.data <= fim), movimentos: d.movimentos.filter((m) => m.data >= ini && m.data <= fim), vendas: await vendas(ini, fim) }
  }
  const [f, m] = await Promise.all([
    supabase.from('caixa_fechamentos').select(COLS_F).gte('data', ini).lte('data', fim).order('data', { ascending: false }),
    supabase.from('caixa_movimentos').select('id, data, tipo, valor, motivo, registrado_por, created_at').gte('data', ini).lte('data', fim),
  ])
  if (faltaMigracao(f.error) || faltaMigracao(m.error)) return { origem: 'sem_migracao', fechamentos: [], movimentos: [], vendas: [] }
  return {
    origem: 'banco',
    fechamentos: ok(f as { data: LinhaF[] | null; error: Erro }).map(deF),
    movimentos: ok(m as { data: LinhaM[] | null; error: Erro }).map(deM),
    vendas: await vendas(ini, fim),
  }
}
