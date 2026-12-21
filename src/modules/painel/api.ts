// Dados do Painel da cozinha. Somente leitura. Dos pedidos lê só canal, situação e hora
// (nada de cliente, endereço ou valores).
import { isDemo } from '../../lib/demo'
import { today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { listarChecklist, type ItemChecklist, type Origem } from '../operacao/api'
import { HORA_VIRADA } from '../sanitaria/regras'
import { janelaDia, type PedidoPainel } from './regras'

/** DADOS DE EXEMPLO: pedidos do dia até agora (só no modo demonstração). */
function pedidosDemo(dia: string, agora: Date): PedidoPainel[] {
  const out: PedidoPainel[] = []
  const ini = new Date(janelaDia(dia).de)
  ini.setHours(18, 0, 0, 0)
  let s = 7
  for (let k = 0; k < 60; k++) {
    s = (s * 1103515245 + 12345) % 2147483648
    const t = new Date(ini.getTime() + k * 6.5 * 60_000 + (s % 240) * 1000)
    if (t > agora) break
    const canal = s % 10 < 5 ? 'ifood' : s % 10 < 9 ? 'anotaai' : 'whatsapp'
    out.push({ canal, status: k === 11 || k === 29 ? 'cancelado' : 'concluido', data_pedido: t.toISOString() })
  }
  return out
}

export async function carregarPedidosDia(dia: string, agora: Date): Promise<PedidoPainel[]> {
  if (isDemo()) return pedidosDemo(dia, agora)
  const { de, ate } = janelaDia(dia)
  return must(await supabase.from('pedidos').select('canal, status, data_pedido').gte('data_pedido', de).lt('data_pedido', ate).limit(2000)) as PedidoPainel[]
}

/**
 * Checklist do dia de operação. O módulo Operação grava pela data do calendário: depois da
 * meia-noite (antes da virada), o fechamento marcado já cai no dia seguinte, então junta os dois.
 */
export async function carregarChecklistDia(dia: string, agora: Date): Promise<{ itens: ItemChecklist[]; feitos: Set<string>; origem: Origem }> {
  const a = await listarChecklist(dia)
  const feitos = new Set(a.registros.map((r) => r.itemId))
  const cal = today()
  if (agora.getHours() < HORA_VIRADA && cal !== dia) {
    const b = await listarChecklist(cal)
    const fech = new Set(b.itens.filter((i) => i.turno === 'fechamento').map((i) => i.id))
    for (const r of b.registros) if (fech.has(r.itemId)) feitos.add(r.itemId)
  }
  return { itens: a.itens, feitos, origem: a.origem }
}
