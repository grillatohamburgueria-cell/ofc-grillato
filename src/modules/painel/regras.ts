// Regras puras do Painel da cozinha (testadas em regras.test.ts).
import { HORA_VIRADA } from '../sanitaria/regras'
import { parseYmd } from '../../lib/format'

export type PedidoPainel = { canal: string | null; status: string | null; data_pedido: string | null }

/** Início e fim (ISO) do dia de operação: das 05:00 do dia até as 05:00 do dia seguinte. */
export function janelaDia(dia: string, horaVirada = HORA_VIRADA): { de: string; ate: string } {
  const ini = parseYmd(dia)
  ini.setHours(horaVirada, 0, 0, 0)
  const fim = new Date(ini)
  fim.setDate(fim.getDate() + 1)
  return { de: ini.toISOString(), ate: fim.toISOString() }
}

const CANAIS: Record<string, string> = { ifood: 'iFood', anotaai: 'Anota Aí', whatsapp: 'WhatsApp', balcao: 'Balcão' }
export const nomeCanal = (c: string | null) => (c ? CANAIS[c.toLowerCase()] ?? c : 'Sem canal')
export const cancelado = (s: string | null) => /cancel/i.test(s ?? '')

/** Pedidos do dia: total válido (sem cancelados), por canal, cancelados e por hora. */
export function resumirPedidos(pedidos: PedidoPainel[]) {
  const porCanal = new Map<string, number>()
  const porHora = new Map<number, number>()
  let validos = 0, cancelados = 0
  for (const p of pedidos) {
    if (cancelado(p.status)) { cancelados++; continue }
    validos++
    const c = nomeCanal(p.canal)
    porCanal.set(c, (porCanal.get(c) ?? 0) + 1)
    if (p.data_pedido) { const h = new Date(p.data_pedido).getHours(); porHora.set(h, (porHora.get(h) ?? 0) + 1) }
  }
  return {
    validos,
    cancelados,
    porCanal: [...porCanal].map(([canal, n]) => ({ canal, n })).sort((a, b) => b.n - a.n),
    porHora: [...porHora].map(([hora, n]) => ({ hora, n })).sort((a, b) => ((a.hora + 24 - HORA_VIRADA) % 24) - ((b.hora + 24 - HORA_VIRADA) % 24)),
  }
}

/** Pedidos na última hora (sem cancelados). */
export function ultimaHora(pedidos: PedidoPainel[], agora: Date): number {
  const corte = agora.getTime() - 3600_000
  return pedidos.filter((p) => !cancelado(p.status) && p.data_pedido && new Date(p.data_pedido).getTime() > corte && new Date(p.data_pedido).getTime() <= agora.getTime()).length
}

/** Progresso do checklist (feitos / total) por turno. */
export function progressoChecklist(itens: { id: string; turno: string }[], feitos: Set<string>) {
  const r = (turno: string) => { const t = itens.filter((i) => i.turno === turno); return { feitos: t.filter((i) => feitos.has(i.id)).length, total: t.length } }
  return { abertura: r('abertura'), fechamento: r('fechamento') }
}
