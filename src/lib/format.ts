const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

/** R$ 1.234,56. Valor ausente vira "—", nunca zero. */
export const money = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : brl.format(v))
export const number = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : num.format(v))
/** Recebe fração: 0.383 → 38,3% */
export const percent = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : pct.format(v))

/** Data local de hoje em YYYY-MM-DD (nunca toISOString, que usa UTC). */
export function today(): string {
  const d = new Date()
  return ymd(d)
}
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** "2026-12-20" → Date local (sem deslocamento de fuso). */
export function parseYmd(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(s: string, n: number): string {
  const d = parseYmd(s)
  d.setDate(d.getDate() + n)
  return ymd(d)
}
/** 20/12/2026 */
export const dateBR = (s: string | null | undefined) => {
  if (!s) return '—'
  const [y, m, d] = s.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
