// Saldo no início do período, calculado de trás para frente:
//   saldo inicial = saldo de hoje das contas da empresa − movimentos do extrato dessas contas desde o início do período.
// Não é um saldo registrado: é uma conta feita pelo sistema. Por isso volta sempre com os avisos
// (conta sem extrato no período, conta sem saldo de hoje), para a tela nunca mostrar como fato.
// Função pura: quem busca os dados é data.ts.
import { dateBR } from '../../lib/format'
import type { SaldoInicialCalculado } from './tipos'

export type ContaParaSaldo = {
  id: string
  nome: string
  tipo: string | null
  pessoal: boolean
  ativo: boolean
  /** contas_bancarias.saldo_atual (null = não informado). */
  saldoAtual: number | null
  /** Dia (YYYY-MM-DD) em que o saldo foi atualizado. null = desconhecido (usa hoje). */
  saldoEm: string | null
}
export type LinhaExtratoSaldo = { contaId: string; data: string; valor: number }

const r2 = (v: number) => Math.round(v * 100) / 100

/** Cartão de crédito (fatura) não é dinheiro disponível: fica fora, igual ao saldo consolidado do Financeiro. */
export const ehCartao = (tipo: string | null) => !!tipo && /cart[aã]o|credit/i.test(tipo)
/** Contas que entram: ativas, da empresa (não pessoais) e que não são cartão. */
export const contaDaEmpresa = (c: ContaParaSaldo) => c.ativo && !c.pessoal && !ehCartao(c.tipo)

export function calcularSaldoInicial(p: {
  inicio: string
  hoje: string
  contas: ContaParaSaldo[]
  extrato: LinhaExtratoSaldo[]
  /** Data do primeiro lançamento de extrato de cada conta (qualquer época). Ausente/null = conta sem extrato. */
  primeiroExtrato: Record<string, string | null | undefined>
}): SaldoInicialCalculado | null {
  const empresa = p.contas.filter(contaDaEmpresa)
  const usadas = empresa.filter((c) => c.saldoAtual != null)
  if (!usadas.length) return null
  const avisos: string[] = []
  for (const c of empresa) {
    if (c.saldoAtual == null) avisos.push(`${c.nome}: sem saldo de hoje cadastrado, ficou fora deste cálculo.`)
  }
  const contas = usadas.map((c) => {
    const ate = c.saldoEm ?? p.hoje
    const movimentoPeriodo = r2(p.extrato.filter((m) => m.contaId === c.id && m.data >= p.inicio && m.data <= ate).reduce((s, m) => s + m.valor, 0))
    const primeiro = p.primeiroExtrato[c.id] ?? null
    const cobre = primeiro != null && primeiro <= p.inicio
    if (!primeiro) avisos.push(`${c.nome}: não tem extrato importado. O cálculo supõe que esta conta não teve entradas nem saídas no período, o que pode não ser verdade.`)
    else if (!cobre) avisos.push(`${c.nome}: o extrato só começa em ${dateBR(primeiro)}, depois do início do período (${dateBR(p.inicio)}). O que entrou ou saiu antes disso não está na conta.`)
    const saldoAtual = c.saldoAtual!
    return { id: c.id, nome: c.nome, saldoAtual, saldoEm: c.saldoEm, movimentoPeriodo, saldoInicial: r2(saldoAtual - movimentoPeriodo), primeiroExtrato: primeiro, cobre }
  })
  return {
    valor: r2(contas.reduce((s, c) => s + c.saldoInicial, 0)),
    inicio: p.inicio,
    contas,
    avisos,
    completo: avisos.length === 0,
    fontes: ['contas_bancarias (saldo de hoje)', 'extrato_bancario'],
  }
}
