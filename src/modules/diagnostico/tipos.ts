// Tipos de entrada do motor de diagnóstico.
// O motor recebe os dados nos formatos dos contratos (src/domain/contratos.ts)
// mais algumas visões que só o diagnóstico usa (DRE, margem por produto, saúde dos dados).
import type { Canal, Lacuna, Movimento, Repasse, ResumoCanal, ResumoFinanceiro } from '../../domain/contratos'

export type FonteId = 'resumo' | 'movimentos' | 'canais' | 'repasses' | 'recebiveis' | 'dre' | 'produtos' | 'saude' | 'premissas'

export const NOME_FONTE: Record<FonteId, string> = {
  resumo: 'Saldos e contas a pagar (Financeiro)',
  movimentos: 'Entradas e saídas (Financeiro)',
  canais: 'Vendas por canal (Conciliação)',
  repasses: 'Repasses dos canais (Conciliação)',
  recebiveis: 'Recebíveis previstos (Conciliação)',
  dre: 'DRE mensal',
  produtos: 'Margem por produto',
  saude: 'Saúde dos dados',
  premissas: 'Premissas e metas do plano',
}

export type StatusFonte = { id: FonteId; ok: boolean; erro?: string; fontes: string[] }

export type DreMes = {
  mes: string // YYYY-MM-01
  receitaBruta: number | null
  receitaLiquida: number | null
  taxas: number | null
  cmv: number | null
  custoFixo: number | null
  resultado: number | null
}

export type ProdutoMargem = {
  nome: string
  precoVenda: number | null
  cmvPct: number | null // fração
  mcIfoodPct: number | null // fração
  mcDireto: number | null // R$ por unidade
  semaforo: string | null
}

export type SaudeDados = {
  confiancaDrePct: number | null // 0-100
  insumosSemCusto: number | null
  insumosEstoqueNegativo: number | null
  movimentacoesCustoZero: number | null
  notasNaoLancadas: number | null
  itensNfSemDepara: number | null
  produtosPendentes: number | null
}

export type Recebivel = { data: string; valor: number; canal: Canal }

export type EntradaDiagnostico = {
  hoje: string
  demo: boolean
  resumo: ResumoFinanceiro | null
  /** Até 120 dias para trás (a média móvel usa o histórico). */
  movimentos: Movimento[] | null
  /** Últimos 30 dias. */
  canais: ResumoCanal[] | null
  repasses: Repasse[] | null
  recebiveis: Recebivel[] | null
  dre: DreMes[] | null
  produtos: ProdutoMargem[] | null
  saude: SaudeDados | null
  premissas: Record<string, number> | null
  /** Data (local) do último pedido importado em `pedidos`. null = não foi possível consultar. */
  ultimoPedido: { data: string | null; fontes: string[] } | null
  /** Saldo no início do período de 30 dias, quando existe registro independente. */
  saldoInicialPeriodo: number | null
  status: StatusFonte[]
  lacunas: Lacuna[]
}
