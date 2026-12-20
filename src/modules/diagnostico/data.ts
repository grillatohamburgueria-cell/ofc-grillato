// Carrega os dados do diagnóstico. Cada fonte tem seu próprio try/catch:
// se uma falhar, o diagnóstico continua com as outras e registra a lacuna.
import { financeiro } from '../financeiro/api'
import { conciliacao } from '../conciliacao/api'
import { supabase } from '../../lib/supabase'
import { isDemo } from '../../lib/demo'
import { addDays, today, ymd } from '../../lib/format'
import type { Lacuna } from '../../domain/contratos'
import { entradaDemo } from './demo'
import { periodoAnalise } from './motor'
import type { DreMes, EntradaDiagnostico, FonteId, ProdutoMargem, SaudeDados, StatusFonte } from './tipos'

const DIAS_HISTORICO = 120
const HORIZONTE_MAX = 30

async function tentar<T>(id: FonteId, status: StatusFonte[], lacunas: Lacuna[], fn: () => Promise<{ dado: T; fontes: string[]; lacunas?: Lacuna[] }>): Promise<T | null> {
  try {
    const r = await fn()
    status.push({ id, ok: true, fontes: r.fontes })
    lacunas.push(...(r.lacunas ?? []))
    return r.dado
  } catch (e) {
    status.push({ id, ok: false, fontes: [], erro: e instanceof Error ? e.message : String(e) })
    return null
  }
}

function q<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  if (res.data == null) throw new Error('sem dados')
  return res.data
}

export async function carregarEntrada(hoje = today()): Promise<EntradaDiagnostico> {
  if (isDemo()) return entradaDemo(hoje)
  const status: StatusFonte[] = []
  const lacunas: Lacuna[] = []
  const p30 = periodoAnalise(hoje)
  const pHist = { inicio: addDays(hoje, -(DIAS_HISTORICO - 1)), fim: hoje }

  const ultimoPedido = supabase.from('pedidos').select('created_at').order('created_at', { ascending: false }).limit(1)
    .then((r) => (r.error ? null : { data: r.data?.[0]?.created_at ? ymd(new Date(r.data[0].created_at)) : null, fontes: ['pedidos'] }), () => null)

  const [resumo, movimentos, canais, repasses, recebiveis, dre, produtos, saude, premissas] = await Promise.all([
    tentar('resumo', status, lacunas, async () => {
      const r = await financeiro.resumo(hoje)
      return { dado: r, fontes: r.fontes, lacunas: r.lacunas }
    }),
    tentar('movimentos', status, lacunas, async () => {
      const r = await financeiro.movimentos(pHist)
      return { dado: r.itens, fontes: r.fontes, lacunas: r.lacunas }
    }),
    tentar('canais', status, lacunas, async () => {
      const r = await conciliacao.resumoCanais(p30)
      return { dado: r.canais, fontes: r.fontes, lacunas: r.lacunas }
    }),
    tentar('repasses', status, lacunas, async () => {
      const r = await conciliacao.repasses(p30, hoje)
      return { dado: r.itens, fontes: r.fontes, lacunas: r.lacunas }
    }),
    tentar('recebiveis', status, lacunas, async () => {
      const r = await conciliacao.recebiveisPrevistos(hoje, HORIZONTE_MAX)
      return { dado: r.itens, fontes: r.fontes, lacunas: r.lacunas }
    }),
    tentar('dre', status, lacunas, async () => {
      const rows = q(await supabase.from('vw_dre_mensal').select('*').order('mes', { ascending: false }).limit(6))
      const dado: DreMes[] = rows.filter((r) => r.mes).map((r) => ({
        mes: r.mes!.slice(0, 10), receitaBruta: r.receita_bruta, receitaLiquida: r.receita_liquida, taxas: r.taxa_plataforma,
        cmv: r.cmv, custoFixo: r.custo_fixo, resultado: r.resultado_operacional,
      }))
      return { dado, fontes: ['vw_dre_mensal'] }
    }),
    tentar('produtos', status, lacunas, async () => {
      const rows = q(await supabase.from('v_margem_produto').select('*'))
      const dado: ProdutoMargem[] = rows.map((r) => ({
        nome: r.nome ?? 'Produto sem nome', precoVenda: r.preco_venda, cmvPct: r.cmv_pct != null && r.cmv_pct > 1 ? r.cmv_pct / 100 : r.cmv_pct,
        mcIfoodPct: r.mc_ifood_pct != null && r.mc_ifood_pct > 1 ? r.mc_ifood_pct / 100 : r.mc_ifood_pct, mcDireto: r.mc_direto, semaforo: r.semaforo_margem,
      }))
      return { dado, fontes: ['v_margem_produto'] }
    }),
    tentar('saude', status, lacunas, async () => {
      const rows = q(await supabase.from('v_saude_dados').select('*').limit(1))
      const r = rows[0]
      if (!r) throw new Error('visão vazia')
      const dado: SaudeDados = {
        confiancaDrePct: r.confianca_dre_pct, insumosSemCusto: r.insumos_sem_custo, insumosEstoqueNegativo: r.insumos_estoque_negativo,
        movimentacoesCustoZero: r.movimentacoes_custo_zero, notasNaoLancadas: r.notas_nao_commitadas, itensNfSemDepara: r.itens_nf_sem_depara, produtosPendentes: r.produtos_pendentes,
      }
      return { dado, fontes: ['v_saude_dados'] }
    }),
    tentar('premissas', status, lacunas, async () => {
      const rows = q(await supabase.from('plano_premissas').select('chave, valor'))
      return { dado: Object.fromEntries(rows.map((r) => [r.chave, Number(r.valor)])), fontes: ['plano_premissas'] }
    }),
  ])

  return {
    hoje, demo: false, ultimoPedido: await ultimoPedido, resumo, movimentos, canais, repasses, recebiveis, dre, produtos, saude, premissas,
    // Não há registro independente do saldo no início do período nos contratos atuais.
    saldoInicialPeriodo: null,
    status, lacunas,
  }
}

// Cache simples para as quatro telas não recarregarem tudo a cada troca.
let cache: { hoje: string; p: Promise<EntradaDiagnostico> } | null = null
export function entradaComCache(forcar = false): Promise<EntradaDiagnostico> {
  const h = today()
  if (forcar || !cache || cache.hoje !== h) {
    cache = { hoje: h, p: carregarEntrada(h) }
    cache.p.catch(() => { cache = null })
  }
  return cache.p
}
