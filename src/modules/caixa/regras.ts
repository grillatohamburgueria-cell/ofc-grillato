// Regras do fechamento de caixa (funções puras, testadas em regras.test.ts).
// - Formas de recebimento a partir dos pedidos (payload do Anota Aí, que traz iFood e Anota Aí).
// - Dinheiro esperado na gaveta e diferença da contagem.
// - Quando cada forma deve cair no banco (previsão) e se já caiu (extrato).
import { CONFIG_RECEBIMENTO } from '../conciliacao/config'

export type Forma =
  | 'dinheiro'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'cartao_voucher'
  | 'cartao_nao_informado'
  | 'online_ifood'
  | 'online_anotaai'
  | 'nao_informado'

export const NOME_FORMA: Record<Forma, string> = {
  dinheiro: 'Dinheiro',
  cartao_credito: 'Cartão de crédito (maquininha)',
  cartao_debito: 'Cartão de débito (maquininha)',
  cartao_voucher: 'Vale-refeição (maquininha)',
  cartao_nao_informado: 'Cartão na maquininha (tipo não informado)',
  online_ifood: 'Pago online no iFood',
  online_anotaai: 'Pago online no Anota Aí',
  nao_informado: 'Forma não informada',
}
export const ORDEM_FORMAS: Forma[] = ['dinheiro', 'cartao_credito', 'cartao_debito', 'cartao_voucher', 'cartao_nao_informado', 'online_anotaai', 'online_ifood', 'nao_informado']
export const ehCartao = (f: Forma) => f.startsWith('cartao_')

/** Pagamento como vem do Anota Aí: code (money, card, pix-ifood, ifood-online-pix-payin...), prepaid e bandeira escolhida. */
export type PagamentoBruto = { code?: string | null; prepaid?: boolean | null; cardSelected?: string | null; value?: number | null }

export function formaDoPagamento(canal: string | null, p: PagamentoBruto): Forma {
  const code = (p.code ?? '').toLowerCase()
  if (p.prepaid) return canal === 'ifood' ? 'online_ifood' : 'online_anotaai'
  if (code === 'money') return 'dinheiro'
  if (code === 'card') {
    const c = (p.cardSelected ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    if (c.includes('DEBITO')) return 'cartao_debito'
    if (c.includes('CREDITO')) return 'cartao_credito'
    if (c.includes('VALE') || c.includes('REFEICAO') || c.includes('ALIMENTACAO')) return 'cartao_voucher'
    return 'cartao_nao_informado'
  }
  return 'nao_informado'
}

export type VendaDia = { id: string; canal: string | null; data: string; pagamentos: { forma: Forma; valor: number }[] }

export type LinhaForma = { forma: Forma; pedidos: number; valor: number }

/** Soma por forma de recebimento. Um pedido com duas formas conta nas duas. */
export function somarPorForma(vendas: VendaDia[]): LinhaForma[] {
  const m = new Map<Forma, { pedidos: Set<string>; valor: number }>()
  for (const v of vendas) for (const p of v.pagamentos) {
    const x = m.get(p.forma) ?? { pedidos: new Set<string>(), valor: 0 }
    x.pedidos.add(v.id)
    x.valor += p.valor
    m.set(p.forma, x)
  }
  return ORDEM_FORMAS.filter((f) => m.has(f)).map((f) => ({ forma: f, pedidos: m.get(f)!.pedidos.size, valor: r2(m.get(f)!.valor) }))
}

export const r2 = (v: number) => Math.round(v * 100) / 100

// ───────────── Gaveta ─────────────

export type MovCaixa = { tipo: 'sangria' | 'suprimento'; valor: number }

/**
 * Dinheiro que deveria estar na gaveta = troco inicial + vendas em dinheiro + suprimentos − sangrias.
 * null quando o troco inicial não foi informado (não dá para saber).
 */
export function dinheiroEsperado(trocoInicial: number | null, vendasDinheiro: number, movs: MovCaixa[]): number | null {
  if (trocoInicial == null) return null
  const sup = movs.filter((m) => m.tipo === 'suprimento').reduce((s, m) => s + m.valor, 0)
  const san = movs.filter((m) => m.tipo === 'sangria').reduce((s, m) => s + m.valor, 0)
  return r2(trocoInicial + vendasDinheiro + sup - san)
}

export type SituacaoCaixa = 'ok' | 'sobra' | 'falta' | 'sem_contagem' | 'sem_troco'

/** Diferença = contado − esperado. Dentro da tolerância (padrão R$ 1) = ok. */
export function diferencaCaixa(contado: number | null, esperado: number | null, tolerancia = 1): { diferenca: number | null; situacao: SituacaoCaixa } {
  if (esperado == null) return { diferenca: null, situacao: 'sem_troco' }
  if (contado == null) return { diferenca: null, situacao: 'sem_contagem' }
  const d = r2(contado - esperado)
  if (Math.abs(d) <= tolerancia) return { diferenca: d, situacao: 'ok' }
  return { diferenca: d, situacao: d > 0 ? 'sobra' : 'falta' }
}

// ───────────── Quando cai no banco ─────────────

export type ConfigCaixa = {
  /** Dias ÚTEIS até o cartão da maquininha cair (débito). */
  debitoDiasUteis: number
  /** Dias ÚTEIS até o crédito cair. 1 = antecipação automática (o extrato mostra "ANTECIPAÇÃO | CRÉDITO"); sem antecipação seria ~30 dias corridos. */
  creditoDiasUteis: number
  /** Vale-refeição: dias corridos (varia por bandeira; ajuste aqui). */
  voucherDias: number
  /** Online do Anota Aí: dias corridos (mesma regra da Conciliação). */
  onlineAnotaaiDias: number
  /** iFood: dia da semana do repasse (0 = domingo) e semanas após o fechamento (mesma regra da Conciliação). */
  ifoodDiaPagamento: number
  ifoodSemanasAposFechamento: number
  /** Diferença aceita entre o previsto e o que caiu (R$). */
  toleranciaBanco: number
}

export const CONFIG_CAIXA: ConfigCaixa = {
  debitoDiasUteis: CONFIG_RECEBIMENTO.cartaoDias,
  creditoDiasUteis: CONFIG_RECEBIMENTO.cartaoDias,
  voucherDias: 30,
  onlineAnotaaiDias: CONFIG_RECEBIMENTO.onlineAnotaaiDias,
  ifoodDiaPagamento: CONFIG_RECEBIMENTO.ifood.diaPagamento,
  ifoodSemanasAposFechamento: CONFIG_RECEBIMENTO.ifood.semanasAposFechamento,
  toleranciaBanco: 2,
}

const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const somarDias = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d) }

/** Soma dias úteis (pula sábado e domingo; feriados NÃO são considerados). */
export function somarDiasUteis(s: string, n: number): string {
  const d = parse(s)
  let faltam = n
  while (faltam > 0) {
    d.setDate(d.getDate() + 1)
    const dow = d.getDay()
    if (dow !== 0 && dow !== 6) faltam--
  }
  return fmt(d)
}

/** Data do repasse semanal do iFood: semana segunda–domingo; paga no dia configurado da(s) semana(s) seguinte(s). */
export function dataRepasseIfood(dataVenda: string, cfg: ConfigCaixa = CONFIG_CAIXA): string {
  const d = parse(dataVenda)
  const dow = (d.getDay() + 6) % 7 // 0 = segunda
  const segunda = somarDias(dataVenda, -dow)
  const offsetDia = (cfg.ifoodDiaPagamento + 6) % 7 // dias após a segunda
  return somarDias(segunda, 7 * cfg.ifoodSemanasAposFechamento + offsetDia)
}

export type Destino = 'gaveta' | 'maquininha' | 'online_anotaai' | 'repasse_ifood' | 'desconhecido'

export const NOME_DESTINO: Record<Destino, string> = {
  gaveta: 'Gaveta do caixa',
  maquininha: 'Maquininha → banco',
  online_anotaai: 'Online Anota Aí → banco',
  repasse_ifood: 'Repasse semanal do iFood',
  desconhecido: 'Sem previsão',
}

/** Onde e quando a venda vira dinheiro. dataPrevista null = não há como prever. */
export function previsao(forma: Forma, dataVenda: string, cfg: ConfigCaixa = CONFIG_CAIXA): { destino: Destino; dataPrevista: string | null } {
  switch (forma) {
    case 'dinheiro': return { destino: 'gaveta', dataPrevista: dataVenda }
    case 'cartao_debito': return { destino: 'maquininha', dataPrevista: somarDiasUteis(dataVenda, cfg.debitoDiasUteis) }
    case 'cartao_credito':
    case 'cartao_nao_informado': return { destino: 'maquininha', dataPrevista: somarDiasUteis(dataVenda, cfg.creditoDiasUteis) }
    case 'cartao_voucher': return { destino: 'maquininha', dataPrevista: somarDias(dataVenda, cfg.voucherDias) }
    case 'online_anotaai': return { destino: 'online_anotaai', dataPrevista: somarDias(dataVenda, cfg.onlineAnotaaiDias) }
    case 'online_ifood': return { destino: 'repasse_ifood', dataPrevista: dataRepasseIfood(dataVenda, cfg) }
    default: return { destino: 'desconhecido', dataPrevista: null }
  }
}

/** Tipo de entrada do extrato, pela descrição (heurística; confira no extrato). */
export type TipoEntradaBanco = 'maquininha' | 'online_anotaai' | 'repasse_ifood' | 'pix' | 'outra'
export function tipoEntradaBanco(descricao: string | null): TipoEntradaBanco {
  const d = (descricao ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  if (/RECEBIMENTO VEND|STONE|TON /.test(d)) return 'maquininha'
  if (/REPASSE IFOOD|ANTECIPACAO SEMANAL/.test(d)) return 'repasse_ifood'
  if (/IFOOD/.test(d)) return 'online_anotaai'
  if (/PIX/.test(d)) return 'pix'
  return 'outra'
}

export type StatusBanco = 'nao_venceu' | 'caiu' | 'diferente' | 'nao_caiu' | 'sem_extrato' | 'sem_previsao'

export const NOME_STATUS_BANCO: Record<StatusBanco, string> = {
  nao_venceu: 'Ainda não era para cair',
  caiu: 'Caiu',
  diferente: 'Caiu valor diferente',
  nao_caiu: 'Não caiu',
  sem_extrato: 'Sem extrato do dia',
  sem_previsao: 'Sem previsão',
}

/**
 * Compara o previsto para cair numa data com o que entrou no banco naquela data.
 * `recebido` null = não há extrato daquela data (conta não sincronizada ainda).
 */
export function conferirBanco(previsto: number, dataPrevista: string | null, recebido: number | null, hoje: string, tol = CONFIG_CAIXA.toleranciaBanco): StatusBanco {
  if (!dataPrevista) return 'sem_previsao'
  if (dataPrevista > hoje) return 'nao_venceu'
  if (recebido == null) return 'sem_extrato'
  if (recebido <= 0) return 'nao_caiu'
  // Antecipação e taxa da maquininha reduzem o valor: até 6% a menos ainda conta como "caiu" (descontada a taxa).
  if (recebido >= previsto * 0.94 - tol && recebido <= previsto + tol) return 'caiu'
  return 'diferente'
}
