// DADOS DE EXEMPLO do relatório do iFood (modo demonstração). Não são números da Grillato.
// Gera lançamentos sintéticos no mesmo formato do Relatório de Conciliação do portal:
// ~5 pedidos por dia, comissão de 12%, taxa de transação de 3,2%, promoções da loja e do iFood,
// 15% dos pedidos pagos na entrega (recebidos direto pela loja) e repasse na quarta-feira
// seguinte ao domingo que fecha a semana (a mesma regra da demonstração da conciliação).
import { addDays, parseYmd, ymd } from '../../../lib/format'
import { resumir, somarMes, type LinhaIfood, type ResumoIfood } from './relatorio'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const r2 = (v: number) => Math.round(v * 100) / 100

/** Domingo que fecha a semana (segunda a domingo) do dia. */
function domingo(dia: string): string {
  const d = parseYmd(dia).getDay() // 0 = domingo
  return addDays(dia, d === 0 ? 0 : 7 - d)
}
function segunda(dia: string): string {
  const d = parseYmd(dia).getDay()
  return addDays(dia, d === 0 ? -6 : 1 - d)
}

/** Lançamentos de exemplo de um mês (mes = "YYYY-MM-01"). */
export function linhasDemo(mes: string, seed = 7): LinhaIfood[] {
  const rand = rng(seed + Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)))
  const fimMes = addDays(somarMes(mes, 1), -1)
  const out: LinhaIfood[] = []
  let n = 0
  for (let d = mes; d <= fimMes; d = addDays(d, 1)) {
    const pedidosDia = 3 + Math.floor(rand() * 5)
    for (let k = 0; k < pedidosDia; k++) {
      n++
      const id = `demo-${mes.slice(0, 7)}-${n}`
      const base = r2(35 + rand() * 60)
      const naEntrega = rand() < 0.15
      const iniApur = segunda(d) < mes ? mes : segunda(d)
      const fimApur = domingo(d) > fimMes ? fimMes : domingo(d)
      const comum = {
        fato_gerador: 'Venda', base_calculo: null, percentual: null, pedido_id: id, pedido_curto: String(1000 + n),
        data_pedido: `${d}T22:${String(10 + k).padStart(2, '0')}:00Z`, data_repasse: addDays(domingo(d), 3), valor_cesta: base,
        responsavel: naEntrega ? 'LOJA' : 'IFOOD', metodo_pagamento: naEntrega ? 'Dinheiro' : 'Pix', apuracao_inicio: iniApur, apuracao_fim: fimApur, id_saldo: null,
      }
      const add = (tipo: string, descricao: string, valor: number, impacto: boolean, extra: Partial<LinhaIfood> = {}) =>
        out.push({ ...comum, tipo, descricao, valor: r2(valor), impacto_repasse: impacto, ...extra })
      const promoLojaItem = rand() < 0.35 ? r2(base * 0.1) : 0
      const promoLojaEntrega = rand() < 0.3 ? 4.99 : 0
      const promoLojaCarrinho = rand() < 0.12 ? 5 : 0
      const promoIfoodItem = rand() < 0.4 ? r2(base * 0.15) : 0
      const servico = 0.99
      const entrada = base + servico - promoLojaItem - promoLojaEntrega - promoLojaCarrinho
      add('Entrada Financeira', 'Entrada Financeira', entrada, !naEntrega)
      add('Cobrança', 'Comissão do iFood (entrega própria da loja)', -base * 0.12, true, { base_calculo: base, percentual: 0.12 })
      if (!naEntrega) add('Cobrança', 'Taxa de transação', -base * 0.032, true, { base_calculo: base, percentual: 0.032 })
      add('Retenção', 'Taxa de serviço iFood cobrada do cliente', -servico, true)
      if (promoLojaItem) add('Subsídio', 'Promoção custeada pela loja no item', -promoLojaItem, false)
      if (promoLojaEntrega) add('Subsídio', 'Promoção custeada pela loja no delivery', -promoLojaEntrega, false)
      if (promoLojaCarrinho) add('Subsídio', 'Promoção custeada pela loja no carrinho', -promoLojaCarrinho, false)
      if (promoIfoodItem) add('Subsídio', 'Promoção custeada pelo iFood no item', promoIfoodItem, true)
    }
  }
  out.push({
    fato_gerador: 'Ocorrência Avulsa', tipo: 'Reembolso', descricao: 'Reembolso taxa de serviço iFood cobrada do cliente', valor: 2.97,
    base_calculo: null, percentual: null, pedido_id: null, pedido_curto: null, data_pedido: null, data_repasse: addDays(domingo(addDays(mes, 10)), 3),
    valor_cesta: null, responsavel: 'LOJA', impacto_repasse: true, metodo_pagamento: null, apuracao_inicio: null, apuracao_fim: null, id_saldo: null,
  })
  return out
}

export type MesIfood = ResumoIfood & { arquivo: string | null; importadoEm: string | null }

/** Meses "importados" no modo demonstração: 3 e 1 meses atrás. O de 2 meses atrás falta (para mostrar o aviso). */
export function mesesDemo(hoje: string): MesIfood[] {
  const atual = hoje.slice(0, 7) + '-01'
  return [-1, -3].map((i) => {
    const mes = somarMes(atual, i)
    return { ...resumir(mes, linhasDemo(mes)), arquivo: `relatorio-exemplo-${mes.slice(0, 7)}.xlsx`, importadoEm: `${ymd(parseYmd(addDays(somarMes(mes, 1), 2)))}T12:00:00Z` }
  })
}
