// Leitura e gravação do relatório mensal do iFood (tabelas ifood_relatorio_importacoes e
// ifood_lancamentos, view v_ifood_mensal; migration 20261226000000_ifood_relatorio.sql).
import { isDemo } from '../../../lib/demo'
import { today } from '../../../lib/format'
import { supabase } from '../../../lib/supabase'
import { mesesDemo, type MesIfood } from './demo'
import { repassesJuntos, type LinhaIfood, type RepasseSemana } from './relatorio'

export type { MesIfood }

type LinhaView = Record<string, unknown> & { competencia: string; repasses: { data: string; valor: number; apuracao_inicio: string | null; apuracao_fim: string | null; pedidos: number }[] | null }

const n = (v: unknown) => (v == null ? 0 : Number(v))

export function mesDaView(r: LinhaView): MesIfood {
  const promo = (p: string) => {
    const o = { item: n(r[`${p}_item`]), entrega: n(r[`${p}_entrega`]), carrinho: n(r[`${p}_carrinho`]), outras: n(r[`${p}_outras`]), total: n(r[p]) }
    return o
  }
  return {
    competencia: String(r.competencia).slice(0, 10),
    linhas: n(r.linhas), pedidos: n(r.pedidos), vendas: n(r.vendas),
    comissao: n(r.comissao), baseComissao: n(r.base_comissao), taxaTransacao: n(r.taxa_transacao), outrasCobrancas: n(r.outras_cobrancas),
    taxasComissoes: n(r.taxas_comissoes), taxaServicoCliente: n(r.taxa_servico_cliente), outrasRetencoes: n(r.outras_retencoes),
    promoLoja: promo('promo_loja'), promoIfood: promo('promo_ifood'),
    reembolsos: n(r.reembolsos), outros: n(r.outros), ajustes: n(r.ajustes), totalFaturamento: n(r.total_faturamento),
    recebidoDiretoLoja: n(r.recebido_direto_loja), pagoPeloIfood: n(r.pago_pelo_ifood),
    repasses: (r.repasses ?? []).map((x) => ({ data: String(x.data).slice(0, 10), valor: n(x.valor), apuracaoInicio: x.apuracao_inicio, apuracaoFim: x.apuracao_fim, pedidos: n(x.pedidos) })),
    cobertura: r.cobertura_inicio && r.cobertura_fim ? { inicio: String(r.cobertura_inicio), fim: String(r.cobertura_fim) } : null,
    arquivo: (r.arquivo_nome as string | null) ?? null,
    importadoEm: (r.importado_em as string | null) ?? null,
  }
}

/** Meses importados, do mais novo para o mais antigo. */
export async function mesesImportados(): Promise<MesIfood[]> {
  if (isDemo()) return mesesDemo(today()).sort((a, b) => b.competencia.localeCompare(a.competencia))
  const { data, error } = await supabase.from('v_ifood_mensal').select('*').order('competencia', { ascending: false })
  if (error) {
    if (/does not exist|relation .* not exist|schema cache/i.test(error.message)) {
      throw new Error('As tabelas do relatório do iFood ainda não existem no banco. Peça para aplicar a migration 20261226000000_ifood_relatorio.sql.')
    }
    throw new Error(error.message)
  }
  return ((data ?? []) as LinhaView[]).map(mesDaView)
}

/** Só as competências importadas (para lembrete e meses faltando). */
export async function competenciasImportadas(): Promise<string[]> {
  if (isDemo()) return mesesDemo(today()).map((m) => m.competencia)
  const { data, error } = await supabase.from('ifood_relatorio_importacoes').select('competencia')
  if (error) throw new Error(error.message)
  return ((data ?? []) as { competencia: string }[]).map((r) => String(r.competencia).slice(0, 10))
}

/** Grava o mês (substitui se já existir). Devolve o resumo calculado pelo banco. */
export async function importarMes(competencia: string, arquivo: string, linhas: LinhaIfood[]): Promise<MesIfood> {
  const { data, error } = await supabase.rpc('fn_ifood_importar', { p_competencia: competencia, p_arquivo: arquivo, p_linhas: linhas })
  if (error) throw new Error(error.message)
  limparCacheIfood()
  return mesDaView({ ...(data as LinhaView), arquivo_nome: arquivo })
}

// ───────────── Para a conciliação e o fluxo de caixa ─────────────

export type DadosRelatorio = {
  /** Repasses do relatório (somados entre meses pela data). */
  repasses: RepasseSemana[]
  /** Dias de venda que o relatório cobre (as estimativas desses dias são trocadas pelo relatório). */
  coberturas: { inicio: string; fim: string }[]
}

let cache: Promise<DadosRelatorio> | null = null
export const limparCacheIfood = () => { cache = null }

/** Nunca falha: se as tabelas ainda não existirem ou der erro, volta vazio e as telas seguem com a estimativa. */
export function dadosRelatorioIfood(): Promise<DadosRelatorio> {
  if (!cache) {
    cache = mesesImportados()
      .then((ms) => ({ repasses: repassesJuntos(ms), coberturas: ms.map((m) => m.cobertura).filter((c): c is { inicio: string; fim: string } => !!c) }))
      .catch(() => { cache = null; return { repasses: [], coberturas: [] } })
  }
  return cache
}
