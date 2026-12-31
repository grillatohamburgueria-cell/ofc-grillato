// Regras da tela "Boletos e contas" — funções puras (sem banco), testadas em regras.test.ts.
import { addDays, parseYmd, ymd } from '../../lib/format'

export type StatusConta = 'aberto' | 'atrasado' | 'pago' | 'cancelado' | 'inativo'
export type Origem = 'manual' | 'boleto_foto' | 'boleto_pdf' | 'linha_digitavel' | 'nf' | 'fixo' | 'equipe'

export type Conta = {
  id: string
  descricao: string
  fornecedor_id: string | null
  fornecedor: string | null
  categoria: string | null
  valor: number
  data_vencimento: string
  data_pagamento: string | null
  conta_bancaria_id: string | null
  forma_pagamento: string | null
  status: string
  observacoes: string | null
  linha_digitavel: string | null
  origem: string | null
  extrato_id: string | null
  pago_automaticamente: boolean
}

export type Movimento = {
  id: string
  data: string
  descricao: string | null
  valor: number
  categoria_pluggy: string | null
  grupo: string | null
  conta_bancaria_id: string | null
  conta: string | null
}

export const normalizar = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Compra no cartão de crédito: não é boleto, é paga na fatura. */
export const ehCartao = (c: Pick<Conta, 'forma_pagamento'>) => normalizar(c.forma_pagamento).includes('cart')

/** Conta fixa ainda não paga: o valor veio do plano (estimado), não da fatura real. */
export const valorEstimado = (c: Pick<Conta, 'origem' | 'status'>) => c.origem === 'fixo' && c.status !== 'pago' && c.status !== 'cancelado' && c.status !== 'inativo'

/** Conta pausada: ainda não entrou em prática (ex.: custo fixo do plano que você ainda não começou a pagar). */
export const ehInativa = (c: Pick<Conta, 'status'>) => c.status === 'inativo'

export function diasEntre(de: string, ate: string): number {
  return Math.round((parseYmd(ate).getTime() - parseYmd(de).getTime()) / 86400000)
}

export type Situacao = 'a_vencer' | 'vencido' | 'pago' | 'cancelado' | 'inativo'
export function situacao(c: Pick<Conta, 'status' | 'data_vencimento'>, hoje: string): Situacao {
  if (c.status === 'pago') return 'pago'
  if (c.status === 'cancelado') return 'cancelado'
  if (c.status === 'inativo') return 'inativo'
  if (c.status === 'atrasado' || c.data_vencimento < hoje) return 'vencido'
  return 'a_vencer'
}
export const diasDeAtraso = (c: Pick<Conta, 'data_vencimento'>, hoje: string) => Math.max(0, diasEntre(c.data_vencimento, hoje))

const porVencimento = (a: Conta, b: Conta) => a.data_vencimento.localeCompare(b.data_vencimento) || a.descricao.localeCompare(b.descricao)

export type Grupos = {
  aVencer: Conta[]
  vencidos: Conta[]
  pagos: Conta[]
  inativas: Conta[]
  cartaoAVencer: Conta[]
  cartaoVencidos: Conta[]
}

/** Separa as contas nas abas. Pagos: últimos 60 dias (pela data de pagamento, ou vencimento se faltar). */
export function agrupar(contas: Conta[], hoje: string): Grupos {
  const g: Grupos = { aVencer: [], vencidos: [], pagos: [], inativas: [], cartaoAVencer: [], cartaoVencidos: [] }
  const limitePagos = addDays(hoje, -60)
  for (const c of contas) {
    const s = situacao(c, hoje)
    if (s === 'pago') {
      if ((c.data_pagamento ?? c.data_vencimento) >= limitePagos) g.pagos.push(c)
    } else if (s === 'inativo') g.inativas.push(c)
    else if (s === 'a_vencer') (ehCartao(c) ? g.cartaoAVencer : g.aVencer).push(c)
    else if (s === 'vencido') (ehCartao(c) ? g.cartaoVencidos : g.vencidos).push(c)
  }
  g.aVencer.sort(porVencimento)
  g.vencidos.sort(porVencimento)
  g.inativas.sort(porVencimento)
  g.cartaoAVencer.sort(porVencimento)
  g.cartaoVencidos.sort(porVencimento)
  g.pagos.sort((a, b) => (b.data_pagamento ?? b.data_vencimento).localeCompare(a.data_pagamento ?? a.data_vencimento))
  return g
}

export type Indicadores = {
  vencer7: number; qtd7: number
  vencer30: number; qtd30: number
  vencido: number; qtdVencido: number
  pagoMes: number; qtdPagoMes: number
  cartaoAberto: number; qtdCartao: number
  estimadas30: number
}

/** Indicadores do topo. Compras no cartão ficam fora dos totais de boleto (são pagas na fatura). */
export function indicadores(contas: Conta[], hoje: string): Indicadores {
  const r: Indicadores = { vencer7: 0, qtd7: 0, vencer30: 0, qtd30: 0, vencido: 0, qtdVencido: 0, pagoMes: 0, qtdPagoMes: 0, cartaoAberto: 0, qtdCartao: 0, estimadas30: 0 }
  const d7 = addDays(hoje, 7)
  const d30 = addDays(hoje, 30)
  const mes = hoje.slice(0, 7)
  for (const c of contas) {
    const s = situacao(c, hoje)
    if (s === 'pago') {
      if ((c.data_pagamento ?? '').slice(0, 7) === mes) { r.pagoMes += c.valor; r.qtdPagoMes++ }
      continue
    }
    if (s === 'cancelado' || s === 'inativo') continue
    if (ehCartao(c)) { r.cartaoAberto += c.valor; r.qtdCartao++; continue }
    if (s === 'vencido') { r.vencido += c.valor; r.qtdVencido++; continue }
    if (c.data_vencimento <= d7) { r.vencer7 += c.valor; r.qtd7++ }
    if (c.data_vencimento <= d30) {
      r.vencer30 += c.valor; r.qtd30++
      if (valorEstimado(c)) r.estimadas30++
    }
  }
  for (const k of ['vencer7', 'vencer30', 'vencido', 'pagoMes', 'cartaoAberto'] as const) r[k] = Math.round(r[k] * 100) / 100
  return r
}

// ───────────── Sugestão de pagamento a partir do extrato ─────────────

type Tema = { nome: string; texto: RegExp; pluggy: string[] }
/** Temas de contas de consumo: palavra na descrição da conta ↔ categoria do banco (Pluggy) ou palavra no extrato. */
export const TEMAS: Tema[] = [
  { nome: 'energia', texto: /energia|\bluz\b|eletric|cemig|\benel\b|copel|celesc|coelba|cpfl|equatorial|neoenergia|light s/, pluggy: ['electricity'] },
  { nome: 'água', texto: /\bagua\b|saneamento|esgoto|sabesp|copasa|cedae|embasa|sanepar|caesb|compesa/, pluggy: ['water'] },
  { nome: 'internet/telefone', texto: /internet|telefon|celular|fibra|banda larga|\bvivo\b|\bclaro\b|\btim\b|\boi\b/, pluggy: ['telecommunications', 'internet'] },
  { nome: 'gás', texto: /\bgas\b|botij|ultragaz|liquigas|supergasbras|copagaz/, pluggy: ['gas'] },
  { nome: 'aluguel', texto: /aluguel|locacao|imobiliaria/, pluggy: ['rent', 'housing'] },
]

export function temaDaConta(c: Pick<Conta, 'descricao' | 'categoria' | 'fornecedor'>): Tema | null {
  const t = normalizar(`${c.descricao} ${c.categoria ?? ''} ${c.fornecedor ?? ''}`)
  return TEMAS.find((x) => x.texto.test(t)) ?? null
}
function temaCasa(tema: Tema, m: Movimento): boolean {
  if (m.categoria_pluggy && tema.pluggy.includes(normalizar(m.categoria_pluggy))) return true
  return tema.texto.test(normalizar(m.descricao))
}

export type Sugestao = {
  conta_id: string
  mov: Movimento
  /** 'valor' = valor parecido (±15%); 'tema' = mesma categoria (ex.: energia), valor pode ser diferente. */
  motivo: 'valor' | 'tema' | 'valor_e_tema'
  valorReal: number
  diferenca: number
}

export const TOLERANCIA_VALOR = 0.15
export const JANELA_ANTES = 7
export const JANELA_DEPOIS = 15

/**
 * Para cada conta em aberto/vencida sem pagamento casado, procura uma saída do extrato que pareça o pagamento:
 * entre vencimento −7 e +15 dias, com valor até 15% diferente OU do mesmo tema (energia, água, internet…),
 * ainda não usada por outra conta. Cada movimentação vai para uma conta só (a de melhor encaixe).
 */
export function sugerirPagamentos(contas: Conta[], extrato: Movimento[]): Map<string, Sugestao> {
  const usados = new Set(contas.map((c) => c.extrato_id).filter(Boolean) as string[])
  const saidas = extrato.filter((m) => m.valor < 0 && !usados.has(m.id) && m.grupo !== 'transferencia_interna')
  const pares: (Sugestao & { nota: number })[] = []
  for (const c of contas) {
    if ((c.status !== 'aberto' && c.status !== 'atrasado') || c.extrato_id || ehCartao(c) || !(c.valor > 0)) continue
    const ini = addDays(c.data_vencimento, -JANELA_ANTES)
    const fim = addDays(c.data_vencimento, JANELA_DEPOIS)
    const tema = temaDaConta(c)
    for (const m of saidas) {
      if (m.data < ini || m.data > fim) continue
      const real = Math.round(-m.valor * 100) / 100
      const dif = Math.abs(real - c.valor) / c.valor
      const porValor = dif <= TOLERANCIA_VALOR
      const porTema = !!tema && temaCasa(tema, m)
      if (!porValor && !porTema) continue
      // Nota menor = melhor. Tema e valor juntos ganham; só tema perde para valor exato.
      const nota = (porValor ? dif : 0.3 + Math.min(dif, 1) * 0.2) - (porTema ? 0.2 : 0) + Math.abs(diasEntre(c.data_vencimento, m.data)) / 200
      pares.push({ conta_id: c.id, mov: m, motivo: porValor && porTema ? 'valor_e_tema' : porValor ? 'valor' : 'tema', valorReal: real, diferenca: Math.round((real - c.valor) * 100) / 100, nota })
    }
  }
  pares.sort((a, b) => a.nota - b.nota || a.mov.id.localeCompare(b.mov.id))
  const out = new Map<string, Sugestao>()
  const movUsado = new Set<string>()
  for (const { nota: _n, ...p } of pares) {
    if (out.has(p.conta_id) || movUsado.has(p.mov.id)) continue
    out.set(p.conta_id, p)
    movUsado.add(p.mov.id)
  }
  return out
}

// ───────────── Cadastro: parcelas e meses ─────────────

/** Soma meses mantendo o dia (31/01 + 1 mês = 28/02 ou 29/02). */
export function somarMeses(data: string, n: number): string {
  const d = parseYmd(data)
  const dia = d.getDate()
  const alvo = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
  alvo.setDate(Math.min(dia, ultimo))
  return ymd(alvo)
}

/** Primeiro dia do mês atual e do próximo, para gerar as contas fixas. */
export function mesesParaGerar(hoje: string): [string, string] {
  const atual = `${hoje.slice(0, 7)}-01`
  return [atual, somarMeses(atual, 1)]
}

export type Parcela = { descricao: string; valor: number; data_vencimento: string; numero: number; total: number }

/** N contas mensais com o mesmo valor (valor de cada parcela) a partir do 1º vencimento. */
export function gerarParcelas(descricao: string, valorParcela: number, primeiroVenc: string, n: number): Parcela[] {
  const total = Math.max(1, Math.min(120, Math.floor(n) || 1))
  return Array.from({ length: total }, (_, i) => ({
    descricao: total > 1 ? `${descricao} (${i + 1}/${total})` : descricao,
    valor: Math.round(valorParcela * 100) / 100,
    data_vencimento: somarMeses(primeiroVenc, i),
    numero: i + 1,
    total,
  }))
}

/** "1.234,56" / "1234.56" / "R$ 89,90" → número; vazio ou inválido → null (nunca zero escondido). */
export function lerValor(txt: string): number | null {
  const t = (txt ?? '').replace(/[R$\s]/g, '')
  if (!t) return null
  const milhar = /^\d{1,3}(\.\d{3})+$/.test(t)
  const n = t.includes(',') || milhar ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) ? n : null
}

export const FORMAS = ['Boleto', 'Pix', 'Débito automático', 'Cartão de crédito'] as const
