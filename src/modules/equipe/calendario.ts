// Regras puras do calendário da equipe: semanas, grade do mês, status, escala repetida e cobertura mínima.
import { addDays, parseYmd, ymd } from '../../lib/format'
import { TURNOS_ORDEM, type Escala, type StatusEscala, type Turno } from './tipos'

/** 0 = segunda … 6 = domingo. */
export function diaDaSemana(data: string): number {
  return (parseYmd(data).getDay() + 6) % 7
}

/** Segunda-feira da semana da data. */
export function inicioSemana(data: string): string {
  return addDays(data, -diaDaSemana(data))
}

/** Os 7 dias (segunda a domingo) da semana que contém a data. */
export function diasDaSemana(data: string): string[] {
  const ini = inicioSemana(data)
  return Array.from({ length: 7 }, (_, i) => addDays(ini, i))
}

export function inicioMes(data: string): string {
  return `${data.slice(0, 7)}-01`
}
export function fimMes(data: string): string {
  const d = parseYmd(inicioMes(data))
  return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}
export function diasNoMes(data: string): number {
  return Number(fimMes(data).slice(8, 10))
}
/** Soma meses mantendo o dia 1 (para navegar no calendário). */
export function addMeses(data: string, n: number): string {
  const d = parseYmd(inicioMes(data))
  return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1))
}

export type DiaGrade = { data: string; doMes: boolean }
/** Grade do mês em semanas (segunda a domingo), completando com dias dos meses vizinhos. */
export function gradeMes(data: string): DiaGrade[][] {
  const ini = inicioSemana(inicioMes(data))
  const fim = addDays(inicioSemana(fimMes(data)), 6)
  const mes = data.slice(0, 7)
  const semanas: DiaGrade[][] = []
  for (let d = ini; d <= fim; d = addDays(d, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => {
      const dia = addDays(d, i)
      return { data: dia, doMes: dia.slice(0, 7) === mes }
    }))
  }
  return semanas
}

/** Turnos de cada colaborador em cada dia: chave `${colaborador_id}|${data}`. */
export function indexarEscala(escala: Escala[]): Map<string, Escala[]> {
  const m = new Map<string, Escala[]>()
  for (const e of escala) {
    const k = `${e.colaborador_id}|${e.data}`
    const l = m.get(k) ?? []
    l.push(e)
    m.set(k, l)
  }
  for (const l of m.values()) l.sort((a, b) => TURNOS_ORDEM.indexOf(a.turno) - TURNOS_ORDEM.indexOf(b.turno))
  return m
}

const CICLO: StatusEscala[] = ['previsto', 'presente', 'falta', 'folga']
/** Toque rápido: previsto → presente → falta → folga → previsto. Férias e atestado não giram (null = abrir o editor). */
export function proximoStatus(s: StatusEscala): StatusEscala | null {
  const i = CICLO.indexOf(s)
  return i < 0 ? null : CICLO[(i + 1) % CICLO.length]
}

/** Conta como alguém trabalhando no turno (para cobertura e custo previsto). */
export const trabalha = (s: StatusEscala) => s === 'previsto' || s === 'presente'

// ───────────── Escala padrão e repetição ─────────────

export type PadraoDia = { dia: number; turno: Turno; inicio: string; fim: string }
export type NovoTurno = Pick<Escala, 'colaborador_id' | 'data' | 'turno' | 'hora_inicio' | 'hora_fim' | 'status' | 'valor' | 'observacao'>

const chaveTurno = (e: { colaborador_id: string; data: string; turno: string }) => `${e.colaborador_id}|${e.data}|${e.turno}`

/**
 * Gera a escala de N semanas a partir da semana de `inicio`, seguindo os dias fixos do colaborador.
 * Não repete turnos que já existem (único por colaborador, data e turno) e pula datas antes de `aPartirDe`.
 */
export function gerarEscalaRepetida(
  colaboradorId: string, padrao: PadraoDia[], inicio: string, semanas: number, existentes: Escala[], aPartirDe?: string,
): NovoTurno[] {
  const ja = new Set(existentes.map(chaveTurno))
  const seg = inicioSemana(inicio)
  const out: NovoTurno[] = []
  for (let s = 0; s < Math.max(0, semanas); s++) {
    for (const p of [...padrao].sort((a, b) => a.dia - b.dia)) {
      const data = addDays(seg, s * 7 + p.dia)
      if (aPartirDe && data < aPartirDe) continue
      const novo: NovoTurno = { colaborador_id: colaboradorId, data, turno: p.turno, hora_inicio: p.inicio || null, hora_fim: p.fim || null, status: 'previsto', valor: null, observacao: null }
      const k = chaveTurno(novo)
      if (ja.has(k)) continue
      ja.add(k)
      out.push(novo)
    }
  }
  return out
}

/**
 * Copia os turnos da semana anterior para a semana de `destino` (status volta a "previsto";
 * folgas, férias e atestados são copiados como estão). Não duplica o que já existe.
 */
export function copiarSemanaAnterior(escala: Escala[], destino: string): NovoTurno[] {
  const ini = inicioSemana(destino)
  const iniAnt = addDays(ini, -7)
  const ja = new Set(escala.map(chaveTurno))
  const out: NovoTurno[] = []
  for (const e of escala) {
    if (e.data < iniAnt || e.data >= ini) continue
    const novo: NovoTurno = {
      colaborador_id: e.colaborador_id, data: addDays(e.data, 7), turno: e.turno, hora_inicio: e.hora_inicio, hora_fim: e.hora_fim,
      status: trabalha(e.status) || e.status === 'falta' ? 'previsto' : e.status, valor: e.valor, observacao: null,
    }
    const k = chaveTurno(novo)
    if (ja.has(k)) continue
    ja.add(k)
    out.push(novo)
  }
  return out
}

// ───────────── Cobertura mínima ─────────────

/** Pessoas necessárias por dia da semana (0 = segunda) e turno. */
export type Necessidade = Record<number, Partial<Record<Exclude<Turno, 'integral'>, number>>>
export const TURNOS_COBERTURA: Exclude<Turno, 'integral'>[] = ['almoco', 'tarde', 'noite']

export type FaltaGente = { turno: Exclude<Turno, 'integral'>; precisa: number; tem: number }

/** Para cada data, os turnos com menos gente que o necessário. "Integral" cobre todos os turnos. */
export function cobertura(escala: Escala[], datas: string[], necessidade: Necessidade, ativos?: Set<string>): Map<string, FaltaGente[]> {
  const out = new Map<string, FaltaGente[]>()
  for (const data of datas) {
    const nec = necessidade[diaDaSemana(data)] ?? {}
    const doDia = escala.filter((e) => e.data === data && trabalha(e.status) && (!ativos || ativos.has(e.colaborador_id)))
    const faltas: FaltaGente[] = []
    for (const t of TURNOS_COBERTURA) {
      const precisa = nec[t] ?? 0
      if (!precisa) continue
      const pessoas = new Set(doDia.filter((e) => e.turno === t || e.turno === 'integral').map((e) => e.colaborador_id))
      if (pessoas.size < precisa) faltas.push({ turno: t, precisa, tem: pessoas.size })
    }
    if (faltas.length) out.set(data, faltas)
  }
  return out
}

/** Horário "18:00:00" → "18:00". */
export const hora = (h: string | null | undefined) => (h ? h.slice(0, 5) : '')
