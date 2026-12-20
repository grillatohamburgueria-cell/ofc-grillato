// Regras de cálculo do financeiro. Tudo aqui é função pura (sem banco), com teste em calculos.test.ts.
import type { Compromisso, Movimento, ProjecaoDia } from '../../domain/contratos'
import { addDays, parseYmd, ymd } from '../../lib/format'

const cents = (v: number) => Math.round(v * 100) / 100

/** Compromisso que ainda vai mexer no caixa (não pago, não cancelado). */
export const pendente = (c: Compromisso) => c.status === 'aberto' || c.status === 'atrasado'

/** aberto/atrasado conforme a data de hoje. Pago e cancelado ficam como estão. */
export function statusPorData(status: Compromisso['status'], vencimento: string, hoje: string): Compromisso['status'] {
  if (status === 'pago' || status === 'cancelado') return status
  return vencimento < hoje ? 'atrasado' : 'aberto'
}

/**
 * Projeta o saldo dia a dia, de hoje até hoje + dias (inclusive).
 * - Compromissos vencidos e não pagos entram no dia de hoje (precisam ser pagos já).
 * - Recebíveis com data anterior a hoje NÃO entram: dinheiro que já deveria ter caído
 *   e não caiu é incerto (por prudência fica fora da projeção).
 * - Itens depois do horizonte ficam fora.
 */
export function projetar(
  saldoInicial: number,
  compromissos: Compromisso[],
  hoje: string,
  dias: number,
  recebiveisPrevistos: { data: string; valor: number }[] = [],
): ProjecaoDia[] {
  const n = Math.max(0, Math.floor(dias))
  const fim = addDays(hoje, n)
  const ent = new Map<string, number>()
  const sai = new Map<string, number>()
  const soma = (m: Map<string, number>, d: string, v: number) => m.set(d, (m.get(d) ?? 0) + v)

  for (const c of compromissos) {
    if (!pendente(c)) continue
    const d = c.vencimento < hoje ? hoje : c.vencimento
    if (d > fim) continue
    soma(c.tipo === 'pagar' ? sai : ent, d, Math.abs(c.valor))
  }
  for (const r of recebiveisPrevistos) {
    if (r.data < hoje || r.data > fim) continue
    soma(ent, r.data, r.valor)
  }

  const out: ProjecaoDia[] = []
  let saldo = saldoInicial
  for (let i = 0; i <= n; i++) {
    const d = addDays(hoje, i)
    const e = cents(ent.get(d) ?? 0)
    const s = cents(sai.get(d) ?? 0)
    saldo = cents(saldo + e - s)
    out.push({ data: d, entradas: e, saidas: s, saldo })
  }
  return out
}

/** Primeira data em que o saldo projetado fica abaixo de zero, ou null. */
export function dataCaixaNegativo(p: ProjecaoDia[]): string | null {
  return p.find((d) => cents(d.saldo) < 0)?.data ?? null
}

/** Menor saldo da projeção (para dizer quanto falta). */
export function menorSaldo(p: ProjecaoDia[]): ProjecaoDia | null {
  return p.reduce<ProjecaoDia | null>((m, d) => (m == null || d.saldo < m.saldo ? d : m), null)
}

// ───────────── Custos fixos do plano → compromissos previstos ─────────────

export type ItemPlano = { id: string; nome: string; valor: number; dia_vencimento: number; ativo: boolean; forma_pagamento?: string | null }

/** Gera as próximas ocorrências mensais (de hoje até hoje + dias) de cada custo fixo ativo. */
export function previstosDoPlano(itens: ItemPlano[], hoje: string, dias: number): Compromisso[] {
  const fim = addDays(hoje, dias)
  const out: Compromisso[] = []
  const h = parseYmd(hoje)
  for (const it of itens) {
    if (!it.ativo || !(it.valor > 0) || !(it.dia_vencimento >= 1)) continue
    for (let k = 0; k < 24; k++) {
      const ano = h.getFullYear()
      const mes = h.getMonth() + k
      const ultimo = new Date(ano, mes + 1, 0).getDate()
      const d = ymd(new Date(ano, mes, Math.min(it.dia_vencimento, ultimo)))
      if (d > fim) break
      if (d < hoje) continue
      out.push({
        id: `plano-${it.id}-${d}`,
        tipo: 'pagar',
        descricao: it.nome,
        categoria: 'Custo fixo (plano)',
        valor: it.valor,
        vencimento: d,
        status: 'aberto',
        origem: 'plano_custos_fixos',
      })
    }
  }
  return out
}

/**
 * Remove previstos que já parecem lançados como conta: mesma direção, mesmo mês e
 * valor igual (diferença até 1%). Evita contar a mesma parcela duas vezes.
 */
export function semPrevistosJaLancados(previstos: Compromisso[], lancados: Compromisso[]): Compromisso[] {
  return previstos.filter((p) => !lancados.some((l) =>
    l.tipo === p.tipo && l.vencimento.slice(0, 7) === p.vencimento.slice(0, 7) &&
    Math.abs(l.valor - p.valor) <= Math.max(0.01, p.valor * 0.01)))
}

// ───────────── Lançamentos: classificação, duplicidade e sinais ─────────────

const norm = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

/** Retirada do dono ou transferência entre contas, pelo texto (categoria/descrição). */
export function grupoEspecial(texto: string): 'retirada' | 'transferencia' | null {
  const t = norm(texto)
  if (/\b(transferencia|transf|entre contas|ted propria|aplicacao|resgate)\b/.test(t)) return 'transferencia'
  if (/\b(retirada|pro labore|prolabore|sangria|saque|distribuicao de lucro|retirada socio)\b/.test(t)) return 'retirada'
  return null
}

/** Semelhança simples entre descrições (0 a 1): palavras em comum, ou uma contém a outra. */
export function semelhanca(a: string | null, b: string | null): number {
  const x = norm(a), y = norm(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.includes(y) || y.includes(x)) return 0.9
  const pa = new Set(x.split(' ').filter((w) => w.length > 2))
  const pb = new Set(y.split(' ').filter((w) => w.length > 2))
  if (!pa.size || !pb.size) return 0
  let comum = 0
  pa.forEach((w) => { if (pb.has(w) || [...pb].some((v) => v.startsWith(w) || w.startsWith(v))) comum++ })
  return comum / Math.max(pa.size, pb.size)
}

const diasEntre = (a: string, b: string) => Math.abs(Math.round((parseYmd(a).getTime() - parseYmd(b).getTime()) / 86400000))

/**
 * Possíveis pagamentos duplicados: saídas com o mesmo valor, descrição parecida
 * e até 3 dias de distância. Devolve os ids marcados e com quem cada um se parece.
 */
export function possiveisDuplicados(itens: Movimento[], janelaDias = 3): Map<string, string> {
  const marc = new Map<string, string>()
  const saidas = itens.filter((m) => m.valor < 0 && m.grupo !== 'transferencia').sort((a, b) => a.data.localeCompare(b.data))
  for (let i = 0; i < saidas.length; i++) {
    for (let j = i + 1; j < saidas.length; j++) {
      const a = saidas[i], b = saidas[j]
      if (diasEntre(a.data, b.data) > janelaDias) break
      if (Math.abs(a.valor - b.valor) > 0.009) continue
      if (semelhanca(a.descricao, b.descricao) < 0.5) continue
      if (!marc.has(a.id)) marc.set(a.id, b.id)
      if (!marc.has(b.id)) marc.set(b.id, a.id)
    }
  }
  return marc
}

/**
 * Junta movimentos de várias fontes sem duplicar: mesma data, mesmo valor e descrição
 * parecida contam uma vez só. A ordem das listas define a preferência (a primeira ganha).
 */
export function juntarFontes(...listas: Movimento[][]): Movimento[] {
  const out: Movimento[] = []
  for (const lista of listas) {
    for (const m of lista) {
      const igual = out.some((o) => o.origem !== m.origem && o.data === m.data && Math.abs(o.valor - m.valor) < 0.01 && semelhanca(o.descricao, m.descricao) >= 0.5)
      if (!igual) out.push(m)
    }
  }
  return out.sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id))
}

export type DiaRealizado = { data: string; entradas: number; saidas: number; liquido: number }

/** Fluxo realizado por dia (só dias com movimento). Transferências entre contas ficam fora. */
export function fluxoRealizado(itens: Movimento[]): DiaRealizado[] {
  const m = new Map<string, DiaRealizado>()
  for (const it of itens) {
    if (it.grupo === 'transferencia') continue
    const d = m.get(it.data) ?? { data: it.data, entradas: 0, saidas: 0, liquido: 0 }
    if (it.valor >= 0) d.entradas = cents(d.entradas + it.valor)
    else d.saidas = cents(d.saidas - it.valor)
    d.liquido = cents(d.entradas - d.saidas)
    m.set(it.data, d)
  }
  return [...m.values()].sort((a, b) => a.data.localeCompare(b.data))
}
