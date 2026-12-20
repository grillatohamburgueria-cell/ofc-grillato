// DADOS DE EXEMPLO do financeiro (modo demonstração). Não são números da Grillato.
// Coerentes com src/domain/cenario-demo.ts: saldo de R$ 150, custos fixos de R$ 6.200/mês,
// parcelas de dívida de R$ 1.800/mês, retiradas de R$ 1.500/mês e déficit de ~R$ 1.600 em 30 dias.
// As datas são relativas a "hoje", para a demonstração nunca envelhecer.
import type { Compromisso, Lacuna, Movimento, SaldoConta } from '../../domain/contratos'
import { CENARIO } from '../../domain/cenario-demo'
import { addDays } from '../../lib/format'

export type CompromissoDemo = Compromisso & { formaPagamento: string | null }

export function demoSaldos(hoje: string): SaldoConta[] {
  return CENARIO.contas.map((c) => ({ contaId: c.id, conta: c.nome, saldo: c.saldo, atualizadoEm: hoje, origem: 'cadastro' as const }))
}

/** Contas lançadas (a pagar), em aberto. Uma está atrasada. */
export function demoContasLancadas(hoje: string): CompromissoDemo[] {
  const d = (n: number) => addDays(hoje, n)
  const st = (n: number): Compromisso['status'] => (n < 0 ? 'atrasado' : 'aberto')
  const rows: [string, number, string, number, string][] = [
    ['Manutenção da chapa (exemplo)', -3, 'Manutenção', 140, 'PIX'],
    ['Distribuidora de pães (exemplo)', 3, 'CMV / Insumos', 420, 'Boleto'],
    ['Frigorífico — carnes (exemplo)', 5, 'CMV / Insumos', 1100, 'Boleto'],
    ['Distribuidora de bebidas (exemplo)', 8, 'CMV / Insumos', 650, 'Boleto'],
    ['Distribuidora de pães (exemplo)', 10, 'CMV / Insumos', 420, 'Boleto'],
    ['Freezer — parcela 6/10 (exemplo)', 11, 'Dívida / parcelamento', 280, 'Boleto'],
    ['Frigorífico — carnes (exemplo)', 12, 'CMV / Insumos', 1100, 'Boleto'],
    ['Empréstimo — parcela 4/12 (exemplo)', 15, 'Dívida / parcelamento', 1200, 'Débito automático'],
    ['Distribuidora de pães (exemplo)', 17, 'CMV / Insumos', 420, 'Boleto'],
    ['Frigorífico — carnes (exemplo)', 19, 'CMV / Insumos', 1100, 'Boleto'],
    ['Distribuidora de bebidas (exemplo)', 22, 'CMV / Insumos', 650, 'Boleto'],
    ['Distribuidora de pães (exemplo)', 24, 'CMV / Insumos', 420, 'Boleto'],
    ['Frigorífico — carnes (exemplo)', 26, 'CMV / Insumos', 1100, 'Boleto'],
    ['Embalagens — parcela 3/5 (exemplo)', 26, 'Dívida / parcelamento', 320, 'Boleto'],
  ]
  return rows.map(([descricao, n, categoria, valor, forma], i) => ({
    id: `demo-cp-${i}`, tipo: 'pagar', descricao, categoria, valor, vencimento: d(n), status: st(n), origem: 'contas_a_pagar', formaPagamento: forma,
  }))
}

/** Custos fixos e retiradas previstos pelo plano (não são contas lançadas). Somam R$ 6.200 + R$ 1.500. */
export function demoPrevistos(hoje: string): CompromissoDemo[] {
  const d = (n: number) => addDays(hoje, n)
  const rows: [string, number, number, string][] = [
    ['Retirada do dono (semanal)', 2, 375, 'PIX'],
    ['Folha de pagamento', 5, 2600, 'PIX'],
    ['Aluguel', 9, 1800, 'Boleto'],
    ['Sistemas (PDV e cardápio)', 9, 220, 'Cartão'],
    ['Retirada do dono (semanal)', 9, 375, 'PIX'],
    ['Gás', 12, 400, 'Boleto'],
    ['Energia elétrica', 14, 520, 'Débito automático'],
    ['Água', 14, 140, 'Débito automático'],
    ['Internet', 14, 120, 'Débito automático'],
    ['Retirada do dono (semanal)', 16, 375, 'PIX'],
    ['Contador', 19, 400, 'Boleto'],
    ['Retirada do dono (semanal)', 23, 375, 'PIX'],
  ]
  return rows.map(([descricao, n, valor, forma], i) => ({
    id: `demo-plano-${i}`, tipo: 'pagar', descricao,
    categoria: descricao.startsWith('Retirada') ? 'Retirada' : 'Custo fixo (plano)',
    valor, vencimento: d(n), status: 'aberto', origem: 'plano_custos_fixos', formaPagamento: forma,
  }))
}

/**
 * Recebíveis de exemplo, usados só se o módulo de conciliação não responder:
 * repasse diário dos pedidos diretos e repasse semanal do iFood.
 */
export function demoRecebiveis(hoje: string): { data: string; valor: number }[] {
  const out: { data: string; valor: number }[] = []
  for (let n = 1; n <= 30; n++) out.push({ data: addDays(hoje, n), valor: 313 })
  for (const n of [3, 10, 17, 24]) out.push({ data: addDays(hoje, n), valor: 1470 })
  return out
}

/** Movimentos realizados dos últimos ~35 dias, com um pagamento duplicado, um sem categoria, retiradas e transferência. */
export function demoMovimentos(hoje: string): Movimento[] {
  const out: Movimento[] = []
  let k = 0
  const add = (n: number, valor: number, descricao: string, categoria: string | null, grupo: string | null, extra: Partial<Movimento> = {}) =>
    out.push({
      id: `demo-mv-${k++}`, data: addDays(hoje, n), valor, descricao, categoria, grupo, conta: 'Banco principal',
      formaPagamento: valor > 0 ? 'Repasse' : 'PIX', origem: 'lancamentos', documento: null, responsavel: 'Dono (exemplo)', ...extra,
    })
  for (let n = -35; n <= -1; n++) {
    add(n, 300 + ((n * 37) % 60 + 60) % 60, 'Repasse pedidos diretos', 'Vendas Delivery', 'receita', { formaPagamento: 'PIX / cartão' })
  }
  for (const n of [-32, -25, -18, -11, -4]) add(n, 1450 + (n % 3) * 20, 'Repasse semanal iFood', 'Vendas iFood', 'receita', { formaPagamento: 'Repasse iFood' })
  for (const n of [-33, -26, -19, -12, -5]) add(n, -1100, 'Frigorífico — carnes', 'CMV / Insumos', 'custo_variavel', { formaPagamento: 'Boleto', documento: 'NF 10234' })
  for (const n of [-31, -24, -17, -3]) add(n, -420, 'Boleto Distribuidora de Pães', 'CMV / Insumos', 'custo_variavel', { formaPagamento: 'Boleto' })
  add(-10, -420, 'Boleto Distribuidora de Pães', 'CMV / Insumos', 'custo_variavel', { formaPagamento: 'Boleto' })
  add(-9, -420, 'boleto distrib. paes', 'CMV / Insumos', 'custo_variavel', { formaPagamento: 'PIX', origem: 'bi_caixa', responsavel: null }) // duplicado
  for (const n of [-30, -16]) add(n, -650, 'Distribuidora de bebidas', 'CMV / Insumos', 'custo_variavel', { formaPagamento: 'Boleto' })
  add(-28, -2600, 'Folha de pagamento', 'Salários', 'custo_fixo')
  add(-24, -1800, 'Aluguel', 'Aluguel', 'custo_fixo', { formaPagamento: 'Boleto' })
  add(-24, -220, 'Sistemas (PDV e cardápio)', 'Software / Sistemas', 'custo_fixo', { formaPagamento: 'Cartão' })
  add(-21, -400, 'Gás', 'Gás', 'custo_fixo', { formaPagamento: 'Boleto' })
  add(-19, -780, 'Energia, água e internet', 'Energia elétrica', 'custo_fixo', { formaPagamento: 'Débito automático' })
  add(-15, -1200, 'Empréstimo — parcela 3/12', 'Dívida / parcelamento', 'divida', { formaPagamento: 'Débito automático' })
  add(-14, -400, 'Contador', 'Contador', 'custo_fixo', { formaPagamento: 'Boleto' })
  add(-22, -280, 'Freezer — parcela 5/10', 'Dívida / parcelamento', 'divida', { formaPagamento: 'Boleto' })
  for (const n of [-33, -26, -19, -12, -5]) add(n, -375, 'Retirada do dono', 'Retirada', 'retirada')
  add(-8, -85, 'PIX enviado', null, null, { responsavel: null }) // sem categoria
  add(-6, -200, 'Transferência entre contas', 'Transferência', 'transferencia', { conta: 'Banco principal' })
  add(-6, 200, 'Transferência entre contas', 'Transferência', 'transferencia', { conta: 'Caixa da loja', formaPagamento: 'Dinheiro' })
  add(-6, -200, 'Troco do caixa', 'Despesas diversas', 'operacional', { conta: 'Caixa da loja', formaPagamento: 'Dinheiro' })
  return out.sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id))
}

export const demoLacunas: Lacuna[] = [
  {
    dado: 'Responsável por cada lançamento',
    impacto: 'Não dá para saber quem fez cada pagamento ou retirada.',
    comoResolver: 'Registrar quem lançou ao cadastrar o pagamento.',
  },
]
