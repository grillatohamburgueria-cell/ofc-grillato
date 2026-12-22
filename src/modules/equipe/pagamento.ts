// Regras puras de pagamento da equipe: períodos, cálculo por colaborador, data prevista,
// custo previsto no caixa e conferência com o extrato.
import { addDays, parseYmd, ymd } from '../../lib/format'
import { diasNoMes, fimMes, inicioMes, inicioSemana, trabalha } from './calendario'
import { recebePorDia, type Colaborador, type Escala, type MovimentoPix, type PagamentoEquipe } from './tipos'

export type Periodo = { ini: string; fim: string }
export type TipoPeriodo = 'semana' | 'semana_passada' | 'quinzena' | 'mes' | 'mes_passado' | 'livre'
export const TIPOS_PERIODO: Record<TipoPeriodo, string> = {
  semana: 'Esta semana', semana_passada: 'Semana passada', quinzena: 'Quinzena', mes: 'Este mês', mes_passado: 'Mês passado', livre: 'Livre',
}

export function periodoPreset(tipo: Exclude<TipoPeriodo, 'livre'>, hoje: string): Periodo {
  switch (tipo) {
    case 'semana': { const ini = inicioSemana(hoje); return { ini, fim: addDays(ini, 6) } }
    case 'semana_passada': { const ini = addDays(inicioSemana(hoje), -7); return { ini, fim: addDays(ini, 6) } }
    case 'quinzena': {
      const m = inicioMes(hoje)
      return Number(hoje.slice(8, 10)) <= 15 ? { ini: m, fim: addDays(m, 14) } : { ini: addDays(m, 15), fim: fimMes(hoje) }
    }
    case 'mes': return { ini: inicioMes(hoje), fim: fimMes(hoje) }
    case 'mes_passado': { const fim = addDays(inicioMes(hoje), -1); return { ini: inicioMes(fim), fim } }
  }
}

/** Fração de mês coberta pelo período (somando mês a mês: dias no período ÷ dias do mês). */
export function fracaoDeMes(p: Periodo): number {
  if (p.fim < p.ini) return 0
  let f = 0
  let d = p.ini
  while (d <= p.fim) {
    const fimDoMes = fimMes(d)
    const ate = p.fim < fimDoMes ? p.fim : fimDoMes
    const dias = Number(ate.slice(8, 10)) - Number(d.slice(8, 10)) + 1
    f += dias / diasNoMes(d)
    d = addDays(ate, 1)
  }
  return f
}

export type Opcoes = {
  /** Conta turnos "previsto" já passados (sem marcação de presença) como trabalhados. */
  contarPrevistos?: boolean
  /** Mensalistas: desconta salário ÷ 30 por falta. */
  descontarFaltas?: boolean
}

export type CalculoPagamento = {
  colaborador: Colaborador
  periodo: Periodo
  /** Turnos que entram no pagamento (diaristas) — cada turno vale uma diária. */
  turnosPagos: number
  diasTrabalhados: number
  faltas: number
  folgas: number
  /** Férias e atestados. */
  afastamentos: number
  /** Turnos "previsto" em dias que já passaram, sem marcação. */
  semMarcacao: number
  /** Turnos ainda por vir no período. */
  futuros: number
  /** Turnos do período que já estão em um pagamento gerado. */
  jaPagos: number
  valorDias: number | null
  salarioProporcional: number | null
  descontoFaltas: number
  /** null = falta dado (diária ou salário não cadastrado). */
  total: number | null
  /** Linhas da escala que recebem o pagamento_id ao gerar. */
  escalaIds: string[]
  regra: string
  lacunas: string[]
}

/** Valor de um turno: o valor do dia, senão a diária do colaborador; null se nenhum estiver cadastrado. */
export const valorTurno = (e: Pick<Escala, 'valor'>, c: Pick<Colaborador, 'valor_diaria'>) => e.valor ?? c.valor_diaria ?? null

export function calcularPagamento(c: Colaborador, escala: Escala[], periodo: Periodo, hoje: string, op: Opcoes = {}): CalculoPagamento {
  const linhas = escala.filter((e) => e.colaborador_id === c.id && e.data >= periodo.ini && e.data <= periodo.fim)
  const livres = linhas.filter((e) => !e.pagamento_id)
  const conta = (e: Escala) => e.status === 'presente' || (op.contarPrevistos && e.status === 'previsto' && e.data < hoje)
  const pagos = livres.filter(conta)
  const dias = (l: Escala[]) => new Set(l.map((e) => e.data)).size
  const lacunas: string[] = []
  const base = {
    colaborador: c, periodo,
    diasTrabalhados: dias(linhas.filter((e) => e.status === 'presente' || (op.contarPrevistos && e.status === 'previsto' && e.data < hoje))),
    faltas: dias(linhas.filter((e) => e.status === 'falta')),
    folgas: dias(linhas.filter((e) => e.status === 'folga')),
    afastamentos: dias(linhas.filter((e) => e.status === 'ferias' || e.status === 'atestado')),
    semMarcacao: linhas.filter((e) => e.status === 'previsto' && e.data < hoje && !e.pagamento_id).length,
    futuros: linhas.filter((e) => e.status === 'previsto' && e.data >= hoje).length,
    jaPagos: linhas.filter((e) => e.pagamento_id).length,
  }

  if (recebePorDia(c.vinculo)) {
    let soma = 0
    let semValor = 0
    for (const e of pagos) {
      const v = valorTurno(e, c)
      if (v == null) semValor++
      else soma += v
    }
    if (semValor) lacunas.push(`${semValor} turno(s) sem valor: cadastre a diária de ${c.nome} ou o valor do dia na escala.`)
    if (base.semMarcacao && !op.contarPrevistos) lacunas.push(`${base.semMarcacao} turno(s) já passaram sem marcar presença ou falta.`)
    const valorDias = semValor ? null : Math.round(soma * 100) / 100
    return {
      ...base, turnosPagos: pagos.length, valorDias, salarioProporcional: null, descontoFaltas: 0, total: valorDias,
      escalaIds: pagos.map((e) => e.id),
      regra: `${pagos.length} turno(s) presente(s) × diária`,
      lacunas,
    }
  }

  // Mensalista: salário proporcional aos dias do período.
  const frac = fracaoDeMes(periodo)
  const sal = c.salario_mensal
  if (sal == null) lacunas.push(`Salário de ${c.nome} não cadastrado.`)
  const prop = sal == null ? null : Math.round(sal * frac * 100) / 100
  const desconto = sal != null && op.descontarFaltas ? Math.round((sal / 30) * base.faltas * 100) / 100 : 0
  const total = prop == null ? null : Math.max(0, Math.round((prop - desconto) * 100) / 100)
  return {
    ...base, turnosPagos: 0, valorDias: null, salarioProporcional: prop, descontoFaltas: desconto, total,
    escalaIds: livres.map((e) => e.id),
    regra: frac >= 0.999 && frac <= 1.001 ? 'Salário do mês' : `Salário × ${Math.round(frac * 1000) / 10}% do mês`,
    lacunas,
  }
}

/** Dia `dia` do mês de `data`, limitado ao fim do mês (dia 31 em fevereiro vira 28/29). */
function diaNoMes(data: string, dia: number): string {
  const n = Math.min(dia, diasNoMes(data))
  return `${data.slice(0, 7)}-${String(n).padStart(2, '0')}`
}

/**
 * Data prevista do pagamento.
 * - Semanal com dia da semana cadastrado: o próximo desse dia da semana DEPOIS do fim do período
 *   (semana de segunda a domingo, pagamento na terça → a terça seguinte; nunca no próprio último dia).
 * - Com dia de pagamento (dia do mês): a próxima ocorrência desse dia depois do fim do período
 *   (salário de dezembro com dia 5 → 5 de janeiro).
 * - Sem nenhum dos dois: o dia seguinte ao fim do período.
 */
export function dataPrevista(
  c: Pick<Colaborador, 'dia_pagamento'> & Partial<Pick<Colaborador, 'pagamento_frequencia' | 'dia_semana_pagamento'>>,
  periodoFim: string,
): string {
  const dow = c.dia_semana_pagamento
  if (c.pagamento_frequencia === 'semanal' && dow != null && dow >= 0 && dow <= 6) {
    const fimDow = parseYmd(periodoFim).getDay()
    const faltam = ((dow - fimDow + 7) % 7) || 7
    return addDays(periodoFim, faltam)
  }
  if (!c.dia_pagamento) return addDays(periodoFim, 1)
  let d = diaNoMes(periodoFim, c.dia_pagamento)
  if (d <= periodoFim) {
    const prox = parseYmd(inicioMes(periodoFim))
    d = diaNoMes(ymd(new Date(prox.getFullYear(), prox.getMonth() + 1, 1)), c.dia_pagamento)
  }
  return d
}

/** Pagamento já gerado que cobre (parte de) o período. */
export function pagamentosNoPeriodo(pags: PagamentoEquipe[], colaboradorId: string, p: Periodo) {
  return pags.filter((x) => x.colaborador_id === colaboradorId && x.status !== 'cancelado' && x.periodo_ini <= p.fim && x.periodo_fim >= p.ini)
}

export type Situacao = 'aberto' | 'atrasado' | 'pago_auto' | 'pago' | 'cancelado'
/** Pago automaticamente = achado no extrato (pelo pagamento ou pela conta a pagar vinculada). */
export function situacao(p: PagamentoEquipe, hoje: string): Situacao {
  if (p.status === 'cancelado') return 'cancelado'
  if (p.status === 'pago') return p.extrato_id || p.conta?.pago_automaticamente ? 'pago_auto' : 'pago'
  if (p.conta && p.conta.status === 'pago') return p.conta.pago_automaticamente ? 'pago_auto' : 'pago'
  return p.data_prevista < hoje ? 'atrasado' : 'aberto'
}
export const SITUACOES: Record<Situacao, string> = {
  aberto: 'Em aberto', atrasado: 'Atrasado', pago_auto: 'Pago · baixa pelo extrato', pago: 'Pago · baixa manual', cancelado: 'Cancelado',
}

// ───────────── Custo previsto no caixa ─────────────

export type ItemCusto = { tipo: 'gerado' | 'devido' | 'escala' | 'salario'; colaboradorId: string; data: string; valor: number | null; detalhe: string }
export type CustoPrevisto = {
  ini: string; fim: string
  total: number
  porTipo: Record<ItemCusto['tipo'], number>
  itens: ItemCusto[]
  lacunas: string[]
}

/**
 * Quanto a equipe deve tirar do caixa entre hoje e hoje + (dias − 1):
 * - pagamentos já gerados em aberto (já estão nas contas a pagar e na projeção de caixa);
 * - dias já trabalhados (presente) ainda sem pagamento gerado;
 * - turnos previstos na escala (diaristas, freelancers, motoboys);
 * - salários cujo dia de pagamento cai na janela e ainda não foram gerados.
 */
export function custoPrevisto(colabs: Colaborador[], escala: Escala[], pags: PagamentoEquipe[], hoje: string, dias = 30): CustoPrevisto {
  const fim = addDays(hoje, dias - 1)
  const itens: ItemCusto[] = []
  const lacunas: string[] = []
  const porId = new Map(colabs.map((c) => [c.id, c]))

  for (const p of pags) {
    const s = situacao(p, hoje)
    if ((s === 'aberto' || s === 'atrasado') && p.data_prevista <= fim) {
      itens.push({ tipo: 'gerado', colaboradorId: p.colaborador_id, data: p.data_prevista, valor: p.valor, detalhe: s === 'atrasado' ? 'Pagamento gerado, atrasado' : 'Pagamento gerado' })
    }
  }
  let semValor = 0
  for (const e of escala) {
    const c = porId.get(e.colaborador_id)
    if (!c || !c.ativo || !recebePorDia(c.vinculo) || e.pagamento_id) continue
    const devido = e.status === 'presente' && e.data < hoje
    const futuro = trabalha(e.status) && e.data >= hoje && e.data <= fim
    if (!devido && !futuro) continue
    const v = valorTurno(e, c)
    if (v == null) semValor++
    itens.push({ tipo: devido ? 'devido' : 'escala', colaboradorId: c.id, data: e.data, valor: v, detalhe: devido ? 'Trabalhado, ainda não pago' : 'Previsto na escala' })
  }
  if (semValor) lacunas.push(`${semValor} turno(s) sem valor de diária: não entram no total.`)

  for (const c of colabs) {
    if (!c.ativo || recebePorDia(c.vinculo)) continue
    if (c.salario_mensal == null || !c.dia_pagamento) {
      lacunas.push(`${c.nome}: ${c.salario_mensal == null ? 'salário' : 'dia de pagamento'} não cadastrado.`)
      continue
    }
    for (let m = inicioMes(hoje); m <= fim; m = addDays(fimMes(m), 1)) {
      const d = diaNoMes(m, c.dia_pagamento)
      if (d < hoje || d > fim) continue
      const jaGerado = pags.some((p) => p.colaborador_id === c.id && p.status !== 'cancelado' && Math.abs(parseYmd(p.data_prevista).getTime() - parseYmd(d).getTime()) <= 10 * 86400000)
      if (jaGerado) continue
      itens.push({ tipo: 'salario', colaboradorId: c.id, data: d, valor: c.salario_mensal, detalhe: 'Salário a gerar' })
    }
  }
  itens.sort((a, b) => a.data.localeCompare(b.data))
  const porTipo = { gerado: 0, devido: 0, escala: 0, salario: 0 }
  for (const i of itens) if (i.valor != null) porTipo[i.tipo] += i.valor
  const total = Math.round((porTipo.gerado + porTipo.devido + porTipo.escala + porTipo.salario) * 100) / 100
  return { ini: hoje, fim, total, porTipo, itens, lacunas }
}

// ───────────── Conferência com o extrato ─────────────

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Primeiro nome em minúsculas, sem acento; null se for genérico demais para buscar no extrato. */
export function primeiroNome(nome: string): string | null {
  const p = semAcento(nome.trim().split(/\s+/)[0] ?? '').replace(/[^a-z]/g, '')
  if (p.length < 3 || ['diarista', 'freelancer', 'motoboy', 'freela', 'novo', 'nova'].includes(p)) return null
  return p
}

/** Saídas do extrato com o primeiro nome do colaborador como palavra na descrição. */
export function pixDoColaborador(nome: string, movimentos: MovimentoPix[]): MovimentoPix[] {
  const p = primeiroNome(nome)
  if (!p) return []
  const re = new RegExp(`(^|[^a-z])${p}([^a-z]|$)`)
  return movimentos.filter((m) => m.valor < 0 && m.grupo !== 'transferencia_interna' && re.test(semAcento(m.descricao ?? '')))
    .sort((a, b) => b.data.localeCompare(a.data))
}
