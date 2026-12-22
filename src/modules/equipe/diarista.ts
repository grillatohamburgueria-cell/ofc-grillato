// Regras puras do cadastro rápido de diarista e de quem parou de vir.
import type { Colaborador, Escala } from './tipos'

/** Valor que mais se repete (empate: o que apareceu primeiro); null se a lista estiver vazia. */
function maisComum<T>(lista: T[]): T | null {
  const cont = new Map<T, number>()
  for (const v of lista) cont.set(v, (cont.get(v) ?? 0) + 1)
  let melhor: T | null = null
  let max = 0
  for (const [v, n] of cont) if (n > max) { melhor = v; max = n }
  return melhor
}

export type SugestaoDiarista = { valor_diaria: number | null; dia_semana_pagamento: number | null }

/**
 * Valores que já vêm preenchidos na "Diarista rápida":
 * - diária: a última usada nesse atalho (guardada no aparelho), senão a mais comum entre as diaristas ativas,
 *   senão entre todas as diaristas;
 * - dia da semana do pagamento: o mais comum entre quem recebe por semana (ativos primeiro).
 */
export function sugestaoDiarista(colabs: Colaborador[], diariaSalva: number | null): SugestaoDiarista {
  const diaristas = colabs.filter((c) => c.vinculo === 'diarista' && c.valor_diaria != null)
  const ativas = diaristas.filter((c) => c.ativo)
  const valor = diariaSalva ?? maisComum((ativas.length ? ativas : diaristas).map((c) => c.valor_diaria!))
  const semanais = colabs.filter((c) => c.pagamento_frequencia === 'semanal' && c.dia_semana_pagamento != null)
  const semanaisAtivos = semanais.filter((c) => c.ativo)
  const dow = maisComum((semanaisAtivos.length ? semanaisAtivos : semanais).map((c) => c.dia_semana_pagamento!))
  return { valor_diaria: valor, dia_semana_pagamento: dow }
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Pessoa já cadastrada com o mesmo nome (sem diferenciar acento e maiúscula), para reativar em vez de duplicar. */
export function mesmoNome(colabs: Colaborador[], nome: string): Colaborador | null {
  const n = normalizar(nome)
  if (!n) return null
  return colabs.find((c) => normalizar(c.nome) === n) ?? null
}

/** Ativos que recebem por dia e não têm nenhum turno na escala recebida (ex.: últimos 30 dias). */
export function semTurnoRecente(colabs: Colaborador[], escala: Pick<Escala, 'colaborador_id'>[]): Set<string> {
  const comTurno = new Set(escala.map((e) => e.colaborador_id))
  return new Set(colabs.filter((c) => c.ativo && c.vinculo !== 'mensal' && !comTurno.has(c.id)).map((c) => c.id))
}
