// Motor de diagnóstico: funções puras. Recebem os dados dos contratos e devolvem números,
// sempre com fonte e com o motivo quando o número não pode ser calculado.
// Regras: dado ausente é null (nunca zero); faturamento não é caixa; compra não é CMV.
import type { Compromisso, Movimento, ProjecaoDia } from '../../domain/contratos'
import { addDays, money, percent, dateBR } from '../../lib/format'
import type { EntradaDiagnostico, FonteId, Recebivel } from './tipos'
import { NOME_FONTE } from './tipos'

export const HORIZONTES = [7, 15, 30] as const
export const DIAS_PERIODO = 30

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const r2 = (v: number) => Math.round(v * 100) / 100

// ───────────── utilidades de fonte ─────────────

export function fonteOk(e: EntradaDiagnostico, id: FonteId): boolean {
  const s = e.status.find((x) => x.id === id)
  if (!s || !s.ok) return false
  const dado = { resumo: e.resumo, movimentos: e.movimentos, canais: e.canais, repasses: e.repasses, recebiveis: e.recebiveis, dre: e.dre, produtos: e.produtos, saude: e.saude, premissas: e.premissas }[id]
  return dado != null
}

export function fontesDe(e: EntradaDiagnostico, ...ids: FonteId[]): string[] {
  const out = new Set<string>()
  for (const id of ids) for (const f of e.status.find((x) => x.id === id && x.ok)?.fontes ?? []) out.add(f)
  return [...out]
}

export function faltando(e: EntradaDiagnostico, ids: FonteId[]): FonteId[] {
  return ids.filter((id) => !fonteOk(e, id))
}

const nomes = (ids: FonteId[]) => ids.map((i) => NOME_FONTE[i]).join(', ')

// ───────────── período ─────────────

export function periodoAnalise(hoje: string) {
  return { inicio: addDays(hoje, -(DIAS_PERIODO - 1)), fim: hoje }
}

export function movimentosNoPeriodo(movs: Movimento[], inicio: string, fim: string) {
  return movs.filter((m) => m.data >= inicio && m.data <= fim)
}

// ───────────── classificação das saídas ─────────────

export type GrupoSaida = 'taxas' | 'compras' | 'fixas' | 'variaveis' | 'dividas' | 'retiradas' | 'sem_classificacao'

export const NOME_GRUPO: Record<GrupoSaida, string> = {
  taxas: 'Taxas e repasses dos canais',
  compras: 'Compras de insumos',
  fixas: 'Despesas fixas',
  variaveis: 'Despesas variáveis',
  dividas: 'Dívidas e parcelamentos',
  retiradas: 'Retiradas e transferências',
  sem_classificacao: 'Sem classificação',
}

const RE_COMPRA = /compra|insumo|fornecedor|mercadoria|mat[eé]ria.?prima|estoque/i
const RE_TAXA = /taxa|tarifa|comiss|ifood|anota|maquininha|antecipa/i
const RE_DIVIDA = /empr[eé]stimo|financiamento|parcela|d[ií]vida|juros/i
const RE_RETIRADA = /retirada|pr[oó].?labore|s[oó]cio|transfer/i

export function classificarSaida(m: Movimento): GrupoSaida {
  const g = (m.grupo ?? '').toLowerCase()
  const txt = `${m.categoria ?? ''} ${m.descricao ?? ''}`
  if (g === 'divida' || g === 'dividas') return 'dividas'
  if (g === 'retirada' || g === 'transferencia') return 'retiradas'
  if (g === 'taxa' || g === 'taxas') return 'taxas'
  if (g === 'custo_fixo') return RE_DIVIDA.test(txt) ? 'dividas' : 'fixas'
  if (g === 'custo_variavel' || g === 'operacional' || g === 'imposto') {
    if (RE_COMPRA.test(m.categoria ?? '')) return 'compras'
    if (RE_TAXA.test(m.categoria ?? '')) return 'taxas'
    return 'variaveis'
  }
  // Sem grupo: tenta pela categoria/descrição; se não der, fica sem classificação.
  if (RE_DIVIDA.test(txt)) return 'dividas'
  if (RE_RETIRADA.test(txt)) return 'retiradas'
  if (RE_COMPRA.test(txt)) return 'compras'
  return 'sem_classificacao'
}

// ───────────── projeção de caixa ─────────────

/** Compromissos a pagar em aberto ou atrasados até o fim do horizonte (atrasados contam hoje). */
export function compromissosAte(aPagar: Compromisso[], hoje: string, dias: number): Compromisso[] {
  const fim = addDays(hoje, dias)
  return aPagar.filter((c) => c.tipo === 'pagar' && (c.status === 'aberto' || c.status === 'atrasado') && c.vencimento <= fim)
}

export function recebiveisAte(rec: Recebivel[], hoje: string, dias: number): Recebivel[] {
  const fim = addDays(hoje, dias)
  return rec.filter((r) => r.data <= fim)
}

/** Projeção dia a dia. Dia 0 = hoje (inclui atrasados e o que vence hoje). */
export function projetarCaixa(saldo: number, aPagar: Compromisso[], recebiveis: Recebivel[], hoje: string, dias: number): ProjecaoDia[] {
  const out: ProjecaoDia[] = []
  let s = saldo
  for (let i = 0; i <= dias; i++) {
    const d = addDays(hoje, i)
    const naData = (x: string) => (i === 0 ? x <= d : x === d)
    const entradas = soma(recebiveis.filter((r) => naData(r.data)).map((r) => r.valor))
    const saidas = soma(compromissosAte(aPagar, hoje, dias).filter((c) => naData(c.vencimento)).map((c) => c.valor))
    s = r2(s + entradas - saidas)
    out.push({ data: d, entradas: r2(entradas), saidas: r2(saidas), saldo: s })
  }
  return out
}

export function primeiraDataNegativa(p: ProjecaoDia[]): string | null {
  return p.find((d) => d.saldo < 0)?.data ?? null
}

// ───────────── pergunta central ─────────────

export type Capacidade = {
  horizonte: number
  /** Quanto pode gastar hoje. Negativo = falta dinheiro para os compromissos. null = sem dado. */
  valor: number | null
  motivo: string | null
  saldo: number | null
  recebiveis: number | null
  compromissos: number | null
  formula: number | null // saldo + recebíveis − compromissos
  menorSaldo: number | null
  dataMenorSaldo: string | null
  dataNegativo: string | null
  usouAReceberDoFinanceiro: boolean
  projecao: ProjecaoDia[]
  fontes: string[]
  avisos: string[]
}

export function capacidadeDeGasto(e: EntradaDiagnostico, horizonte: number): Capacidade {
  const base: Capacidade = {
    horizonte, valor: null, motivo: null, saldo: null, recebiveis: null, compromissos: null, formula: null,
    menorSaldo: null, dataMenorSaldo: null, dataNegativo: null, usouAReceberDoFinanceiro: false, projecao: [], fontes: [], avisos: [],
  }
  if (!fonteOk(e, 'resumo') || !e.resumo) {
    return { ...base, motivo: 'Os saldos e as contas a pagar não foram carregados (área Financeiro).' }
  }
  const r = e.resumo
  const saldo = r.saldoConsolidado
  const comps = compromissosAte(r.aPagar, e.hoje, horizonte)
  const totalComp = r2(soma(comps.map((c) => c.valor)))
  base.saldo = saldo
  base.compromissos = totalComp

  // Recebíveis: usa os previstos pela Conciliação; se faltar, usa contas a receber do Financeiro.
  let rec: Recebivel[] = []
  const fontes: FonteId[] = ['resumo']
  if (fonteOk(e, 'recebiveis') && e.recebiveis) {
    rec = recebiveisAte(e.recebiveis, e.hoje, horizonte)
    fontes.push('recebiveis')
  } else {
    rec = r.aReceber
      .filter((c) => c.status === 'aberto' && c.vencimento <= addDays(e.hoje, horizonte))
      .map((c) => ({ data: c.vencimento, valor: c.valor, canal: 'outro' as const }))
    base.usouAReceberDoFinanceiro = true
    base.avisos.push('Recebíveis dos canais não carregados: foram usadas só as contas a receber do Financeiro.')
  }
  base.recebiveis = r2(soma(rec.map((x) => x.valor)))
  base.fontes = fontesDe(e, ...fontes)

  if (saldo == null) {
    return { ...base, motivo: 'O saldo atual das contas bancárias é desconhecido. Cadastre as contas com saldo (contas_bancarias) ou importe o extrato.' }
  }
  if (r.saldos.some((s) => s.saldo == null)) base.avisos.push('Há conta sem saldo conhecido; o saldo consolidado pode estar incompleto.')

  const proj = projetarCaixa(saldo, r.aPagar, rec, e.hoje, horizonte)
  const menor = proj.reduce((m, d) => (d.saldo < m.saldo ? d : m), proj[0])
  const formula = r2(saldo + base.recebiveis - totalComp)
  return {
    ...base,
    formula,
    menorSaldo: menor.saldo,
    dataMenorSaldo: menor.data,
    // Usa o menor saldo projetado: um recebível do dia 25 não paga uma conta do dia 5.
    valor: Math.min(formula, menor.saldo),
    dataNegativo: primeiraDataNegativa(proj),
    projecao: proj,
  }
}

// ───────────── período: entradas, saídas, faturamento ─────────────

export type ResumoPeriodo = {
  inicio: string
  fim: string
  entradas: number | null
  saidas: number | null
  saidasPorGrupo: Record<GrupoSaida, number> | null
  saidasPorCategoria: { categoria: string; grupo: GrupoSaida; valor: number }[] | null
  faturamentoBruto: number | null
  descontosCancel: number | null
  taxasCanais: number | null
  liquidoCanais: number | null
  recebidoCanais: number | null
  pendenteCanais: number | null
  canaisSemConciliacao: string[]
  cmvEstimado: number | null // faturamento × CMV% da DRE (estimativa)
  cmvPctUsado: number | null
  cmvPctOrigem: string | null
}

export function resumoPeriodo(e: EntradaDiagnostico): ResumoPeriodo {
  const { inicio, fim } = periodoAnalise(e.hoje)
  const out: ResumoPeriodo = {
    inicio, fim, entradas: null, saidas: null, saidasPorGrupo: null, saidasPorCategoria: null,
    faturamentoBruto: null, descontosCancel: null, taxasCanais: null, liquidoCanais: null, recebidoCanais: null,
    pendenteCanais: null, canaisSemConciliacao: [], cmvEstimado: null, cmvPctUsado: null, cmvPctOrigem: null,
  }
  if (fonteOk(e, 'movimentos') && e.movimentos) {
    const ms = movimentosNoPeriodo(e.movimentos, inicio, fim)
    out.entradas = r2(soma(ms.filter((m) => m.valor > 0).map((m) => m.valor)))
    const sai = ms.filter((m) => m.valor < 0)
    out.saidas = r2(soma(sai.map((m) => -m.valor)))
    const g: Record<GrupoSaida, number> = { taxas: 0, compras: 0, fixas: 0, variaveis: 0, dividas: 0, retiradas: 0, sem_classificacao: 0 }
    const cat = new Map<string, { categoria: string; grupo: GrupoSaida; valor: number }>()
    for (const m of sai) {
      const gr = classificarSaida(m)
      g[gr] = r2(g[gr] - m.valor)
      const nome = m.categoria ?? 'Sem categoria'
      const c = cat.get(nome) ?? { categoria: nome, grupo: gr, valor: 0 }
      c.valor = r2(c.valor - m.valor)
      cat.set(nome, c)
    }
    out.saidasPorGrupo = g
    out.saidasPorCategoria = [...cat.values()].sort((a, b) => b.valor - a.valor)
  }
  if (fonteOk(e, 'canais') && e.canais) {
    const cs = e.canais
    out.faturamentoBruto = r2(soma(cs.map((c) => c.bruto)))
    out.descontosCancel = r2(soma(cs.map((c) => c.descontos + c.cancelamentos)))
    out.taxasCanais = r2(soma(cs.map((c) => c.taxasPlataforma)))
    out.liquidoCanais = r2(soma(cs.map((c) => c.liquido)))
    out.canaisSemConciliacao = cs.filter((c) => c.recebido == null && c.bruto > 0).map((c) => c.canal)
    if (out.canaisSemConciliacao.length === 0) {
      out.recebidoCanais = r2(soma(cs.map((c) => c.recebido ?? 0)))
      out.pendenteCanais = r2(soma(cs.map((c) => c.pendente ?? 0)))
    }
  }
  const cmvPct = cmvPctReferencia(e)
  if (cmvPct && out.faturamentoBruto != null) {
    out.cmvPctUsado = cmvPct.pct
    out.cmvPctOrigem = cmvPct.origem
    out.cmvEstimado = r2(out.faturamentoBruto * cmvPct.pct)
  }
  return out
}

/** CMV% de referência: último mês da DRE com CMV e receita; senão a premissa do plano. */
export function cmvPctReferencia(e: EntradaDiagnostico): { pct: number; origem: string; mes?: string } | null {
  if (fonteOk(e, 'dre') && e.dre) {
    const m = [...e.dre].filter((d) => d.cmv != null && d.receitaBruta).sort((a, b) => b.mes.localeCompare(a.mes))[0]
    if (m) return { pct: m.cmv! / m.receitaBruta!, origem: `DRE de ${mesBR(m.mes)}`, mes: m.mes }
  }
  if (fonteOk(e, 'premissas') && e.premissas?.cmv_pct != null) return { pct: e.premissas.cmv_pct, origem: 'premissa do plano (cmv_pct)' }
  return null
}

export function mesBR(mes: string) {
  const [y, m] = mes.split('-')
  const n = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m) - 1]
  return `${n}/${y}`
}

// ───────────── cascata (waterfall) ─────────────

export type PassoCascata = {
  rotulo: string
  valor: number // total/subtotal: valor absoluto; delta: com sinal
  tipo: 'total' | 'subtotal' | 'delta'
  fonte: string[]
  nota?: string
  causa?: boolean // delta que tira dinheiro (conta para a falta de caixa)
}

export type Cascata = { passos: PassoCascata[]; lacunas: string[] }

export function cascata(e: EntradaDiagnostico, rp: ResumoPeriodo = resumoPeriodo(e)): Cascata {
  const passos: PassoCascata[] = []
  const lacunas: string[] = []
  const fCanais = fontesDe(e, 'canais')
  const fMov = fontesDe(e, 'movimentos')

  if (rp.faturamentoBruto != null) {
    passos.push({ rotulo: 'Faturamento bruto', valor: rp.faturamentoBruto, tipo: 'total', fonte: fCanais, nota: 'Vendido. Ainda não é dinheiro na conta.' })
    passos.push({ rotulo: 'Descontos e cancelamentos', valor: -rp.descontosCancel!, tipo: 'delta', fonte: fCanais, causa: true })
    passos.push({ rotulo: 'Taxas das plataformas', valor: -rp.taxasCanais!, tipo: 'delta', fonte: fCanais, causa: true })
    if (rp.recebidoCanais != null) {
      passos.push({ rotulo: 'Vendido e ainda não recebido', valor: -r2(rp.liquidoCanais! - rp.recebidoCanais), tipo: 'delta', fonte: fCanais, causa: true, nota: 'Repasses pendentes ou atrasados.' })
    } else {
      lacunas.push(`Sem conciliação de recebimento para: ${rp.canaisSemConciliacao.join(', ')}. Não dá para separar o que foi vendido do que caiu na conta.`)
    }
  } else {
    lacunas.push('Vendas por canal não carregadas: a cascata começa nas entradas registradas, sem mostrar taxas e repasses pendentes.')
  }

  if (rp.entradas != null && rp.saidasPorGrupo) {
    const ultimo = passos.length ? acumulado(passos) : null
    if (ultimo != null && Math.abs(rp.entradas - ultimo) >= 0.01) {
      passos.push({ rotulo: 'Outras entradas / diferença de registro', valor: r2(rp.entradas - ultimo), tipo: 'delta', fonte: [...fCanais, ...fMov], causa: rp.entradas < ultimo, nota: 'Diferença entre o que os canais dizem ter pago e as entradas lançadas.' })
    }
    passos.push({ rotulo: 'Entrou nas contas', valor: rp.entradas, tipo: 'subtotal', fonte: fMov })
    const ordem: GrupoSaida[] = ['taxas', 'compras', 'fixas', 'variaveis', 'dividas', 'retiradas', 'sem_classificacao']
    for (const g of ordem) {
      const v = rp.saidasPorGrupo[g]
      if (v > 0) passos.push({ rotulo: NOME_GRUPO[g], valor: -v, tipo: 'delta', fonte: fMov, causa: true })
    }
    const variacao = r2(rp.entradas - rp.saidas!)
    passos.push({ rotulo: 'Variação do caixa no período', valor: variacao, tipo: 'subtotal', fonte: fMov })
    const saldoReal = fonteOk(e, 'resumo') ? e.resumo!.saldoConsolidado : null
    if (e.saldoInicialPeriodo != null) {
      const calc = e.saldoInicialCalculado
      const fIni = calc ? calc.fontes : fontesDe(e, 'resumo')
      passos.push({
        rotulo: 'Saldo no início do período', valor: e.saldoInicialPeriodo, tipo: 'delta', fonte: fIni,
        nota: calc ? `Calculado a partir do saldo de hoje e do extrato${calc.completo ? '' : ' (incompleto: veja as lacunas)'}. Não é um saldo registrado.` : 'Informado no início do período.',
      })
      if (calc) lacunas.push(...calc.avisos.map((a) => `Saldo inicial calculado: ${a}`))
      const deveria = r2(e.saldoInicialPeriodo + variacao)
      passos.push({ rotulo: 'Deveria existir nas contas', valor: deveria, tipo: 'subtotal', fonte: [...new Set([...fMov, ...fIni])] })
      if (saldoReal != null) {
        const dif = r2(saldoReal - deveria)
        if (Math.abs(dif) >= 0.01) passos.push({ rotulo: 'Diferença não explicada', valor: dif, tipo: 'delta', fonte: fontesDe(e, 'resumo'), causa: dif < 0, nota: 'Saídas ou entradas que não foram lançadas.' })
        passos.push({ rotulo: 'Existe nas contas hoje', valor: saldoReal, tipo: 'total', fonte: fontesDe(e, 'resumo') })
      } else lacunas.push('Saldo atual desconhecido: não dá para comparar o que deveria existir com o que existe.')
    } else {
      lacunas.push('Sem saldo registrado no início do período: não dá para calcular quanto deveria existir nas contas.')
      if (saldoReal != null) passos.push({ rotulo: 'Existe nas contas hoje', valor: saldoReal, tipo: 'total', fonte: fontesDe(e, 'resumo') })
    }
  } else {
    lacunas.push('Entradas e saídas não carregadas: não dá para mostrar para onde foi o dinheiro.')
  }
  return { passos, lacunas }
}

/** Valor acumulado da cascata até o último passo. */
export function acumulado(passos: PassoCascata[]): number {
  let v = 0
  for (const p of passos) v = p.tipo === 'delta' ? r2(v + p.valor) : p.valor
  return v
}

/** Barras posicionadas da cascata (início e fim de cada barra). */
export function barrasCascata(passos: PassoCascata[]) {
  let v = 0
  return passos.map((p) => {
    const ini = p.tipo === 'delta' ? v : 0
    const fim = p.tipo === 'delta' ? r2(v + p.valor) : p.valor
    v = fim
    return { ...p, ini, fim }
  })
}

/** Quanto cada causa tirou de dinheiro, do maior para o menor. */
export function contribuicoes(c: Cascata) {
  const neg = c.passos.filter((p) => p.tipo === 'delta' && p.causa && p.valor < 0)
  const total = soma(neg.map((p) => -p.valor))
  return {
    total: r2(total),
    itens: neg.map((p) => ({ rotulo: p.rotulo, valor: r2(-p.valor), fracao: total > 0 ? -p.valor / total : 0, fonte: p.fonte })).sort((a, b) => b.valor - a.valor),
  }
}

// ───────────── histórico do caixa ─────────────

/** Saldo diário dos últimos dias, reconstruído para trás a partir do saldo atual e dos movimentos. */
export function historicoCaixa(e: EntradaDiagnostico, dias = DIAS_PERIODO): { data: string; saldo: number }[] | null {
  if (!fonteOk(e, 'movimentos') || !e.movimentos || !fonteOk(e, 'resumo') || e.resumo?.saldoConsolidado == null) return null
  const out: { data: string; saldo: number }[] = []
  let s = e.resumo.saldoConsolidado
  for (let i = 0; i < dias; i++) {
    const d = addDays(e.hoje, -i)
    out.push({ data: d, saldo: r2(s) })
    s -= soma(e.movimentos.filter((m) => m.data === d).map((m) => m.valor))
  }
  return out.reverse()
}

// ───────────── confiança ─────────────

export type Grau = 'alto' | 'medio' | 'baixo'
export const REGRA_CONFIANCA =
  'Alto: todas as fontes necessárias foram carregadas e o cálculo não usa estimativa. Médio: as fontes estão completas, mas parte do cálculo usa estimativa ou premissa, ou o dado tem pendências de qualidade. Baixo: falta pelo menos uma fonte necessária, ou a conclusão depende de vendas e a importação de pedidos está parada há mais de 2 dias.'

const DEPENDEM_DE_VENDAS: FonteId[] = ['canais', 'repasses', 'recebiveis', 'dre', 'produtos']

export function grauConfianca(e: EntradaDiagnostico, necessarias: FonteId[], opts: { estimativa?: boolean; qualidade?: string | null } = {}): { grau: Grau; motivo: string } {
  const f = faltando(e, necessarias)
  if (f.length) return { grau: 'baixo', motivo: `Falta: ${nomes(f)}.` }
  if (vendasParadas(e) && necessarias.some((n) => DEPENDEM_DE_VENDAS.includes(n))) return { grau: 'baixo', motivo: `A importação de pedidos está parada desde ${dateBR(e.ultimoPedido?.data)}: os dados de vendas estão desatualizados.` }
  if (opts.estimativa) return { grau: 'medio', motivo: 'Fontes completas, mas parte do cálculo é estimativa.' }
  if (opts.qualidade) return { grau: 'medio', motivo: `Fontes completas, com pendência: ${opts.qualidade}` }
  return { grau: 'alto', motivo: `Fontes completas: ${nomes(necessarias)}.` }
}

function qualidadeSaldo(e: EntradaDiagnostico): string | null {
  const s = e.resumo?.saldos ?? []
  if (s.some((x) => x.saldo == null)) return 'há conta sem saldo conhecido.'
  if (s.some((x) => x.origem === 'desconhecida')) return 'há saldo de origem desconhecida.'
  return null
}
function qualidadeCmv(e: EntradaDiagnostico): string | null {
  const c = e.saude?.confiancaDrePct
  if (c == null) return fonteOk(e, 'saude') ? null : 'qualidade do CMV não verificada.'
  return c < 80 ? `confiança da DRE em ${c}% (fichas/custos incompletos).` : null
}

// ───────────── alertas ─────────────

export type Severidade = 'critica' | 'alta' | 'media' | 'baixa'
export type Alerta = {
  id: string
  titulo: string
  status: 'alerta' | 'ok' | 'nao_verificavel'
  severidade: Severidade | null
  valor: number | null
  estimativa: boolean
  resumo: string
  evidencias: string[]
  fontes: string[]
  falta: string | null
}

const naoVerificavel = (id: string, titulo: string, falta: string): Alerta => ({ id, titulo, status: 'nao_verificavel', severidade: null, valor: null, estimativa: false, resumo: 'Não verificável ainda.', evidencias: [], fontes: [], falta })

export function alertas(e: EntradaDiagnostico, horizonte = 30): Alerta[] {
  const rp = resumoPeriodo(e)
  return [
    alertaVendasParadas(e),
    alertaRiscoObrigacoes(e, horizonte),
    alertaDespesasAcimaPadrao(e),
    alertaCmv(e),
    alertaMargem(e),
    alertaConciliacao(e),
    alertaRepassesAtrasados(e),
    alertaProdutos(e),
    alertaCompras(e, rp),
  ]
}

export const DIAS_MAX_SEM_PEDIDO = 2

/** Dias desde o último pedido importado; null se não deu para consultar. */
export function diasSemPedido(e: EntradaDiagnostico): number | null {
  if (!e.ultimoPedido) return null
  if (e.ultimoPedido.data == null) return Infinity // tabela sem nenhum pedido
  return diasEntre(e.ultimoPedido.data, e.hoje)
}
export function vendasParadas(e: EntradaDiagnostico): boolean {
  const d = diasSemPedido(e)
  return d != null && d > DIAS_MAX_SEM_PEDIDO
}

function alertaVendasParadas(e: EntradaDiagnostico): Alerta {
  const t = 'Importação de pedidos'
  const d = diasSemPedido(e)
  if (d == null) return naoVerificavel('vendas', t, 'Consulta ao último pedido em pedidos.')
  const fontes = e.ultimoPedido!.fontes
  const data = e.ultimoPedido!.data
  if (d <= DIAS_MAX_SEM_PEDIDO) return { id: 'vendas', titulo: t, status: 'ok', severidade: null, valor: null, estimativa: false, resumo: `Último pedido importado em ${dateBR(data)}.`, evidencias: [], fontes, falta: null }
  return {
    id: 'vendas', titulo: data ? `Importação de pedidos parada desde ${dateBR(data).slice(0, 5)}` : 'Nenhum pedido importado', status: 'alerta', severidade: 'critica', valor: null, estimativa: false,
    resumo: data ? `O último pedido no sistema é de ${dateBR(data)} (${d} dias atrás). Sem vendas atualizadas, faturamento, CMV, margens e repasses ficam sem confiança.` : 'A tabela de pedidos está vazia.',
    evidencias: [`Último pedido em pedidos: ${dateBR(data)}`, `Limite aceito: ${DIAS_MAX_SEM_PEDIDO} dias sem pedido`],
    fontes, falta: 'Corrigir a importação dos pedidos (Anota AI / iFood) e reimportar o período sem dados.',
  }
}

function alertaRiscoObrigacoes(e: EntradaDiagnostico, horizonte: number): Alerta {
  const t = 'Risco de não pagar obrigações'
  const cap = capacidadeDeGasto(e, horizonte)
  if (cap.valor == null) return naoVerificavel('risco', t, cap.motivo ?? 'Saldo e contas a pagar.')
  const ev = [
    `Saldo atual: ${money(cap.saldo)}`,
    `Recebíveis previstos em ${horizonte} dias: ${money(cap.recebiveis)}`,
    `Compromissos em ${horizonte} dias: ${money(cap.compromissos)}`,
    `Menor saldo projetado: ${money(cap.menorSaldo)} em ${dateBR(cap.dataMenorSaldo)}`,
  ]
  if (!cap.dataNegativo) return { id: 'risco', titulo: t, status: 'ok', severidade: null, valor: cap.valor, estimativa: false, resumo: `O dinheiro garantido cobre os compromissos dos próximos ${horizonte} dias.`, evidencias: ev, fontes: cap.fontes, falta: null }
  const dias = diasEntre(e.hoje, cap.dataNegativo)
  return {
    id: 'risco', titulo: t, status: 'alerta', severidade: dias <= 7 ? 'alta' : dias <= 15 ? 'media' : 'baixa',
    valor: -cap.menorSaldo!, estimativa: false,
    resumo: `O caixa fica negativo em ${dateBR(cap.dataNegativo)} e chega a faltar ${money(-cap.menorSaldo!)}.`,
    evidencias: ev, fontes: cap.fontes, falta: null,
  }
}

export function diasEntre(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/** Compara cada categoria de saída dos últimos 30 dias com a média das 3 janelas de 30 dias anteriores. */
export function despesasAcimaDaMedia(movs: Movimento[], hoje: string, fator = 1.2, minimo = 100) {
  const datas = movs.map((m) => m.data).sort()
  const maisAntigo = datas[0]
  const janelas: number[] = []
  for (let k = 1; k <= 3; k++) if (maisAntigo && maisAntigo <= addDays(hoje, -(DIAS_PERIODO * (k + 1) - 1))) janelas.push(k)
  if (janelas.length < 2) return null
  const janela = (k: number) => movimentosNoPeriodo(movs, addDays(hoje, -(DIAS_PERIODO * (k + 1) - 1)), addDays(hoje, -DIAS_PERIODO * k))
  const porCat = (ms: Movimento[]) => {
    const m = new Map<string, number>()
    for (const x of ms) if (x.valor < 0) m.set(x.categoria ?? 'Sem categoria', (m.get(x.categoria ?? 'Sem categoria') ?? 0) - x.valor)
    return m
  }
  const atual = porCat(janela(0))
  const hist = janelas.map((k) => porCat(janela(k)))
  const out: { categoria: string; atual: number; media: number; excesso: number }[] = []
  for (const [cat, v] of atual) {
    const media = soma(hist.map((h) => h.get(cat) ?? 0)) / hist.length
    if (media > 0 && v > media * fator && v - media >= minimo) out.push({ categoria: cat, atual: r2(v), media: r2(media), excesso: r2(v - media) })
  }
  return { janelas: janelas.length, itens: out.sort((a, b) => b.excesso - a.excesso) }
}

function alertaDespesasAcimaPadrao(e: EntradaDiagnostico): Alerta {
  const t = 'Despesas acima do padrão'
  if (!fonteOk(e, 'movimentos') || !e.movimentos) return naoVerificavel('despesas', t, 'Entradas e saídas (Financeiro).')
  const r = despesasAcimaDaMedia(e.movimentos, e.hoje)
  if (!r) return naoVerificavel('despesas', t, 'Histórico de pelo menos 90 dias de saídas para calcular a média móvel.')
  const fontes = fontesDe(e, 'movimentos')
  if (!r.itens.length) return { id: 'despesas', titulo: t, status: 'ok', severidade: null, valor: 0, estimativa: false, resumo: `Nenhuma categoria passou 20% da média dos ${r.janelas} meses anteriores.`, evidencias: [], fontes, falta: null }
  const total = r2(soma(r.itens.map((i) => i.excesso)))
  return {
    id: 'despesas', titulo: t, status: 'alerta', severidade: r.itens.some((i) => i.atual > i.media * 1.5) ? 'media' : 'baixa', valor: total, estimativa: false,
    resumo: `${r.itens.length} categoria(s) gastaram ${money(total)} acima da média dos ${r.janelas} meses anteriores.`,
    evidencias: r.itens.map((i) => `${i.categoria}: ${money(i.atual)} nos últimos 30 dias contra média de ${money(i.media)}`), fontes, falta: null,
  }
}

function dreOrdenada(e: EntradaDiagnostico) {
  return fonteOk(e, 'dre') && e.dre ? [...e.dre].filter((d) => d.receitaBruta).sort((a, b) => a.mes.localeCompare(b.mes)) : null
}

function alertaCmv(e: EntradaDiagnostico): Alerta {
  const t = 'Aumento de CMV'
  const d = dreOrdenada(e)?.filter((x) => x.cmv != null)
  if (!d) return naoVerificavel('cmv', t, 'DRE mensal com CMV.')
  if (d.length < 2) return naoVerificavel('cmv', t, 'Pelo menos dois meses de DRE com CMV.')
  const [a, b] = d.slice(-2)
  const pa = a.cmv! / a.receitaBruta!, pb = b.cmv! / b.receitaBruta!
  const meta = e.premissas?.meta_cmv ?? null
  const ev = d.slice(-4).map((x) => `${mesBR(x.mes)}: CMV ${percent(x.cmv! / x.receitaBruta!)} da receita`)
  if (meta != null) ev.push(`Meta de CMV do plano: ${percent(meta)}`)
  const q = qualidadeCmv(e)
  if (q) ev.push(`Atenção: ${q}`)
  const fontes = fontesDe(e, 'dre', 'premissas', 'saude')
  const subiu = pb - pa > 0.02
  const acimaMeta = meta != null && pb > meta
  if (!subiu && !acimaMeta) return { id: 'cmv', titulo: t, status: 'ok', severidade: null, valor: 0, estimativa: false, resumo: `CMV de ${percent(pb)} em ${mesBR(b.mes)}, estável.`, evidencias: ev, fontes, falta: null }
  const ref = acimaMeta ? meta! : pa
  const valor = r2((pb - ref) * b.receitaBruta!)
  return {
    id: 'cmv', titulo: t, status: 'alerta', severidade: pb - ref > 0.05 ? 'alta' : 'media', valor, estimativa: true,
    resumo: subiu ? `CMV subiu de ${percent(pa)} para ${percent(pb)} entre ${mesBR(a.mes)} e ${mesBR(b.mes)}.` : `CMV de ${percent(pb)} está acima da meta de ${percent(meta)}.`,
    evidencias: [...ev, `Custo a mais estimado em ${mesBR(b.mes)}: ${money(valor)} (estimativa: diferença de CMV% × receita)`], fontes, falta: null,
  }
}

function alertaMargem(e: EntradaDiagnostico): Alerta {
  const t = 'Queda de margem'
  const d = dreOrdenada(e)?.filter((x) => x.resultado != null)
  const ev: string[] = []
  const fontes: string[] = []
  let alerta = false
  let valor: number | null = null
  let verificou = false
  if (d && d.length >= 2) {
    verificou = true
    fontes.push(...fontesDe(e, 'dre'))
    const [a, b] = d.slice(-2)
    const ma = a.resultado! / a.receitaBruta!, mb = b.resultado! / b.receitaBruta!
    ev.push(`Margem operacional: ${percent(ma)} em ${mesBR(a.mes)} e ${percent(mb)} em ${mesBR(b.mes)}`)
    if (ma - mb > 0.03) { alerta = true; valor = r2((ma - mb) * b.receitaBruta!) }
  }
  if (fonteOk(e, 'canais') && e.canais && fonteOk(e, 'premissas') && e.premissas) {
    const metaIfood = e.premissas.meta_mc_ifood, metaDireto = e.premissas.meta_mc_direto
    for (const c of e.canais) {
      if (c.margemContribuicao == null || c.bruto <= 0) continue
      const meta = c.canal === 'ifood' ? metaIfood : metaDireto
      if (meta == null) continue
      verificou = true
      fontes.push(...fontesDe(e, 'canais', 'premissas'))
      if (c.margemContribuicao < meta) { alerta = true; ev.push(`Margem de contribuição ${nomeCanal(c.canal)}: ${percent(c.margemContribuicao)} (meta ${percent(meta)})`) }
    }
  }
  if (!verificou) return naoVerificavel('margem', t, 'Dois meses de DRE com resultado, ou margem por canal com metas do plano.')
  return { id: 'margem', titulo: t, status: alerta ? 'alerta' : 'ok', severidade: alerta ? 'media' : null, valor, estimativa: valor != null, resumo: alerta ? 'A margem caiu ou está abaixo da meta.' : 'Margens estáveis e dentro das metas.', evidencias: ev, fontes: [...new Set(fontes)], falta: null }
}

function alertaConciliacao(e: EntradaDiagnostico): Alerta {
  const t = 'Diferenças de conciliação'
  if (!fonteOk(e, 'repasses') || !e.repasses) return naoVerificavel('conciliacao', t, 'Repasses dos canais com valor recebido (extrato ou relatório da plataforma).')
  const div = e.repasses.filter((r) => r.status === 'divergente' && r.diferenca != null)
  const sem = e.repasses.filter((r) => r.status === 'sem_dados')
  const fontes = fontesDe(e, 'repasses')
  const ev = div.map((r) => `${nomeCanal(r.canal)} ${r.referencia}: previsto ${money(r.previsto)}, recebido ${money(r.recebido)} (diferença ${money(r.diferenca)})`)
  if (sem.length) ev.push(`${sem.length} repasse(s) sem dado de recebimento para comparar.`)
  if (!div.length) return { id: 'conciliacao', titulo: t, status: 'ok', severidade: null, valor: 0, estimativa: false, resumo: 'Nenhum repasse divergente.', evidencias: ev, fontes, falta: sem.length ? 'Recebimento de alguns repasses.' : null }
  const total = r2(soma(div.map((r) => Math.abs(r.diferenca!))))
  return { id: 'conciliacao', titulo: t, status: 'alerta', severidade: total > 500 ? 'media' : 'baixa', valor: total, estimativa: false, resumo: `${div.length} repasse(s) com diferença somando ${money(total)}.`, evidencias: ev, fontes, falta: null }
}

function alertaRepassesAtrasados(e: EntradaDiagnostico): Alerta {
  const t = 'Repasses atrasados'
  if (!fonteOk(e, 'repasses') || !e.repasses) return naoVerificavel('repasses', t, 'Repasses dos canais com data prevista e data recebida.')
  const at = e.repasses.filter((r) => r.status === 'atrasado')
  const fontes = fontesDe(e, 'repasses')
  if (!at.length) return { id: 'repasses', titulo: t, status: 'ok', severidade: null, valor: 0, estimativa: false, resumo: 'Nenhum repasse atrasado.', evidencias: [], fontes, falta: null }
  const total = r2(soma(at.map((r) => r.previsto - (r.recebido ?? 0))))
  return {
    id: 'repasses', titulo: t, status: 'alerta', severidade: 'alta', valor: total, estimativa: false,
    resumo: `${money(total)} em repasses deveriam ter caído na conta e não caíram.`,
    evidencias: at.map((r) => `${nomeCanal(r.canal)} ${r.referencia}: ${money(r.previsto - (r.recebido ?? 0))} previsto para ${dateBR(r.dataPrevista)}`), fontes, falta: null,
  }
}

export function produtosMargemBaixa(e: EntradaDiagnostico) {
  if (!fonteOk(e, 'produtos') || !e.produtos) return null
  const meta = e.premissas?.meta_mc_ifood ?? null
  return e.produtos.filter((p) => (p.semaforo ?? '').toLowerCase() === 'vermelho' || (meta != null && p.mcIfoodPct != null && p.mcIfoodPct < meta))
}

function alertaProdutos(e: EntradaDiagnostico): Alerta {
  const t = 'Produtos vendidos com margem insuficiente'
  const baixos = produtosMargemBaixa(e)
  if (!baixos) return naoVerificavel('produtos', t, 'Margem por produto (fichas técnicas com custo).')
  const fontes = fontesDe(e, 'produtos', 'premissas', 'saude')
  const ev = baixos.slice(0, 8).map((p) => `${p.nome}: CMV ${percent(p.cmvPct)}, margem no iFood ${percent(p.mcIfoodPct)}`)
  const q = qualidadeCmv(e)
  if (q) ev.push(`Atenção: ${q}`)
  if (!baixos.length) return { id: 'produtos', titulo: t, status: 'ok', severidade: null, valor: null, estimativa: false, resumo: `Nenhum dos ${e.produtos!.length} produtos com margem abaixo da meta.`, evidencias: ev, fontes, falta: null }
  return {
    id: 'produtos', titulo: t, status: 'alerta', severidade: baixos.length / e.produtos!.length > 0.3 ? 'media' : 'baixa', valor: null, estimativa: false,
    resumo: `${baixos.length} de ${e.produtos!.length} produtos com margem abaixo da meta (valor em R$ depende do volume vendido por produto).`,
    evidencias: ev, fontes, falta: 'Quantidade vendida por produto no período, para calcular o valor perdido.',
  }
}

function alertaCompras(e: EntradaDiagnostico, rp: ResumoPeriodo): Alerta {
  const t = 'Compras acima da necessidade'
  if (rp.saidasPorGrupo == null) return naoVerificavel('compras', t, 'Entradas e saídas com compras classificadas (Financeiro).')
  if (rp.cmvEstimado == null) return naoVerificavel('compras', t, 'Faturamento do período e CMV% (DRE ou premissa).')
  const compras = rp.saidasPorGrupo.compras
  const fontes = [...fontesDe(e, 'movimentos', 'canais'), ...(rp.cmvPctOrigem?.startsWith('DRE') ? fontesDe(e, 'dre') : fontesDe(e, 'premissas'))]
  const ev = [
    `Compras pagas nos últimos 30 dias: ${money(compras)}`,
    `CMV estimado do período: ${money(rp.cmvEstimado)} (faturamento ${money(rp.faturamentoBruto)} × ${percent(rp.cmvPctUsado)}, ${rp.cmvPctOrigem})`,
    'Compra entra no estoque; CMV é o que foi consumido. Compra maior que o CMV indica estoque crescendo ou desperdício.',
  ]
  if (compras <= rp.cmvEstimado * 1.1) return { id: 'compras', titulo: t, status: 'ok', severidade: null, valor: 0, estimativa: true, resumo: 'Compras compatíveis com o consumo estimado.', evidencias: ev, fontes, falta: null }
  const exc = r2(compras - rp.cmvEstimado)
  return { id: 'compras', titulo: t, status: 'alerta', severidade: exc > rp.cmvEstimado * 0.25 ? 'media' : 'baixa', valor: exc, estimativa: true, resumo: `Compras ${money(exc)} acima do consumo estimado (estimativa).`, evidencias: ev, fontes, falta: 'Inventário de estoque para confirmar se o excesso virou estoque ou perda.' }
}

export const nomeCanal = (c: string) => ({ ifood: 'iFood', anotaai: 'Anota AI', whatsapp: 'WhatsApp', keeta: 'Keeta', stone: 'Stone', balcao: 'Balcão', outro: 'Outro' } as Record<string, string>)[c] ?? c

// ───────────── causa raiz ─────────────

export type Problema = {
  id: string
  problema: string
  valor: number | null
  valorEstimado: boolean
  periodo: string
  evidencias: string[]
  causaProvavel: string
  confianca: Grau
  motivoConfianca: string
  acao: string
  impacto: { valor: number | null; descricao: string } | null // sempre estimativa
  fontes: string[]
}

export function causaRaiz(e: EntradaDiagnostico, horizonte = 30): Problema[] {
  const rp = resumoPeriodo(e)
  const al = Object.fromEntries(alertas(e, horizonte).map((a) => [a.id, a])) as Record<string, Alerta>
  const per = `${dateBR(rp.inicio)} a ${dateBR(rp.fim)}`
  const out: Problema[] = []
  const conf = (n: FonteId[], o?: Parameters<typeof grauConfianca>[2]) => {
    const g = grauConfianca(e, n, o)
    return { confianca: g.grau, motivoConfianca: g.motivo }
  }

  const ven = al.vendas
  if (ven.status === 'alerta') out.push({
    id: 'vendas', problema: ven.titulo, valor: null, valorEstimado: false,
    periodo: e.ultimoPedido?.data ? `${dateBR(e.ultimoPedido.data)} até hoje` : 'todo o histórico', evidencias: [ven.resumo, ...ven.evidencias],
    causaProvavel: 'Falha na integração que importa os pedidos dos canais de venda para o banco.',
    confianca: 'alto', motivoConfianca: 'Fato medido direto na tabela de pedidos.',
    acao: 'Corrigir a importação, reimportar os pedidos do período sem dados e conferir se o total bate com os relatórios dos canais.',
    impacto: null, fontes: ven.fontes,
  })

  const risco = al.risco
  if (risco.status === 'alerta') {
    const cap = capacidadeDeGasto(e, horizonte)
    out.push({
      id: 'risco', problema: `Os compromissos dos próximos ${horizonte} dias são maiores que o dinheiro garantido`, valor: risco.valor, valorEstimado: false,
      periodo: `${dateBR(e.hoje)} a ${dateBR(addDays(e.hoje, horizonte))}`, evidencias: risco.evidencias,
      causaProvavel: 'O caixa de hoje mais os repasses já previstos não cobrem as contas que vencem. O negócio depende das vendas dos próximos dias para pagar contas já assumidas.',
      ...conf(['resumo', 'recebiveis'], { qualidade: qualidadeSaldo(e) }),
      acao: `Priorizar pagamentos por data e por risco (folha, impostos e fornecedores essenciais), renegociar vencimentos antes de ${dateBR(cap.dataNegativo)} e cobrar os repasses atrasados.`,
      impacto: null, fontes: risco.fontes,
    })
  }

  if (rp.faturamentoBruto != null && rp.faturamentoBruto > 0) {
    const perda = r2(rp.taxasCanais! + rp.descontosCancel!)
    const frac = perda / rp.faturamentoBruto
    if (frac > 0.12) {
      const ifood = e.canais!.find((c) => c.canal === 'ifood')
      const txI = ifood && ifood.bruto > 0 ? ifood.taxasPlataforma / ifood.bruto : null
      const diretos = e.canais!.filter((c) => c.canal !== 'ifood' && c.bruto > 0)
      const txD = diretos.length ? soma(diretos.map((c) => c.taxasPlataforma)) / soma(diretos.map((c) => c.bruto)) : null
      const imp = ifood && txI != null && txD != null ? r2(ifood.bruto * 0.1 * (txI - txD)) : null
      out.push({
        id: 'taxas', problema: 'Taxas, descontos e cancelamentos dos canais consomem parte grande do faturamento', valor: perda, valorEstimado: false, periodo: per,
        evidencias: [
          `${money(perda)} de ${money(rp.faturamentoBruto)} faturados (${percent(frac)}) não viraram receita`,
          ...e.canais!.filter((c) => c.bruto > 0).map((c) => `${nomeCanal(c.canal)}: taxas ${money(c.taxasPlataforma)} (${percent(c.taxasPlataforma / c.bruto)}), descontos e cancelamentos ${money(c.descontos + c.cancelamentos)}`),
        ],
        causaProvavel: 'Dependência de marketplace com comissão alta, promoções bancadas pela loja e cancelamentos.',
        ...conf(['canais']),
        acao: 'Levar clientes recorrentes para o canal próprio (cupom no pacote, cardápio com preço diferente por canal) e revisar promoções e cancelamentos.',
        impacto: imp != null ? { valor: imp, descricao: `Estimativa: mover 10% das vendas do iFood para o canal próprio economizaria cerca de ${money(imp)} por mês (diferença de taxa ${percent(txI)} × ${percent(txD)}).` } : null,
        fontes: fontesDe(e, 'canais'),
      })
    }
  }

  const pend = rp.recebidoCanais != null ? r2(rp.liquidoCanais! - rp.recebidoCanais) : null
  if ((pend != null && pend > 0) || al.repasses.status === 'alerta') {
    out.push({
      id: 'repasses', problema: 'Dinheiro de vendas já feitas ainda não chegou à conta', valor: pend ?? al.repasses.valor, valorEstimado: false, periodo: per,
      evidencias: [
        ...(pend != null ? [`Vendido líquido ${money(rp.liquidoCanais)}, recebido ${money(rp.recebidoCanais)}: ${money(pend)} pendentes`] : []),
        ...(al.repasses.status === 'alerta' ? al.repasses.evidencias : []),
      ],
      causaProvavel: 'Prazo de repasse do marketplace e repasses atrasados ou retidos. Faturamento não é dinheiro disponível.',
      ...conf(['canais', 'repasses']),
      acao: 'Abrir chamado no canal para os repasses atrasados, conferir dados bancários na plataforma e avaliar antecipação só se o custo for menor que o de atrasar contas.',
      impacto: al.repasses.valor ? { valor: al.repasses.valor, descricao: `Estimativa: receber os atrasados devolve ${money(al.repasses.valor)} ao caixa (dinheiro que já é da loja).` } : null,
      fontes: [...new Set([...fontesDe(e, 'canais'), ...al.repasses.fontes])],
    })
  }

  if (rp.saidasPorGrupo && rp.entradas != null) {
    const g = rp.saidasPorGrupo
    const operacional = r2(rp.entradas - g.compras - g.fixas - g.variaveis - g.taxas)
    const financeiras = r2(g.dividas + g.retiradas)
    if (financeiras > 0 && financeiras > operacional) {
      out.push({
        id: 'retiradas', problema: 'Dívidas e retiradas maiores que o caixa gerado pela operação', valor: r2(financeiras - Math.max(0, operacional)), valorEstimado: false, periodo: per,
        evidencias: [
          `Caixa gerado pela operação (entradas − compras − despesas): ${money(operacional)}`,
          `Dívidas e parcelamentos pagos: ${money(g.dividas)}`,
          `Retiradas e transferências: ${money(g.retiradas)}`,
        ],
        causaProvavel: operacional <= 0 ? 'A operação não gera caixa suficiente; dívidas e retiradas aprofundam o buraco.' : 'O que a operação gera não cobre parcelas e retiradas; a diferença sai do saldo.',
        ...conf(['movimentos']),
        acao: 'Definir retirada fixa compatível com o caixa gerado, renegociar prazo das dívidas para reduzir a parcela mensal e não fazer novas dívidas para cobrir despesa corrente.',
        impacto: { valor: r2(financeiras - Math.max(0, operacional)), descricao: 'Estimativa: valor mensal que precisa sair de dívidas/retiradas (ou entrar a mais) para o caixa parar de cair.' },
        fontes: fontesDe(e, 'movimentos'),
      })
    }
  }

  const d = al.despesas
  if (d.status === 'alerta') out.push({
    id: 'despesas', problema: 'Despesas acima do padrão dos meses anteriores', valor: d.valor, valorEstimado: false, periodo: per, evidencias: d.evidencias,
    causaProvavel: 'Aumento de consumo, reajuste ou gasto pontual não planejado nessas categorias.',
    ...conf(['movimentos']), acao: 'Conferir as notas dessas categorias, cortar o que não for essencial e renegociar contratos reajustados.',
    impacto: { valor: d.valor, descricao: 'Estimativa: voltar à média dos meses anteriores economizaria esse valor por mês.' }, fontes: d.fontes,
  })

  const c = al.cmv
  if (c.status === 'alerta') out.push({
    id: 'cmv', problema: 'CMV alto ou subindo', valor: c.valor, valorEstimado: true, periodo: 'último mês da DRE', evidencias: c.evidencias,
    causaProvavel: 'Aumento de preço de insumos sem reajuste de cardápio, porções maiores que a ficha técnica ou desperdício.',
    ...conf(['dre', 'saude'], { estimativa: true, qualidade: qualidadeCmv(e) }),
    acao: 'Atualizar custos dos insumos, conferir porcionamento contra a ficha técnica e reajustar os preços dos itens com CMV acima da meta.',
    impacto: { valor: c.valor, descricao: 'Estimativa: trazer o CMV de volta à referência reduziria o custo nesse valor por mês.' }, fontes: c.fontes,
  })

  const p = al.produtos
  if (p.status === 'alerta') out.push({
    id: 'produtos', problema: 'Produtos vendidos com margem abaixo da meta', valor: null, valorEstimado: false, periodo: 'cadastro atual de preços e fichas', evidencias: p.evidencias,
    causaProvavel: 'Preço de venda não acompanha o custo da ficha técnica, principalmente com a comissão do iFood.',
    ...conf(['produtos', 'saude'], { qualidade: qualidadeCmv(e) }),
    acao: 'Reprecificar por canal (preço do iFood maior que o do canal próprio) ou rever a ficha técnica desses itens.',
    impacto: null, fontes: p.fontes,
  })

  const co = al.compras
  if (co.status === 'alerta') out.push({
    id: 'compras', problema: 'Compras acima do consumo', valor: co.valor, valorEstimado: true, periodo: per, evidencias: co.evidencias,
    causaProvavel: 'Estoque crescendo, compra sem lista baseada no consumo, ou perda e desperdício.',
    ...conf(['movimentos', 'canais', 'dre'], { estimativa: true, qualidade: qualidadeCmv(e) }),
    acao: 'Comprar com base no consumo previsto das fichas técnicas e fazer inventário semanal dos principais insumos.',
    impacto: { valor: co.valor, descricao: 'Estimativa: caixa que deixaria de ficar parado em estoque.' }, fontes: co.fontes,
  })

  const cas = cascata(e, rp)
  const dif = cas.passos.find((x) => x.rotulo === 'Diferença não explicada')
  if (dif && dif.valor < 0) out.push({
    id: 'diferenca', problema: 'Saiu dinheiro das contas sem lançamento', valor: -dif.valor, valorEstimado: false, periodo: per,
    evidencias: [
      `Deveria existir: ${money(cas.passos.find((x) => x.rotulo === 'Deveria existir nas contas')?.valor)}`,
      `Existe hoje: ${money(e.resumo?.saldoConsolidado)}`,
    ],
    causaProvavel: 'Pagamentos, tarifas bancárias ou retiradas feitos sem registro no sistema.',
    ...conf(['resumo', 'movimentos'], { qualidade: qualidadeSaldo(e) }),
    acao: 'Conciliar o extrato bancário dia a dia e lançar toda saída no mesmo dia.',
    impacto: null, fontes: dif.fonte,
  })

  const dre = dreOrdenada(e)?.filter((x) => x.resultado != null)
  const ult = dre?.at(-1)
  if (ult && ult.resultado! < 0) out.push({
    id: 'resultado', problema: 'Resultado operacional negativo', valor: -ult.resultado!, valorEstimado: false, periodo: mesBR(ult.mes),
    evidencias: [`Receita ${money(ult.receitaBruta)}, CMV ${money(ult.cmv)}, custos fixos ${money(ult.custoFixo)}, resultado ${money(ult.resultado)}`],
    causaProvavel: 'O volume de vendas do mês não cobre os custos fixos depois do CMV e das taxas.',
    ...conf(['dre', 'saude'], { qualidade: qualidadeCmv(e) }),
    acao: 'Calcular o ponto de equilíbrio e agir em volume (canal próprio, horários) e em custos fixos.',
    impacto: null, fontes: fontesDe(e, 'dre'),
  })

  // Importação parada vem primeiro: sem ela, o resto perde confiança.
  return out.sort((a, b) => (a.id === 'vendas' ? -1 : b.id === 'vendas' ? 1 : (b.valor ?? -1) - (a.valor ?? -1)))
}

// ───────────── dados usados e lacunas ─────────────

export function dadosUsados(e: EntradaDiagnostico) {
  return e.status.map((s) => ({ ...s, nome: NOME_FONTE[s.id], ok: fonteOk(e, s.id) }))
}

/** Lacunas: as das fontes + fontes que falharam + qualidade dos dados. */
export function todasLacunas(e: EntradaDiagnostico) {
  const out = [...e.lacunas]
  for (const s of e.status) if (!fonteOk(e, s.id)) out.push({ dado: NOME_FONTE[s.id], impacto: s.erro ? `Não carregou: ${s.erro}` : 'Não carregou.', comoResolver: 'Os blocos que dependem desta fonte aparecem como lacuna até ela estar disponível.' })
  const q = e.saude
  if (q) {
    if (q.confiancaDrePct != null && q.confiancaDrePct < 80) out.push({ dado: 'Confiança do CMV/DRE', impacto: `Confiança em ${q.confiancaDrePct}%: CMV e margens são aproximados.`, comoResolver: 'Completar custos dos insumos e fichas técnicas.' })
    if (q.insumosSemCusto) out.push({ dado: 'Insumos sem custo', impacto: `${q.insumosSemCusto} insumo(s) sem custo deixam o CMV menor do que é.`, comoResolver: 'Lançar as notas de entrada ou o custo manual desses insumos.' })
    if (q.insumosEstoqueNegativo) out.push({ dado: 'Estoque negativo', impacto: `${q.insumosEstoqueNegativo} insumo(s) com estoque negativo: compras não lançadas ou ficha errada.`, comoResolver: 'Fazer inventário e lançar as notas pendentes.' })
    if (q.notasNaoLancadas) out.push({ dado: 'Notas fiscais não lançadas', impacto: `${q.notasNaoLancadas} nota(s) não entraram no estoque.`, comoResolver: 'Confirmar as notas pendentes no módulo de estoque.' })
    if (q.movimentacoesCustoZero) out.push({ dado: 'Movimentações com custo zero', impacto: `${q.movimentacoesCustoZero} movimentação(ões) de estoque sem custo.`, comoResolver: 'Corrigir o custo dos insumos e recalcular.' })
  }
  if (vendasParadas(e)) out.unshift({ dado: 'Pedidos recentes', impacto: `Nenhum pedido importado desde ${dateBR(e.ultimoPedido?.data)}: faturamento, CMV, margens e repasses estão desatualizados.`, comoResolver: 'Corrigir a importação de pedidos e reimportar o período.' })
  else if (!e.ultimoPedido) out.push({ dado: 'Último pedido', impacto: 'Não deu para verificar se a importação de vendas está em dia.', comoResolver: 'Verificar acesso à tabela pedidos.' })
  if (e.saldoInicialPeriodo == null) out.push({ dado: 'Saldo no início do período', impacto: 'Sem ele não dá para comparar quanto deveria existir com quanto existe.', comoResolver: 'Registrar o saldo das contas em uma data (fechamento mensal) ou importar o extrato.' })
  return out
}
