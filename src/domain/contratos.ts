// Contratos entre as áreas do GRILLATO OS.
// Financeiro e Conciliação IMPLEMENTAM estas funções em src/modules/<area>/api.ts.
// Diagnóstico CONSOME estas funções. Não mude uma assinatura sem avisar o diretor geral.
//
// Regras de ouro (vale para todos):
// - Valor desconhecido é null, NUNCA 0. Zero significa "medido e deu zero".
// - Faturamento não é dinheiro disponível. Compra não é CMV.
// - Toda estrutura traz `fontes`: de quais tabelas/visões do banco o número saiu.
// - Datas são strings 'YYYY-MM-DD' no fuso local.

export type Periodo = { inicio: string; fim: string } // inclusivo

export type Fontes = { fontes: string[] }

/** Lacuna de dados: algo que falta para a conclusão ser confiável. */
export type Lacuna = { dado: string; impacto: string; comoResolver: string }

// ───────────── Financeiro ─────────────

export type SaldoConta = {
  contaId: string | null
  conta: string
  saldo: number | null // null = não há como saber (ex.: conta sem saldo inicial)
  atualizadoEm: string | null
  origem: 'cadastro' | 'sync_banco' | 'calculado' | 'desconhecida' | 'caixa'
}

export type Movimento = {
  id: string
  data: string
  valor: number // positivo = entrada, negativo = saída
  categoria: string | null
  grupo: string | null // receita | custo_fixo | custo_variavel | operacional | imposto | divida | retirada | transferencia | ...
  conta: string | null
  formaPagamento: string | null
  descricao: string | null
  origem: string // tabela de onde veio: lancamentos | bi_caixa | contas_a_pagar | ...
  documento: string | null
  responsavel: string | null
}

export type Compromisso = {
  id: string
  tipo: 'pagar' | 'receber'
  descricao: string
  categoria: string | null
  valor: number // sempre positivo
  vencimento: string
  status: 'aberto' | 'atrasado' | 'pago' | 'cancelado'
  origem: string
}

export type ProjecaoDia = { data: string; entradas: number; saidas: number; saldo: number }

export type ResumoFinanceiro = Fontes & {
  saldos: SaldoConta[]
  saldoConsolidado: number | null
  aPagar: Compromisso[]
  aReceber: Compromisso[]
  lacunas: Lacuna[]
}

export interface FinanceiroApi {
  resumo(hoje: string): Promise<ResumoFinanceiro>
  movimentos(p: Periodo): Promise<Fontes & { itens: Movimento[]; lacunas: Lacuna[] }>
  /** Função pura: projeta o caixa dia a dia a partir do saldo e dos compromissos. */
  projetar(saldoInicial: number, compromissos: Compromisso[], hoje: string, dias: number, recebiveisPrevistos?: { data: string; valor: number }[]): ProjecaoDia[]
  /** Função pura: primeira data com saldo < 0, ou null. */
  dataCaixaNegativo(p: ProjecaoDia[]): string | null
}

// ───────────── Vendas e conciliação ─────────────

export type Canal = 'ifood' | 'anotaai' | 'whatsapp' | 'keeta' | 'stone' | 'balcao' | 'outro'

export type ResumoCanal = {
  canal: Canal
  pedidos: number
  bruto: number // subtotal + taxa de entrega cobrada do cliente
  descontos: number
  taxasPlataforma: number
  frete: number // custo de entrega da operação, quando conhecido
  cancelamentos: number
  liquido: number // bruto - descontos - taxas - cancelamentos
  recebido: number | null // null = não há como conciliar (sem extrato/repasse)
  pendente: number | null
  margemContribuicao: number | null // fração; null se faltar CMV
}

export type Repasse = {
  canal: Canal
  referencia: string // período ou id do repasse
  previsto: number
  dataPrevista: string
  recebido: number | null
  dataRecebida: string | null
  status: 'ok' | 'pendente' | 'atrasado' | 'divergente' | 'sem_dados'
  diferenca: number | null
}

export interface ConciliacaoApi {
  resumoCanais(p: Periodo): Promise<Fontes & { canais: ResumoCanal[]; lacunas: Lacuna[] }>
  repasses(p: Periodo, hoje: string): Promise<Fontes & { itens: Repasse[]; lacunas: Lacuna[] }>
  /** Recebíveis previstos (data, valor) para alimentar a projeção de caixa. */
  recebiveisPrevistos(hoje: string, dias: number): Promise<Fontes & { itens: { data: string; valor: number; canal: Canal }[]; lacunas: Lacuna[] }>
}
