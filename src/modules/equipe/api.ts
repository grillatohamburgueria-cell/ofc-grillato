// Leitura e gravação do módulo Equipe. No modo demonstração tudo fica em memória (nada é gravado).
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import type { NovoTurno } from './calendario'
import { criarDemo, type DemoStore } from './demo'
import type { CalculoPagamento } from './pagamento'
import type { Colaborador, Escala, MovimentoPix, PagamentoEquipe, StatusEscala } from './tipos'

let demoStore: DemoStore | null = null
const demo = () => (demoStore ??= criarDemo())
const ouvintesDemo = new Set<() => void>()
const avisarDemo = () => ouvintesDemo.forEach((f) => f())
let seq = 0
const novoId = () => `demo-n${++seq}-${Date.now()}`

const COLS_COLAB = 'id, nome, funcao, vinculo, valor_diaria, salario_mensal, dia_pagamento, dia_semana_pagamento, pagamento_frequencia, chave_pix, telefone, cor, ativo, observacoes'
const COLS_ESCALA = 'id, colaborador_id, data, turno, hora_inicio, hora_fim, status, valor, pagamento_id, observacao'
const COLS_PAG = 'id, colaborador_id, periodo_ini, periodo_fim, valor, data_prevista, data_pagamento, status, conta_a_pagar_id, extrato_id, observacao'

const num = (v: unknown) => (v == null ? null : Number(v))

// ───────────── Colaboradores ─────────────

// Enquanto a migração 20261222070000_pagamento_dia_semana.sql não for aplicada, a coluna não existe:
// a tela continua funcionando sem o dia da semana.
const COLS_COLAB_ANTIGAS = COLS_COLAB.replace(' dia_semana_pagamento,', '')
const semColuna = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42703' || e.code === 'PGRST204' || /dia_semana_pagamento/.test(e.message ?? ''))

export async function listarColaboradores(): Promise<Colaborador[]> {
  if (isDemo()) return demo().colaboradores.map((c) => ({ ...c }))
  const consulta = (cols: string) => supabase.from('colaboradores').select(cols).order('ativo', { ascending: false }).order('nome')
  let res = await consulta(COLS_COLAB)
  if (semColuna(res.error)) res = await consulta(COLS_COLAB_ANTIGAS)
  const rows = must(res) as unknown as Record<string, unknown>[]
  return rows.map((r) => ({ dia_semana_pagamento: null, ...r, valor_diaria: num(r.valor_diaria), salario_mensal: num(r.salario_mensal) }) as Colaborador)
}

export type ColaboradorForm = Omit<Colaborador, 'id'> & { id?: string }
/** Grava e devolve o id (novo ou o mesmo). */
export async function salvarColaborador(c: ColaboradorForm): Promise<string> {
  if (isDemo()) {
    const s = demo()
    const id = c.id ?? novoId()
    if (c.id) s.colaboradores = s.colaboradores.map((x) => (x.id === c.id ? { ...x, ...c, id: x.id } : x))
    else s.colaboradores.push({ ...c, id })
    avisarDemo()
    return id
  }
  const { id, ...dados } = c
  const gravar = (d: Partial<typeof dados>) => id
    ? supabase.from('colaboradores').update({ ...d, updated_at: new Date().toISOString() }).eq('id', id).select('id')
    : supabase.from('colaboradores').insert(d as typeof dados).select('id')
  let res = await gravar(dados)
  if (semColuna(res.error)) {
    if (dados.dia_semana_pagamento != null) {
      throw new Error('O dia da semana do pagamento ainda não está liberado no banco (falta aplicar a atualização 20261222070000). Deixe em branco por enquanto.')
    }
    const { dia_semana_pagamento: _, ...resto } = dados
    res = await gravar(resto)
  }
  const rows = must(res)
  return id ?? rows[0]?.id ?? ''
}

// ───────────── Escala ─────────────

export async function listarEscala(ini: string, fim: string): Promise<Escala[]> {
  if (isDemo()) return demo().escala.filter((e) => e.data >= ini && e.data <= fim).map((e) => ({ ...e }))
  const rows = must(await supabase.from('escala').select(COLS_ESCALA).gte('data', ini).lte('data', fim).order('data').limit(5000))
  return rows.map((r) => ({ ...r, valor: num(r.valor) }) as Escala)
}

export type TurnoForm = NovoTurno & { id?: string }
export async function salvarTurno(t: TurnoForm): Promise<void> {
  if (isDemo()) {
    const s = demo()
    const dup = s.escala.find((e) => e.id !== t.id && e.colaborador_id === t.colaborador_id && e.data === t.data && e.turno === t.turno)
    if (dup) throw new Error('Já existe esse turno para essa pessoa nesse dia.')
    if (t.id) s.escala = s.escala.map((e) => (e.id === t.id ? { ...e, ...t, id: e.id } : e))
    else s.escala.push({ ...t, id: novoId(), pagamento_id: null })
    return avisarDemo()
  }
  const { id, ...dados } = t
  const res = id ? await supabase.from('escala').update(dados).eq('id', id).select('id') : await supabase.from('escala').insert(dados).select('id')
  if (res.error?.code === '23505') throw new Error('Já existe esse turno para essa pessoa nesse dia.')
  must(res)
}

export async function mudarStatus(id: string, status: StatusEscala): Promise<void> {
  if (isDemo()) {
    const s = demo()
    s.escala = s.escala.map((e) => (e.id === id ? { ...e, status } : e))
    return avisarDemo()
  }
  must(await supabase.from('escala').update({ status }).eq('id', id).select('id'))
}

export async function excluirTurno(id: string): Promise<void> {
  if (isDemo()) {
    const s = demo()
    s.escala = s.escala.filter((e) => e.id !== id)
    return avisarDemo()
  }
  must(await supabase.from('escala').delete().eq('id', id).select('id'))
}

/** Insere vários turnos; os que já existem (mesma pessoa, dia e turno) são ignorados. Devolve quantos entraram. */
export async function inserirTurnos(rows: NovoTurno[]): Promise<number> {
  if (!rows.length) return 0
  if (isDemo()) {
    const s = demo()
    const ja = new Set(s.escala.map((e) => `${e.colaborador_id}|${e.data}|${e.turno}`))
    let n = 0
    for (const r of rows) {
      const k = `${r.colaborador_id}|${r.data}|${r.turno}`
      if (ja.has(k)) continue
      ja.add(k)
      s.escala.push({ ...r, id: novoId(), pagamento_id: null })
      n++
    }
    avisarDemo()
    return n
  }
  const res = must(await supabase.from('escala').upsert(rows, { onConflict: 'colaborador_id,data,turno', ignoreDuplicates: true }).select('id'))
  return res.length
}

// ───────────── Pagamentos ─────────────

export async function listarPagamentos(desde: string): Promise<PagamentoEquipe[]> {
  if (isDemo()) return demo().pagamentos.filter((p) => p.periodo_fim >= desde || p.status === 'aberto').map((p) => ({ ...p }))
  const pags = must(await supabase.from('pagamentos_equipe').select(COLS_PAG).or(`periodo_fim.gte.${desde},status.eq.aberto`).order('data_prevista', { ascending: false }).limit(500))
  const ids = pags.map((p) => p.conta_a_pagar_id).filter((x): x is string => !!x)
  const contas = ids.length
    ? must(await supabase.from('contas_a_pagar').select('id, status, pago_automaticamente, data_pagamento').in('id', ids))
    : []
  const porId = new Map(contas.map((c) => [c.id, c]))
  return pags.map((p) => {
    const c = p.conta_a_pagar_id ? porId.get(p.conta_a_pagar_id) : undefined
    return { ...p, valor: Number(p.valor), conta: c ? { status: c.status, pago_automaticamente: c.pago_automaticamente, data_pagamento: c.data_pagamento } : null } as PagamentoEquipe
  })
}

/**
 * Gera o pagamento: cria a conta a pagar (entra na projeção de caixa), o registro em pagamentos_equipe
 * e marca as linhas da escala com o pagamento, para não pagar duas vezes.
 */
export async function gerarPagamento(calc: CalculoPagamento, data_prevista: string, observacao: string | null): Promise<void> {
  if (calc.total == null || calc.total <= 0) throw new Error('Não há valor a pagar.')
  const c = calc.colaborador
  const valor = calc.total
  if (isDemo()) {
    const s = demo()
    const id = novoId()
    s.pagamentos.unshift({ id, colaborador_id: c.id, periodo_ini: calc.periodo.ini, periodo_fim: calc.periodo.fim, valor, data_prevista, data_pagamento: null, status: 'aberto', conta_a_pagar_id: null, extrato_id: null, observacao, conta: null })
    const ids = new Set(calc.escalaIds)
    s.escala = s.escala.map((e) => (ids.has(e.id) && !e.pagamento_id ? { ...e, pagamento_id: id } : e))
    return avisarDemo()
  }
  const descricao = `Equipe: ${c.nome} (${dateBR(calc.periodo.ini).slice(0, 5)} a ${dateBR(calc.periodo.fim)})`
  const contaRes = await supabase.from('contas_a_pagar').insert({
    descricao, categoria: 'Equipe', valor, data_emissao: today(), data_vencimento: data_prevista, status: 'aberto',
    forma_pagamento: 'Pix', origem: 'equipe', colaborador_id: c.id, observacoes: observacao,
  }).select('id').single()
  const conta = contaRes.data
  if (contaRes.error || !conta) throw new Error(contaRes.error?.message ?? 'Falha ao gravar a conta a pagar.')
  const pag = await supabase.from('pagamentos_equipe').insert({
    colaborador_id: c.id, periodo_ini: calc.periodo.ini, periodo_fim: calc.periodo.fim, valor, data_prevista, status: 'aberto',
    conta_a_pagar_id: conta.id, observacao,
  }).select('id').single()
  if (pag.error || !pag.data) {
    await supabase.from('contas_a_pagar').delete().eq('id', conta.id)
    throw new Error(pag.error?.message ?? 'Falha ao gravar o pagamento.')
  }
  if (calc.escalaIds.length) {
    must(await supabase.from('escala').update({ pagamento_id: pag.data.id }).in('id', calc.escalaIds).is('pagamento_id', null).select('id'))
  }
}

export async function marcarPago(p: PagamentoEquipe, data: string): Promise<void> {
  if (isDemo()) {
    const s = demo()
    s.pagamentos = s.pagamentos.map((x) => (x.id === p.id ? { ...x, status: 'pago', data_pagamento: data } : x))
    return avisarDemo()
  }
  must(await supabase.from('pagamentos_equipe').update({ status: 'pago', data_pagamento: data }).eq('id', p.id).select('id'))
  if (p.conta_a_pagar_id) must(await supabase.from('contas_a_pagar').update({ status: 'pago', data_pagamento: data, updated_at: new Date().toISOString() }).eq('id', p.conta_a_pagar_id).select('id'))
}

/** Cancela o pagamento, a conta a pagar vinculada e libera os dias da escala para um novo cálculo. */
export async function cancelarPagamento(p: PagamentoEquipe): Promise<void> {
  if (isDemo()) {
    const s = demo()
    s.pagamentos = s.pagamentos.map((x) => (x.id === p.id ? { ...x, status: 'cancelado' } : x))
    s.escala = s.escala.map((e) => (e.pagamento_id === p.id ? { ...e, pagamento_id: null } : e))
    return avisarDemo()
  }
  must(await supabase.from('escala').update({ pagamento_id: null }).eq('pagamento_id', p.id).select('id'))
  must(await supabase.from('pagamentos_equipe').update({ status: 'cancelado' }).eq('id', p.id).select('id'))
  if (p.conta_a_pagar_id) must(await supabase.from('contas_a_pagar').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('id', p.conta_a_pagar_id).select('id'))
}

// ───────────── Extrato (somente leitura) ─────────────

/** Saídas do extrato dos últimos `dias` cuja descrição contém algum dos nomes (filtro fino em pixDoColaborador). */
export async function listarSaidasComNomes(nomes: string[], dias = 60): Promise<MovimentoPix[]> {
  const desde = addDays(today(), -dias)
  if (isDemo()) return demo().extrato.filter((m) => m.data >= desde)
  const limpos = [...new Set(nomes.map((n) => n.replace(/[^a-z]/gi, '')).filter((n) => n.length >= 3))]
  if (!limpos.length) return []
  const rows = must(await supabase.from('extrato_bancario').select('id, data, descricao, valor, grupo')
    .lt('valor', 0).gte('data', desde).or(limpos.map((n) => `descricao.ilike.%${n}%`).join(',')).order('data', { ascending: false }).limit(1000))
  return rows.map((r) => ({ ...r, valor: Number(r.valor) }))
}

// ───────────── Tempo real ─────────────

/** Recarrega quando a escala ou os pagamentos mudam (inclusive em outro aparelho). Devolve a função para parar. */
export function assinarMudancas(tabelas: ('escala' | 'pagamentos_equipe' | 'colaboradores')[], aoMudar: () => void): () => void {
  if (isDemo()) {
    ouvintesDemo.add(aoMudar)
    return () => { ouvintesDemo.delete(aoMudar) }
  }
  let t: ReturnType<typeof setTimeout> | undefined
  const avisar = () => { clearTimeout(t); t = setTimeout(aoMudar, 250) }
  const ch = supabase.channel(`equipe-${tabelas.join('-')}-${Math.random().toString(36).slice(2, 8)}`)
  for (const table of tabelas) ch.on('postgres_changes', { event: '*', schema: 'public', table }, avisar)
  ch.subscribe()
  return () => { clearTimeout(t); supabase.removeChannel(ch) }
}
