import { GRUPO as GRUPO_EXTRATO, GRUPOS_DESPESA_EMPRESA } from './classificacao'
// Implementação do contrato FinanceiroApi (ver src/domain/contratos.ts).
// Responsável: agente financeiro.
//
// Regras: valor desconhecido é null (nunca 0); faturamento não é caixa; somente leitura no banco.
import type { Compromisso, FinanceiroApi, Fontes, Lacuna, Movimento, Periodo, ResumoFinanceiro, SaldoConta } from '../../domain/contratos'
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import {
  dataCaixaNegativo, grupoEspecial, juntarFontes, possiveisDuplicados, previstosDoPlano, projetar,
  semPrevistosJaLancados, statusPorData,
} from './calculos'
import { demoContasLancadas, demoLacunas, demoMovimentos, demoPrevistos, demoSaldos } from './demo'

/** Horizonte (dias) dos custos fixos previstos que entram no resumo. */
export const HORIZONTE_PREVISTOS = 60

export type CompromissoDetalhe = Compromisso & { formaPagamento: string | null; nota?: string | null }

export type ContasView = Fontes & {
  saldos: SaldoConta[]
  saldoConsolidado: number | null
  contasCadastradas: number
  /** Integração Open Finance (Pluggy) registrada em `configuracoes`. Nunca traz credenciais. */
  sincronizacao: { itensConectados: number; contas: number; atualizadoEm: string | null } | null
  lacunas: Lacuna[]
}

export type PagarReceberView = Fontes & {
  aPagar: CompromissoDetalhe[]
  aReceber: CompromissoDetalhe[]
  previstos: CompromissoDetalhe[]
  lacunas: Lacuna[]
}

export type LancamentosView = Fontes & {
  itens: Movimento[]
  /** id → id do lançamento parecido (possível pagamento duplicado). */
  duplicados: Record<string, string>
  categorias: string[]
  lacunas: Lacuna[]
}

// ───────────── leitura do banco ─────────────

const PAGO_CAP = new Set(['pago'])
const PAGO_CAR = new Set(['recebido'])

type ContaRow = { id: string; nome: string; tipo: string | null; saldo_inicial: number; ativo: boolean; updated_at: string | null; created_at: string | null; pluggy_account_id: string | null; saldo_atual: number | null; saldo_atualizado_em: string | null; pessoal: boolean }

async function lerContasBancarias(): Promise<ContaRow[]> {
  return must(await supabase.from('contas_bancarias').select('id, nome, tipo, saldo_inicial, ativo, updated_at, created_at, pluggy_account_id, saldo_atual, saldo_atualizado_em, pessoal').eq('ativo', true))
}

/**
 * Lê só os campos de saldo da integração Pluggy. A linha pode ter identificadores
 * da integração; nada disso é exibido. Outras chaves de `configuracoes` (que podem
 * guardar credenciais) não são lidas.
 */
async function lerPluggy(): Promise<{ itens: number; contas: { nome: string; tipo: string; saldo: number }[]; atualizadoEm: string | null } | null> {
  const res = await supabase
    .from('configuracoes')
    .select('contas:valor->contas, itens:valor->item_ids, atualizado:valor->>atualizado_em')
    .eq('chave', 'pluggy')
    .maybeSingle()
  if (res.error || !res.data) return null
  const row = res.data as unknown as { contas: unknown; itens: unknown; atualizado: string | null }
  const contas = Array.isArray(row.contas)
    ? (row.contas as Record<string, unknown>[]).map((c) => ({ nome: String(c.nome ?? 'Conta'), tipo: String(c.tipo ?? ''), saldo: Number(c.saldo) }))
    : []
  return { itens: Array.isArray(row.itens) ? row.itens.length : 0, contas, atualizadoEm: row.atualizado ?? null }
}

type CapRow = { id: string; descricao: string; categoria: string | null; valor: number; data_vencimento: string; data_pagamento: string | null; status: string; forma_pagamento: string | null; conta_bancaria_id: string | null; nf_entrada_id: string | null }
type CarRow = { id: string; descricao: string; categoria: string | null; valor: number; data_vencimento: string; data_recebimento: string | null; status: string; forma_recebimento: string | null; conta_bancaria_id: string | null; pedido_id: string | null }

const CAP_COLS = 'id, descricao, categoria, valor, data_vencimento, data_pagamento, status, forma_pagamento, conta_bancaria_id, nf_entrada_id'
const CAR_COLS = 'id, descricao, categoria, valor, data_vencimento, data_recebimento, status, forma_recebimento, conta_bancaria_id, pedido_id'

function capParaCompromisso(r: CapRow, hoje: string): CompromissoDetalhe {
  const pago = PAGO_CAP.has(r.status) || !!r.data_pagamento
  const base: Compromisso['status'] = r.status === 'cancelado' ? 'cancelado' : pago ? 'pago' : 'aberto'
  const status = statusPorData(base, r.data_vencimento, hoje)
  return {
    id: r.id, tipo: 'pagar', descricao: r.descricao, categoria: r.categoria, valor: Number(r.valor), vencimento: r.data_vencimento,
    status, origem: 'contas_a_pagar', formaPagamento: r.forma_pagamento,
    nota: status === 'atrasado' && /cartao|cartão/i.test(r.forma_pagamento ?? '')
      ? 'Parcela no cartão de crédito: confirme se já foi paga na fatura e dê baixa.'
      : null,
  }
}
function carParaCompromisso(r: CarRow, hoje: string): CompromissoDetalhe {
  const recebido = PAGO_CAR.has(r.status) || !!r.data_recebimento
  const base: Compromisso['status'] = r.status === 'cancelado' ? 'cancelado' : recebido ? 'pago' : 'aberto'
  return {
    id: r.id, tipo: 'receber', descricao: r.descricao, categoria: r.categoria, valor: Number(r.valor), vencimento: r.data_vencimento,
    status: statusPorData(base, r.data_vencimento, hoje), origem: 'contas_a_receber', formaPagamento: r.forma_recebimento,
  }
}

async function lerPlano() {
  return must(await supabase.from('plano_custos_fixos').select('id, nome, valor, dia_vencimento, ativo, forma_pagamento').eq('ativo', true))
}

// ───────────── telas ─────────────

export async function contasESaldos(hoje: string): Promise<ContasView> {
  if (isDemo()) {
    const saldos = demoSaldos(hoje)
    saldos.push({ contaId: null, conta: 'Dinheiro em caixa (gaveta)', saldo: 243, atualizadoEm: hoje, origem: 'caixa' })
    return {
      saldos, saldoConsolidado: saldos.reduce((s, c) => s + (c.saldo ?? 0), 0), contasCadastradas: saldos.length,
      sincronizacao: null, fontes: ['dados de exemplo'], lacunas: [],
    }
  }
  const [contas, pluggy, capPagos] = await Promise.all([
    lerContasBancarias(),
    lerPluggy(),
    supabase.from('contas_a_pagar').select('valor, conta_bancaria_id').not('conta_bancaria_id', 'is', null).eq('status', 'pago').then(must),
  ])
  const carPagos = must(await supabase.from('contas_a_receber').select('valor, conta_bancaria_id').not('conta_bancaria_id', 'is', null).eq('status', 'recebido'))
  const lacunas: Lacuna[] = []
  const fontes = ['contas_bancarias', 'configuracoes (chave pluggy: só saldo e data)']

  const saldos: SaldoConta[] = contas.map((c) => {
    if (c.saldo_atual != null) {
      return {
        contaId: c.id, conta: `${c.tipo === 'cartao_credito' ? `${c.nome} (fatura)` : c.nome}${c.pessoal ? ' · pessoal' : ''}`,
        saldo: c.tipo === 'cartao_credito' ? -Math.abs(Number(c.saldo_atual)) : Number(c.saldo_atual),
        atualizadoEm: c.saldo_atualizado_em?.slice(0, 10) ?? null, origem: c.pluggy_account_id ? 'sync_banco' : 'cadastro',
      }
    }
    const saidas = (capPagos as { valor: number; conta_bancaria_id: string | null }[]).filter((p) => p.conta_bancaria_id === c.id).reduce((s, p) => s + Number(p.valor), 0)
    const entradas = (carPagos as { valor: number; conta_bancaria_id: string | null }[]).filter((p) => p.conta_bancaria_id === c.id).reduce((s, p) => s + Number(p.valor), 0)
    const mexeu = saidas !== 0 || entradas !== 0
    return {
      contaId: c.id, conta: c.nome, saldo: Number(c.saldo_inicial) + entradas - saidas,
      atualizadoEm: (c.updated_at ?? c.created_at)?.slice(0, 10) ?? null,
      origem: mexeu ? 'calculado' : 'cadastro',
    }
  })
  if (contas.length) {
    fontes.push('contas_a_pagar (pagas)', 'contas_a_receber (recebidas)')
    lacunas.push({
      dado: 'Data do saldo inicial das contas',
      impacto: 'O saldo calculado = saldo inicial + recebimentos − pagamentos com conta informada. Sem a data do saldo inicial, pode haver diferença para o extrato.',
      comoResolver: 'Conferir o saldo de cada conta com o extrato do banco e atualizar o saldo inicial.',
    })
  }

  // Sincronização Open Finance: só vale se houver conexão de fato (itens conectados e contas devolvidas).
  let sincronizacao: ContasView['sincronizacao'] = null
  const bancoSync = pluggy && pluggy.itens > 0 && pluggy.contas.length > 0
  if (pluggy) {
    sincronizacao = { itensConectados: pluggy.itens, contas: pluggy.contas.length, atualizadoEm: pluggy.atualizadoEm }
    if (!bancoSync) {
      lacunas.push({
        dado: 'Conexão bancária (Open Finance / Pluggy)',
        impacto: 'A integração existe, mas nenhum banco está conectado. O "saldo total" gravado nela não é um saldo real e não é usado.',
        comoResolver: 'Clicar em "Conectar banco" nesta tela e entrar no banco pelo Open Finance.',
      })
    }
  }

  // Dinheiro físico na gaveta (Caixa do dia): entra no total junto com os bancos.
  const caixaDin = await supabase.from('v_caixa_dinheiro').select('data, saldo').maybeSingle()
  if (!caixaDin.error && caixaDin.data && caixaDin.data.saldo != null) {
    saldos.push({
      contaId: null, conta: 'Dinheiro em caixa (gaveta)', saldo: Number(caixaDin.data.saldo),
      atualizadoEm: (caixaDin.data.data as string | null)?.slice(0, 10) ?? null, origem: 'caixa',
    })
    fontes.push('caixa_fechamentos (dinheiro em espécie)')
  }

  // Consolidado: só dinheiro disponível. Fatura de cartão aparece na lista, mas não entra na soma.
  // Contas pessoais do sócio também ficam fora: aparecem na lista, mas não são dinheiro da Grillato.
  // O dinheiro em caixa (contaId null, origem 'caixa') entra no consolidado.
  const disponiveis = saldos.filter((s) => s.origem === 'caixa' || !contas.find((c) => c.id === s.contaId && (c.tipo === 'cartao_credito' || c.pessoal)))
  const saldoConsolidado: number | null = disponiveis.length ? disponiveis.reduce((s, c) => s + (c.saldo ?? 0), 0) : null
  if (contas.some((c) => c.pluggy_account_id)) fontes.push('contas_bancarias (saldo sincronizado via Open Finance)')

  if (!contas.length) {
    lacunas.unshift({
      dado: 'Contas bancárias e saldos',
      impacto: 'Sem contas cadastradas não existe saldo de partida: o sistema não sabe quanto dinheiro há hoje.',
      comoResolver: 'Cadastrar cada conta (banco, conta da maquininha, caixa da loja) em contas_bancarias com o saldo do extrato de hoje.',
    })
  }
  const fechamentos = await supabase.from('v_caixa_livre').select('caixa, data').limit(1)
  if (!fechamentos.error && (!fechamentos.data?.length || fechamentos.data[0].caixa == null)) {
    fontes.push('v_caixa_livre')
    lacunas.push({
      dado: 'Fechamento de caixa diário',
      impacto: 'A visão de caixa livre depende de fechamentos diários, que estão vazios.',
      comoResolver: 'Registrar o fechamento do dia (caixa após o dia) em fechamentos_diarios.',
    })
  }
  return { saldos, saldoConsolidado, contasCadastradas: contas.length, sincronizacao, fontes, lacunas }
}

export async function pagarReceber(hoje: string, horizonte = HORIZONTE_PREVISTOS): Promise<PagarReceberView> {
  if (isDemo()) {
    return { aPagar: demoContasLancadas(hoje), aReceber: [], previstos: demoPrevistos(hoje), fontes: ['dados de exemplo'], lacunas: [] }
  }
  const [cap, car, plano, lanc] = await Promise.all([
    supabase.from('contas_a_pagar').select(CAP_COLS).neq('status', 'cancelado').is('data_pagamento', null).neq('status', 'pago').order('data_vencimento').then(must),
    supabase.from('contas_a_receber').select(CAR_COLS).neq('status', 'cancelado').is('data_recebimento', null).neq('status', 'recebido').order('data_vencimento').then(must),
    lerPlano(),
    supabase.from('lancamentos').select('id, tipo, descricao, valor, data_vencimento, data_pagamento, status, referencia_id').is('data_pagamento', null).not('data_vencimento', 'is', null).then(must),
  ])
  const aPagar = (cap as CapRow[]).map((r) => capParaCompromisso(r, hoje))
  const aReceber = (car as CarRow[]).map((r) => carParaCompromisso(r, hoje))
  // Lançamentos pendentes que não apontam para uma conta já listada.
  const ids = new Set([...aPagar, ...aReceber].map((c) => c.id))
  for (const l of lanc as { id: string; tipo: string; descricao: string; valor: number; data_vencimento: string; status: string | null; referencia_id: string | null }[]) {
    if (l.referencia_id && ids.has(l.referencia_id)) continue
    if (l.status && /pago|recebido|cancel/i.test(l.status)) continue
    const entrada = /receita|entrada|credito|crédito/i.test(l.tipo)
    const c: CompromissoDetalhe = {
      id: l.id, tipo: entrada ? 'receber' : 'pagar', descricao: l.descricao, categoria: null, valor: Math.abs(Number(l.valor)),
      vencimento: l.data_vencimento, status: statusPorData('aberto', l.data_vencimento, hoje), origem: 'lancamentos', formaPagamento: null,
    }
    ;(entrada ? aReceber : aPagar).push(c)
  }
  const formas = new Map(plano.map((p) => [p.id, p.forma_pagamento]))
  const previstos = semPrevistosJaLancados(previstosDoPlano(plano.map((p) => ({ ...p, valor: Number(p.valor) })), hoje, horizonte), aPagar)
    .map((c) => ({ ...c, formaPagamento: formas.get(c.id.slice(6, 42)) ?? null }))

  const lacunas: Lacuna[] = []
  if (!aReceber.length) {
    lacunas.push({
      dado: 'Contas a receber',
      impacto: 'Nenhum valor a receber está lançado. Repasses do iFood e de cartão só entram pela conciliação, se estiverem disponíveis.',
      comoResolver: 'Lançar em contas_a_receber os valores que vão cair (repasses, vendas a prazo).',
    })
  }
  if (aPagar.some((c) => c.nota)) {
    lacunas.push({
      dado: 'Baixa de parcelas pagas no cartão',
      impacto: 'Parcelas vencidas no cartão de crédito aparecem como atrasadas. Se já foram pagas na fatura, o total atrasado está inflado.',
      comoResolver: 'Dar baixa (status pago e data de pagamento) nas parcelas já quitadas.',
    })
  }
  lacunas.push({
    dado: 'Baixa dos custos fixos do plano',
    impacto: 'Custos fixos do plano aparecem só a partir de hoje, como previsão. O sistema não sabe se os do mês já foram pagos.',
    comoResolver: 'Lançar o pagamento de cada custo fixo quando acontecer (contas_a_pagar ou lancamentos).',
  })
  return {
    aPagar, aReceber, previstos,
    fontes: ['contas_a_pagar', 'contas_a_receber', 'lancamentos (pendentes)', 'plano_custos_fixos'],
    lacunas,
  }
}

export async function lancamentos(p: Periodo): Promise<LancamentosView> {
  let itens: Movimento[]
  let fontes: string[]
  let lacunas: Lacuna[]
  if (isDemo()) {
    itens = demoMovimentos(today()).filter((m) => m.data >= p.inicio && m.data <= p.fim)
    fontes = ['dados de exemplo']
    lacunas = demoLacunas
  } else {
    const r = await lerMovimentos(p)
    itens = r.itens; fontes = r.fontes; lacunas = r.lacunas
  }
  const dup = possiveisDuplicados(itens)
  const categorias = [...new Set(itens.map((m) => m.categoria).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return { itens, duplicados: Object.fromEntries(dup), categorias, fontes, lacunas }
}

async function lerMovimentos(p: Periodo): Promise<Fontes & { itens: Movimento[]; lacunas: Lacuna[] }> {
  const [cats, contas, lanc, bi, cap, car, ext] = await Promise.all([
    supabase.from('categorias_financeiras').select('id, nome, tipo').then(must),
    supabase.from('contas_bancarias').select('id, nome, pessoal').then(must),
    supabase.from('lancamentos').select('id, tipo, descricao, valor, data_pagamento, status, categoria_id, origem, referencia_id').gte('data_pagamento', p.inicio).lte('data_pagamento', p.fim).then(must),
    supabase.from('bi_caixa').select('id, data, tipo, categoria, descricao, valor, conta, origem').gte('data', p.inicio).lte('data', p.fim).then(must),
    supabase.from('contas_a_pagar').select(CAP_COLS).gte('data_pagamento', p.inicio).lte('data_pagamento', p.fim).then(must),
    supabase.from('contas_a_receber').select(CAR_COLS).gte('data_recebimento', p.inicio).lte('data_recebimento', p.fim).then(must),
    supabase.from('extrato_bancario').select('id, data, descricao, valor, categoria_pluggy, conta_bancaria_id, grupo, categoria').or('grupo.is.null,grupo.not.in.(transferencia_interna,conta_pessoal)').gte('data', p.inicio).lte('data', p.fim).order('data').then(must),
  ])
  const catById = new Map(cats.map((c) => [c.id, c]))
  const tipoPorNome = new Map(cats.map((c) => [c.nome.toLowerCase(), c.tipo]))
  const contaNome = new Map(contas.map((c) => [c.id, c.nome]))
  const grupo = (categoria: string | null, descricao: string | null, tipoCat?: string | null) =>
    grupoEspecial(`${categoria ?? ''} ${descricao ?? ''}`) ?? tipoCat ?? (categoria ? tipoPorNome.get(categoria.toLowerCase()) ?? null : null)

  const refs = new Set(lanc.map((l) => l.referencia_id).filter(Boolean))
  const mL: Movimento[] = lanc.filter((l) => l.data_pagamento && !/cancel/i.test(l.status ?? '')).map((l) => {
    const cat = l.categoria_id ? catById.get(l.categoria_id) : undefined
    const entrada = /receita|entrada|credito|crédito/i.test(l.tipo)
    return {
      id: `l-${l.id}`, data: l.data_pagamento!, valor: (entrada ? 1 : -1) * Math.abs(Number(l.valor)), categoria: cat?.nome ?? null,
      grupo: grupo(cat?.nome ?? null, l.descricao, cat?.tipo), conta: null, formaPagamento: null, descricao: l.descricao,
      origem: 'lancamentos', documento: l.referencia_id ?? null, responsavel: null,
    }
  })
  const mCap: Movimento[] = (cap as CapRow[]).filter((r) => r.data_pagamento && !refs.has(r.id)).map((r) => ({
    id: `p-${r.id}`, data: r.data_pagamento!, valor: -Math.abs(Number(r.valor)), categoria: r.categoria, grupo: grupo(r.categoria, r.descricao),
    conta: r.conta_bancaria_id ? contaNome.get(r.conta_bancaria_id) ?? null : null, formaPagamento: r.forma_pagamento, descricao: r.descricao,
    origem: 'contas_a_pagar', documento: r.nf_entrada_id ? 'NF de entrada' : null, responsavel: null,
  }))
  const mCar: Movimento[] = (car as CarRow[]).filter((r) => r.data_recebimento && !refs.has(r.id)).map((r) => ({
    id: `r-${r.id}`, data: r.data_recebimento!, valor: Math.abs(Number(r.valor)), categoria: r.categoria, grupo: grupo(r.categoria, r.descricao) ?? 'receita',
    conta: r.conta_bancaria_id ? contaNome.get(r.conta_bancaria_id) ?? null : null, formaPagamento: r.forma_recebimento, descricao: r.descricao,
    origem: 'contas_a_receber', documento: r.pedido_id ? 'Pedido' : null, responsavel: null,
  }))
  const mBi: Movimento[] = bi.map((r) => {
    const entrada = /entrada|receita|credito|crédito/i.test(r.tipo)
    return {
      id: `b-${r.id}`, data: r.data, valor: (entrada ? 1 : -1) * Math.abs(Number(r.valor)), categoria: r.categoria, grupo: grupo(r.categoria, r.descricao),
      conta: r.conta, formaPagamento: null, descricao: r.descricao, origem: 'bi_caixa', documento: r.origem === 'recibo_foto' ? 'Foto de recibo' : null, responsavel: null,
    }
  })
  const contaPessoal = new Set(contas.filter((c) => c.pessoal).map((c) => c.id))
  const mExt: Movimento[] = (ext as { id: string; data: string; descricao: string | null; valor: number; categoria_pluggy: string | null; conta_bancaria_id: string | null; grupo: string | null; categoria: string | null }[]).flatMap((r) => {
    const g = r.grupo ? GRUPO_EXTRATO[r.grupo] : undefined
    const pessoal = !!r.conta_bancaria_id && contaPessoal.has(r.conta_bancaria_id)
    // Conta pessoal: só entra o que foi despesa da Grillato paga pelo sócio.
    if (pessoal && !(r.grupo && GRUPOS_DESPESA_EMPRESA.includes(r.grupo))) return []
    const conta = r.conta_bancaria_id ? contaNome.get(r.conta_bancaria_id) ?? null : null
    const mov: Movimento = {
      id: `e-${r.id}`, data: r.data, valor: Number(r.valor),
      categoria: g?.nome ?? r.categoria ?? r.categoria_pluggy,
      grupo: g ? g.diag : grupoEspecial(`${r.categoria_pluggy ?? ''} ${r.descricao ?? ''}`) ?? (Number(r.valor) > 0 ? 'receita' : null),
      conta: pessoal ? `${conta ?? 'Conta pessoal'} (pago pelo sócio)` : conta, formaPagamento: null, descricao: r.descricao,
      origem: 'extrato_bancario', documento: 'Extrato do banco (Open Finance)', responsavel: null,
    }
    if (!pessoal) return [mov]
    // O sócio bancou a despesa: o dinheiro entrou na Grillato pela mão dele no mesmo dia.
    return [mov, {
      ...mov, id: `${mov.id}-aporte`, valor: Math.abs(mov.valor), grupo: 'aporte', categoria: 'Dinheiro do sócio (pagou despesa da Grillato)',
    }]
  })
  const itens = juntarFontes(mL, mCap, mCar, mBi, mExt)

  const lacunas: Lacuna[] = []
  // Dado parado: último movimento registrado em qualquer fonte, fora do filtro de período.
  const ultimas = await Promise.all([
    supabase.from('lancamentos').select('d:data_pagamento').not('data_pagamento', 'is', null).order('data_pagamento', { ascending: false }).limit(1),
    supabase.from('bi_caixa').select('d:data').order('data', { ascending: false }).limit(1),
    supabase.from('contas_a_pagar').select('d:data_pagamento').not('data_pagamento', 'is', null).order('data_pagamento', { ascending: false }).limit(1),
    supabase.from('contas_a_receber').select('d:data_recebimento').not('data_recebimento', 'is', null).order('data_recebimento', { ascending: false }).limit(1),
    supabase.from('extrato_bancario').select('d:data').order('data', { ascending: false }).limit(1),
  ])
  const ultima = ultimas.map((r) => (r.data?.[0] as { d: string | null } | undefined)?.d ?? null).filter((d): d is string => !!d).sort().at(-1) ?? null
  if (ultima && ultima < addDays(today(), -7)) {
    lacunas.push({
      dado: `Movimentos registrados até ${dateBR(ultima)}`,
      impacto: 'Nenhuma entrada ou saída foi registrada depois dessa data. O realizado recente e qualquer saldo calculado estão desatualizados.',
      comoResolver: 'Retomar o lançamento diário ou importar o extrato do banco a partir dessa data.',
    })
  } else if (!ultima) {
    lacunas.push({
      dado: 'Nenhum movimento de caixa registrado',
      impacto: 'Nenhuma fonte (lançamentos, caixa, contas pagas ou recebidas) tem pagamento ou recebimento com data.',
      comoResolver: 'Lançar as entradas e saídas ou importar o extrato do banco.',
    })
  }
  if (!mL.length && !mExt.length) lacunas.push({
    dado: 'Lançamentos de caixa',
    impacto: 'A tabela de lançamentos está vazia no período: entradas de vendas e pagamentos do dia a dia não aparecem.',
    comoResolver: 'Lançar cada entrada e saída (ou importar o extrato do banco) em lancamentos.',
  })
  if (!itens.some((m) => m.valor > 0)) lacunas.push({
    dado: 'Entradas de dinheiro',
    impacto: 'Nenhuma entrada registrada no período. Faturamento não é caixa: só conta o que caiu na conta.',
    comoResolver: 'Registrar repasses e recebimentos quando caírem, ou importar o extrato.',
  })
  if (itens.length && itens.every((m) => m.responsavel == null)) lacunas.push({
    dado: 'Responsável por cada lançamento',
    impacto: 'Nenhuma tabela financeira guarda quem fez o pagamento ou a retirada.',
    comoResolver: 'Incluir o campo de responsável no cadastro de lançamentos (mudança de banco: falar com o diretor geral).',
  })
  if (itens.some((m) => m.conta == null)) lacunas.push({
    dado: 'Conta de cada movimento',
    impacto: 'Sem a conta, não dá para conferir o saldo de cada banco nem achar transferências entre contas.',
    comoResolver: 'Cadastrar as contas bancárias e informar a conta em cada pagamento.',
  })
  return { itens, fontes: ['lancamentos', 'contas_a_pagar (pagas)', 'contas_a_receber (recebidas)', 'bi_caixa', 'extrato_bancario', 'categorias_financeiras'], lacunas }
}

// ───────────── contrato ─────────────

export const financeiro: FinanceiroApi = {
  async resumo(hoje: string): Promise<ResumoFinanceiro> {
    const [c, pr] = await Promise.all([contasESaldos(hoje), pagarReceber(hoje)])
    // Custos fixos previstos pelo plano entram em aPagar com origem 'plano_custos_fixos'.
    const limpa = ({ formaPagamento: _f, nota: _n, ...x }: CompromissoDetalhe): Compromisso => x
    return {
      saldos: c.saldos,
      saldoConsolidado: c.saldoConsolidado,
      aPagar: [...pr.aPagar, ...pr.previstos].map(limpa).sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
      aReceber: pr.aReceber.map(limpa),
      fontes: [...new Set([...c.fontes, ...pr.fontes])],
      lacunas: [...c.lacunas, ...pr.lacunas],
    }
  },
  async movimentos(p: Periodo) {
    const r = await lancamentos(p)
    return { itens: r.itens, fontes: r.fontes, lacunas: r.lacunas }
  },
  projetar,
  dataCaixaNegativo,
}
