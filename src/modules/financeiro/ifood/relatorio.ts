// Relatório de Conciliação do iFood (Portal do Parceiro → Financeiro → Exportar).
// Tudo aqui é função pura (sem banco, sem rede), testada em relatorio.test.ts.
//
// Como o portal monta o resumo do mês (conferido com um mês real, centavo por centavo):
//   Valor das vendas     = Entrada Financeira + promoções pagas pelo iFood − promoções pagas pela loja + retenções
//                          (as retenções são a taxa de serviço que o CLIENTE paga e fica com o iFood: entram com sinal negativo)
//   Taxas e comissões    = Cobrança (comissão + taxa de transação)
//   Serviços e promoções = promoções custeadas pela loja (item, entrega, carrinho)
//   Ajustes              = reembolsos (e qualquer lançamento de tipo desconhecido)
//   Total faturamento    = vendas + taxas e comissões + serviços e promoções + ajustes
// O total é o que fica com a loja: parte vem no repasse do iFood (impacto no repasse = SIM) e parte a loja
// recebe direto do cliente (Entrada Financeira com impacto = NÃO: pedidos pagos na entrega).
//
// A MESMA classificação existe em SQL (fn_ifood_categoria, migration 20261226000000_ifood_relatorio.sql).
// Se mudar aqui, mude lá.

/** Colunas do arquivo, na ordem em que o portal exporta. */
export const COLUNAS = [
  'competencia', 'fato_gerador', 'tipo_lancamento', 'descricao_lancamento', 'valor', 'base_calculo', 'percentual_taxa',
  'pedido_associado_ifood', 'pedido_associado_ifood_curto', 'motivo_cancelamento', 'descricao_ocorrencia',
  'data_criacao_pedido_associado', 'data_repasse_esperada', 'valor_transacao', 'loja_id', 'loja_id_curto', 'cnpj',
  'data_faturamento', 'data_apuracao_inicio', 'data_apuracao_fim', 'valor_cesta_final', 'responsavel_transacao',
  'canal_vendas', 'impacto_no_repasse', 'pedido_detalhes', 'id_saldo', 'metodo_pagamento', 'bandeira_pagamento',
] as const

/** Sem estas o arquivo não é o relatório certo. */
export const ESSENCIAIS = ['competencia', 'tipo_lancamento', 'descricao_lancamento', 'valor', 'impacto_no_repasse', 'data_repasse_esperada', 'pedido_associado_ifood'] as const

/** Colunas que NUNCA saem do aparelho (dados da loja e do pedido do cliente). */
export const COLUNAS_DESCARTADAS = ['cnpj', 'loja_id', 'loja_id_curto', 'pedido_detalhes'] as const

/** Uma linha do relatório, já limpa, no formato gravado em ifood_lancamentos. */
export type LinhaIfood = {
  fato_gerador: string | null
  tipo: string
  descricao: string
  valor: number
  base_calculo: number | null
  percentual: number | null
  pedido_id: string | null
  pedido_curto: string | null
  data_pedido: string | null // ISO com fuso (timestamptz)
  data_repasse: string | null // YYYY-MM-DD
  valor_cesta: number | null
  responsavel: string | null
  impacto_repasse: boolean | null
  metodo_pagamento: string | null
  apuracao_inicio: string | null
  apuracao_fim: string | null
  id_saldo: string | null
}

export type Leitura =
  | { ok: true; competencia: string; linhas: LinhaIfood[]; avisos: string[] }
  | { ok: false; erro: string }

// ───────────── Leitura de valores ─────────────

export const normalizar = (s: unknown) =>
  String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const texto = (v: unknown): string | null => {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

/** 12.5, "12,50", "1.234,56", "-5.0" → número. Vazio → null. */
export function numero(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).trim().replace(/[R$\s]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Data (YYYY-MM-DD) de uma célula: texto "2026-12-30", "30/12/2026" ou Date do Excel. */
export function dia(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  const s = String(v).trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  return null
}

/** Data e hora do pedido: mantém o ISO com fuso do arquivo ("...Z"). */
export function dataHora(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString()
  const s = String(v).trim()
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null
  return Number.isNaN(Date.parse(s)) ? null : s
}

/** Dia do pedido no horário de São Paulo (o arquivo vem em UTC). */
export function diaSaoPaulo(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

/** "2026-12", "2026-12-01", Date → "2026-12-01". */
export function mesDe(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-01`
  const s = String(v ?? '').trim()
  let m = /^(\d{4})-(\d{2})/.exec(s)
  if (m) return `${m[1]}-${m[2]}-01`
  m = /^(\d{2})\/(\d{4})$/.exec(s)
  if (m) return `${m[2]}-${m[1]}-01`
  return null
}

const simNao = (v: unknown): boolean | null => {
  const s = normalizar(v)
  if (s === 'sim' || s === 's' || s === 'true') return true
  if (s === 'nao' || s === 'n' || s === 'false') return false
  return null
}

// ───────────── Leitura do arquivo ─────────────

/**
 * Recebe as linhas da planilha (a primeira com o cabeçalho) e devolve os lançamentos limpos.
 * Recusa arquivo sem as colunas do Relatório de Conciliação ou com mais de um mês.
 * CNPJ, id da loja e detalhes do pedido são descartados aqui: não saem do aparelho.
 */
export function lerRelatorio(planilha: unknown[][]): Leitura {
  const iCab = planilha.slice(0, 10).findIndex((r) => Array.isArray(r) && r.some((c) => normalizar(c) === 'tipo_lancamento'))
  if (iCab < 0) {
    return { ok: false, erro: 'Este arquivo não é o Relatório de Conciliação do iFood: não achei as colunas "tipo_lancamento" e "valor". No Portal do Parceiro, vá em Financeiro, escolha o mês e toque em Exportar (Excel).' }
  }
  const cab = planilha[iCab].map((c) => normalizar(c))
  const faltam = ESSENCIAIS.filter((c) => !cab.includes(c))
  if (faltam.length) {
    return { ok: false, erro: `Este arquivo não parece o Relatório de Conciliação do iFood. Faltam as colunas: ${faltam.join(', ')}. Baixe de novo em Portal do Parceiro → Financeiro → Exportar.` }
  }
  const avisos: string[] = []
  const ausentes = COLUNAS.filter((c) => !cab.includes(c) && !(ESSENCIAIS as readonly string[]).includes(c) && !(COLUNAS_DESCARTADAS as readonly string[]).includes(c))
  if (ausentes.length) avisos.push(`O arquivo não tem as colunas ${ausentes.join(', ')}. O resto foi lido normalmente.`)
  const col = (r: unknown[], nome: string) => {
    const i = cab.indexOf(nome)
    return i < 0 ? null : r[i]
  }

  const linhas: LinhaIfood[] = []
  const meses = new Map<string, number>()
  let semValor = 0
  for (const r of planilha.slice(iCab + 1)) {
    if (!Array.isArray(r) || r.every((c) => c == null || c === '')) continue
    const tipo = texto(col(r, 'tipo_lancamento'))
    const valor = numero(col(r, 'valor'))
    if (!tipo) continue
    if (valor == null) { semValor++; continue }
    const mes = mesDe(col(r, 'competencia'))
    if (mes) meses.set(mes, (meses.get(mes) ?? 0) + 1)
    linhas.push({
      fato_gerador: texto(col(r, 'fato_gerador')),
      tipo,
      descricao: texto(col(r, 'descricao_lancamento')) ?? tipo,
      valor,
      base_calculo: numero(col(r, 'base_calculo')),
      percentual: numero(col(r, 'percentual_taxa')),
      pedido_id: texto(col(r, 'pedido_associado_ifood')),
      pedido_curto: texto(col(r, 'pedido_associado_ifood_curto')),
      data_pedido: dataHora(col(r, 'data_criacao_pedido_associado')),
      data_repasse: dia(col(r, 'data_repasse_esperada')),
      valor_cesta: numero(col(r, 'valor_cesta_final')),
      responsavel: texto(col(r, 'responsavel_transacao')),
      impacto_repasse: simNao(col(r, 'impacto_no_repasse')),
      metodo_pagamento: texto(col(r, 'metodo_pagamento')),
      apuracao_inicio: dia(col(r, 'data_apuracao_inicio')),
      apuracao_fim: dia(col(r, 'data_apuracao_fim')),
      id_saldo: texto(col(r, 'id_saldo')),
    })
  }
  if (!linhas.length) return { ok: false, erro: 'O arquivo tem o cabeçalho certo, mas nenhum lançamento. Confira se escolheu um mês com vendas antes de exportar.' }
  if (semValor) avisos.push(`${semValor} linha(s) sem valor foram ignoradas.`)

  let competencia: string | null = null
  if (meses.size > 1) {
    const lista = [...meses.keys()].sort().map(nomeMes).join(', ')
    return { ok: false, erro: `O arquivo tem lançamentos de mais de um mês (${lista}). Exporte um mês por vez no portal.` }
  }
  if (meses.size === 1) competencia = [...meses.keys()][0]
  else {
    // Sem a coluna competência preenchida: usa o mês da maioria dos pedidos.
    const cont = new Map<string, number>()
    for (const l of linhas) if (l.data_pedido) { const m = diaSaoPaulo(l.data_pedido).slice(0, 7) + '-01'; cont.set(m, (cont.get(m) ?? 0) + 1) }
    competencia = [...cont.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    if (competencia) avisos.push(`A coluna "competencia" veio vazia. Usei o mês da maioria dos pedidos: ${nomeMes(competencia)}.`)
  }
  if (!competencia) return { ok: false, erro: 'Não consegui descobrir de que mês é o relatório (coluna "competencia" vazia e pedidos sem data).' }
  return { ok: true, competencia, linhas, avisos }
}

// ───────────── Classificação ─────────────

export type Categoria =
  | 'entrada' | 'comissao' | 'taxa_transacao' | 'cobranca_outra' | 'taxa_servico' | 'retencao_outra'
  | 'promo_loja_item' | 'promo_loja_entrega' | 'promo_loja_carrinho' | 'promo_loja_outra'
  | 'promo_ifood_item' | 'promo_ifood_entrega' | 'promo_ifood_carrinho' | 'promo_ifood_outra'
  | 'reembolso' | 'outro'

function onde(d: string): 'item' | 'entrega' | 'carrinho' | 'outra' {
  if (/\bitem\b/.test(d)) return 'item'
  if (/delivery|entrega/.test(d)) return 'entrega'
  if (/carrinho/.test(d)) return 'carrinho'
  return 'outra'
}

export function categoria(tipo: string, descricao: string): Categoria {
  const t = normalizar(tipo), d = normalizar(descricao)
  if (t === 'entrada financeira') return 'entrada'
  if (t === 'cobranca') return d.includes('comissao') ? 'comissao' : d.includes('transacao') ? 'taxa_transacao' : 'cobranca_outra'
  if (t === 'retencao') return d.includes('taxa de servico') ? 'taxa_servico' : 'retencao_outra'
  if (t === 'subsidio') {
    if (d.includes('pela loja')) return `promo_loja_${onde(d)}` as Categoria
    if (d.includes('pelo ifood')) return `promo_ifood_${onde(d)}` as Categoria
    return 'outro'
  }
  if (t.startsWith('reembolso')) return 'reembolso'
  return 'outro'
}

// ───────────── Resumo do mês ─────────────

export type RepasseSemana = { data: string; valor: number; apuracaoInicio: string | null; apuracaoFim: string | null; pedidos: number }

export type ResumoIfood = {
  competencia: string
  linhas: number
  pedidos: number
  vendas: number
  comissao: number            // negativo
  baseComissao: number
  taxaTransacao: number       // negativo
  outrasCobrancas: number
  taxasComissoes: number      // = Cobrança (portal: "Taxas e comissões")
  taxaServicoCliente: number  // retenção: taxa paga pelo cliente que fica com o iFood
  outrasRetencoes: number     // ex.: taxa de conveniência por parcelamento
  promoLoja: { item: number; entrega: number; carrinho: number; outras: number; total: number } // negativos (portal: "Serviços e promoções")
  promoIfood: { item: number; entrega: number; carrinho: number; outras: number; total: number } // positivos
  reembolsos: number
  outros: number
  ajustes: number             // reembolsos + outros (portal: "Ajustes")
  totalFaturamento: number    // o que fica com a loja
  recebidoDiretoLoja: number  // pago pelo cliente direto à loja (na entrega)
  pagoPeloIfood: number       // soma dos repasses (impacto = SIM)
  repasses: RepasseSemana[]
  cobertura: { inicio: string; fim: string } | null
}

export const r2 = (v: number) => Math.round(v * 100) / 100

export function resumir(competencia: string, linhas: LinhaIfood[]): ResumoIfood {
  const s = new Map<Categoria, number>()
  let baseComissao = 0, direto = 0, ifood = 0
  const pedidos = new Set<string>()
  const rep = new Map<string, { valor: number; ini: string | null; fim: string | null; ped: Set<string> }>()
  let iniCob: string | null = null, fimApur: string | null = null, ultPedido: string | null = null
  for (const l of linhas) {
    const c = categoria(l.tipo, l.descricao)
    s.set(c, (s.get(c) ?? 0) + l.valor)
    if (c === 'comissao') baseComissao += l.base_calculo ?? 0
    if (c === 'entrada') {
      if (l.pedido_id) pedidos.add(l.pedido_id)
      if (l.impacto_repasse === false) direto += l.valor
    }
    if (l.impacto_repasse === true) {
      ifood += l.valor
      const k = dataPagamentoReal(l.apuracao_fim) ?? l.data_repasse ?? 'sem data'
      const g = rep.get(k) ?? { valor: 0, ini: null, fim: null, ped: new Set<string>() }
      g.valor += l.valor
      if (l.apuracao_inicio && (!g.ini || l.apuracao_inicio < g.ini)) g.ini = l.apuracao_inicio
      if (l.apuracao_fim && (!g.fim || l.apuracao_fim > g.fim)) g.fim = l.apuracao_fim
      if (l.pedido_id) g.ped.add(l.pedido_id)
      rep.set(k, g)
    }
    if (l.apuracao_inicio && (!iniCob || l.apuracao_inicio < iniCob)) iniCob = l.apuracao_inicio
    if (l.apuracao_fim && (!fimApur || l.apuracao_fim > fimApur)) fimApur = l.apuracao_fim
    if (l.data_pedido) {
      const d = diaSaoPaulo(l.data_pedido)
      if (!ultPedido || d > ultPedido) ultPedido = d
      if (!iniCob || d < iniCob) iniCob = d
    }
  }
  const g = (c: Categoria) => r2(s.get(c) ?? 0)
  const promoLoja = { item: g('promo_loja_item'), entrega: g('promo_loja_entrega'), carrinho: g('promo_loja_carrinho'), outras: g('promo_loja_outra'), total: 0 }
  promoLoja.total = r2(promoLoja.item + promoLoja.entrega + promoLoja.carrinho + promoLoja.outras)
  const promoIfood = { item: g('promo_ifood_item'), entrega: g('promo_ifood_entrega'), carrinho: g('promo_ifood_carrinho'), outras: g('promo_ifood_outra'), total: 0 }
  promoIfood.total = r2(promoIfood.item + promoIfood.entrega + promoIfood.carrinho + promoIfood.outras)
  const taxasComissoes = r2(g('comissao') + g('taxa_transacao') + g('cobranca_outra'))
  const retencoes = g('taxa_servico') + g('retencao_outra')
  const vendas = r2(g('entrada') + promoIfood.total - promoLoja.total + retencoes)
  const ajustes = r2(g('reembolso') + g('outro'))
  // Fim da cobertura: o último dia apurado, mas nunca depois do último pedido do arquivo (mês exportado pela metade).
  const fimCob = fimApur && ultPedido ? (ultPedido < fimApur ? ultPedido : fimApur) : (fimApur ?? ultPedido)
  return {
    competencia, linhas: linhas.length, pedidos: pedidos.size, vendas,
    comissao: g('comissao'), baseComissao: r2(baseComissao), taxaTransacao: g('taxa_transacao'), outrasCobrancas: g('cobranca_outra'), taxasComissoes,
    taxaServicoCliente: g('taxa_servico'), outrasRetencoes: g('retencao_outra'),
    promoLoja, promoIfood, reembolsos: g('reembolso'), outros: g('outro'), ajustes,
    totalFaturamento: r2(vendas + taxasComissoes + promoLoja.total + ajustes),
    recebidoDiretoLoja: r2(direto), pagoPeloIfood: r2(ifood),
    repasses: [...rep.entries()].map(([data, x]) => ({ data, valor: r2(x.valor), apuracaoInicio: x.ini, apuracaoFim: x.fim, pedidos: x.ped.size }))
      .sort((a, b) => a.data.localeCompare(b.data)),
    cobertura: iniCob && fimCob ? { inicio: iniCob, fim: fimCob } : null,
  }
}

/** Fração de "parte" sobre "todo" (em módulo); null se não dá para calcular. */
export const fracao = (parte: number, todo: number) => (todo ? Math.abs(parte) / Math.abs(todo) : null)

// ───────────── Meses e lembrete ─────────────

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** "2026-11-01" → "novembro de 2026" */
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`
export const nomeMesCurto = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)}/${mes.slice(2, 4)}`

/** Primeiro dia do mês, deslocado n meses. */
export function somarMes(mes: string, n: number): string {
  const y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)) - 1 + n
  const a = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12
  return `${a}-${pad(mm + 1)}-01`
}

/** Meses fechados (antes do mês de hoje), do mais antigo ao mais novo, que ainda não foram importados. */
export function mesesFaltando(hoje: string, importados: string[], quantos = 3): string[] {
  const atual = hoje.slice(0, 7) + '-01'
  const tem = new Set(importados.map((m) => m.slice(0, 7) + '-01'))
  const out: string[] = []
  for (let i = quantos; i >= 1; i--) { const m = somarMes(atual, -i); if (!tem.has(m)) out.push(m) }
  return out
}

export type Lembrete = { mes: string; urgente: boolean; texto: string }

/**
 * Lembrete do relatório do mês anterior. Do dia 1 ao 7: lembrete. Depois do dia 7: atrasado.
 * Também devolve null quando o mês anterior já foi importado.
 */
export function lembreteIfood(hoje: string, importados: string[]): Lembrete | null {
  const anterior = somarMes(hoje.slice(0, 7) + '-01', -1)
  if (importados.some((m) => m.slice(0, 7) === anterior.slice(0, 7))) return null
  const d = Number(hoje.slice(8, 10))
  const mes = MESES[Number(anterior.slice(5, 7)) - 1]
  return d <= 7
    ? { mes: anterior, urgente: false, texto: `Envie o relatório do iFood de ${mes} (Financeiro → Relatório do iFood).` }
    : { mes: anterior, urgente: true, texto: `O relatório do iFood de ${mes} ainda não foi enviado (Financeiro → Relatório do iFood).` }
}

// ───────────── Uso na conciliação ─────────────

/** O dia de venda está coberto por algum relatório importado? */
export const coberto = (data: string, coberturas: { inicio: string; fim: string }[]) => coberturas.some((c) => data >= c.inicio && data <= c.fim)

/** Junta os repasses de vários meses pela data (uma semana que vira o mês aparece nos dois relatórios). */
export function repassesJuntos(resumos: Pick<ResumoIfood, 'repasses'>[]): RepasseSemana[] {
  const m = new Map<string, RepasseSemana>()
  for (const r of resumos) for (const x of r.repasses) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.data)) continue
    const g = m.get(x.data)
    if (!g) { m.set(x.data, { ...x }); continue }
    g.valor = r2(g.valor + x.valor)
    g.pedidos += x.pedidos
    if (x.apuracaoInicio && (!g.apuracaoInicio || x.apuracaoInicio < g.apuracaoInicio)) g.apuracaoInicio = x.apuracaoInicio
    if (x.apuracaoFim && (!g.apuracaoFim || x.apuracaoFim > g.apuracaoFim)) g.apuracaoFim = x.apuracaoFim
  }
  return [...m.values()].sort((a, b) => a.data.localeCompare(b.data))
}

/**
 * Dia em que o dinheiro cai de verdade: a quarta-feira logo depois do fim da semana de apuração.
 * O Excel traz em data_repasse_esperada a data SEM antecipação (semanas depois); com a antecipação
 * semanal do iFood Pago o portal mostra (e paga) na quarta seguinte — ex.: 01 a 06/12 → 09/12;
 * 14 a 20/12 → 23/12; 21 a 27/12 → 30/12.
 */
export function dataPagamentoReal(apuracaoFim: string | null): string | null {
  if (!apuracaoFim || !/^\d{4}-\d{2}-\d{2}$/.test(apuracaoFim)) return null
  const d = new Date(apuracaoFim + 'T12:00:00Z')
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() !== 3)
  return d.toISOString().slice(0, 10)
}
