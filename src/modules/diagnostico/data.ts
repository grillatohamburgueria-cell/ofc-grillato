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
import { calcularSaldoInicial, contaDaEmpresa, type ContaParaSaldo, type LinhaExtratoSaldo } from './saldoInicial'
import type { DreMes, EntradaDiagnostico, FonteId, ProdutoMargem, SaldoInicialCalculado, SaudeDados, StatusFonte } from './tipos'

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

/**
 * Saldo no início do período = saldo de hoje das contas da empresa − extrato dessas contas desde o início.
 * Falhou alguma consulta: devolve null (a tela continua dizendo que falta o saldo inicial).
 */
async function saldoInicialPeloExtrato(inicio: string, hoje: string): Promise<SaldoInicialCalculado | null> {
  try {
    const contasRows = q(await supabase.from('contas_bancarias').select('id, nome, tipo, pessoal, ativo, saldo_atual, saldo_atualizado_em'))
    const contas: ContaParaSaldo[] = contasRows.map((c) => ({
      id: c.id, nome: c.nome, tipo: c.tipo, pessoal: !!c.pessoal, ativo: c.ativo !== false,
      saldoAtual: c.saldo_atual == null ? null : Number(c.saldo_atual),
      saldoEm: c.saldo_atualizado_em ? ymd(new Date(c.saldo_atualizado_em)) : null,
    }))
    const ids = contas.filter((c) => contaDaEmpresa(c) && c.saldoAtual != null).map((c) => c.id)
    if (!ids.length) return null
    const extrato: LinhaExtratoSaldo[] = []
    for (let de = 0; ; de += 1000) {
      const rows = q(await supabase.from('extrato_bancario').select('conta_bancaria_id, data, valor').in('conta_bancaria_id', ids).gte('data', inicio).order('data').order('id').range(de, de + 999))
      for (const r of rows) if (r.conta_bancaria_id) extrato.push({ contaId: r.conta_bancaria_id, data: r.data, valor: Number(r.valor) })
      if (rows.length < 1000) break
    }
    const primeiros = await Promise.all(ids.map(async (id) => {
      const r = q(await supabase.from('extrato_bancario').select('data').eq('conta_bancaria_id', id).order('data').limit(1))
      return [id, r[0]?.data ?? null] as const
    }))
    return calcularSaldoInicial({ inicio, hoje, contas, extrato, primeiroExtrato: Object.fromEntries(primeiros) })
  } catch {
    return null
  }
}

export async function carregarEntrada(hoje = today()): Promise<EntradaDiagnostico> {
  if (isDemo()) return entradaDemo(hoje)
  const status: StatusFonte[] = []
  const lacunas: Lacuna[] = []
  const p30 = periodoAnalise(hoje)
  const pHist = { inicio: addDays(hoje, -(DIAS_HISTORICO - 1)), fim: hoje }

  const ultimoPedido = supabase.from('pedidos').select('created_at').order('created_at', { ascending: false }).limit(1)
    .then((r) => (r.error ? null : { data: r.data?.[0]?.created_at ? ymd(new Date(r.data[0].created_at)) : null, fontes: ['pedidos'] }), () => null)

  const saldoInicial = saldoInicialPeloExtrato(p30.inicio, hoje)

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

  // Não há saldo registrado no início do período: é calculado a partir do saldo de hoje e do extrato (com avisos).
  const calc = await saldoInicial
  return {
    hoje, demo: false, ultimoPedido: await ultimoPedido, resumo, movimentos, canais, repasses, recebiveis, dre, produtos, saude, premissas,
    saldoInicialPeriodo: calc?.valor ?? null,
    saldoInicialCalculado: calc,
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
