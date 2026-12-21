// DADOS DE EXEMPLO do diagnóstico (modo demonstração). Não são números da Grillato.
// Seguem o cenário único de src/domain/cenario-demo.ts e os formatos dos contratos.
import type { Compromisso, Movimento, Repasse, ResumoCanal } from '../../domain/contratos'
import { CENARIO } from '../../domain/cenario-demo'
import { addDays } from '../../lib/format'
import { periodoAnalise } from './motor'
import { calcularSaldoInicial } from './saldoInicial'
import type { DreMes, EntradaDiagnostico, ProdutoMargem, Recebivel, SaldoInicialCalculado } from './tipos'

const r2 = (v: number) => Math.round(v * 100) / 100
const FONTE = ['dados de exemplo']

function canaisDemo(): ResumoCanal[] {
  const b = CENARIO.faturamentoBruto30d
  const linha = (canal: ResumoCanal['canal'], mix: number, taxa: number, descontos: number, cancel: number, recebido: number) => {
    const bruto = r2(b * mix)
    const taxasPlataforma = r2(bruto * taxa)
    const liquido = r2(bruto - descontos - taxasPlataforma - cancel)
    const cmv = bruto * CENARIO.cmvPct
    return {
      canal, pedidos: Math.round(CENARIO.pedidos30d * mix), bruto, descontos, taxasPlataforma, frete: 0, cancelamentos: cancel,
      liquido, recebido, pendente: r2(liquido - recebido), margemContribuicao: r2((liquido - cmv) / bruto * 1000) / 1000,
    }
  }
  return [
    linha('ifood', CENARIO.mixCanais.ifood, CENARIO.taxaIfood, 0, 180, 6012.1),
    linha('anotaai', CENARIO.mixCanais.anotaai, CENARIO.taxaDireto, 200, 60, 7886),
    linha('whatsapp', CENARIO.mixCanais.whatsapp, CENARIO.taxaDireto, 0, 0, 1043.25),
  ]
}

type Base = { dia: number; valor: number; categoria: string; grupo: string; descricao: string; conta?: string }

// Últimos 30 dias (dia = quantos dias atrás).
const SAIDAS: Base[] = [
  { dia: 4, valor: 3200, categoria: 'Compras de insumos', grupo: 'custo_variavel', descricao: 'Fornecedor de carnes' },
  { dia: 11, valor: 900, categoria: 'Compras de insumos', grupo: 'custo_variavel', descricao: 'Hortifruti' },
  { dia: 14, valor: 1100, categoria: 'Compras de insumos', grupo: 'custo_variavel', descricao: 'Padaria (pães)' },
  { dia: 8, valor: 1600, categoria: 'Compras de insumos', grupo: 'custo_variavel', descricao: 'Fornecedor de carnes' },
  { dia: 3, valor: 600, categoria: 'Compras de insumos', grupo: 'custo_variavel', descricao: 'Bebidas' },
  { dia: 20, valor: 2500, categoria: 'Aluguel', grupo: 'custo_fixo', descricao: 'Aluguel do ponto' },
  { dia: 25, valor: 2400, categoria: 'Folha de pagamento', grupo: 'custo_fixo', descricao: 'Salários' },
  { dia: 22, valor: 650, categoria: 'Energia', grupo: 'custo_fixo', descricao: 'Conta de luz' },
  { dia: 21, valor: 250, categoria: 'Internet e sistemas', grupo: 'custo_fixo', descricao: 'Internet e sistema' },
  { dia: 23, valor: 400, categoria: 'Contador', grupo: 'custo_fixo', descricao: 'Honorários' },
  { dia: 15, valor: 600, categoria: 'Embalagens', grupo: 'custo_variavel', descricao: 'Caixas e sacolas' },
  { dia: 12, valor: 380, categoria: 'Gás', grupo: 'custo_variavel', descricao: 'Botijões' },
  { dia: 10, valor: 525, categoria: 'Anúncios', grupo: 'operacional', descricao: 'Impulsionamento' },
  { dia: 18, valor: 895, categoria: 'Impostos', grupo: 'imposto', descricao: 'DAS' },
  { dia: 15, valor: 1100, categoria: 'Empréstimo', grupo: 'divida', descricao: 'Parcela do empréstimo' },
  { dia: 10, valor: 700, categoria: 'Parcelamento do cartão', grupo: 'divida', descricao: 'Parcela da fatura' },
  { dia: 1, valor: 1000, categoria: 'Retirada dos sócios', grupo: 'retirada', descricao: 'Retirada' },
  { dia: 2, valor: 500, categoria: 'Retirada dos sócios', grupo: 'retirada', descricao: 'Retirada' },
]
const ENTRADAS: Base[] = [
  ...[[28, 1500], [21, 1520], [14, 1490], [7, 1502.1]].map(([dia, valor]) => ({ dia, valor, categoria: 'Repasse iFood', grupo: 'receita', descricao: 'Repasse semanal iFood' })),
  ...[[26, 1950], [19, 2010], [12, 1930], [5, 1996]].map(([dia, valor]) => ({ dia, valor, categoria: 'Repasse Anota AI', grupo: 'receita', descricao: 'Repasse Anota AI' })),
  ...[[25, 260], [18, 270], [11, 250], [4, 263.25]].map(([dia, valor]) => ({ dia, valor, categoria: 'Pix WhatsApp', grupo: 'receita', descricao: 'Pedidos pelo WhatsApp' })),
]
// Nos meses anteriores, energia e embalagens eram menores (para a média móvel mostrar o aumento).
const FATOR_ANTERIOR: Record<string, number> = { Energia: 480 / 650, Embalagens: 450 / 600, 'Compras de insumos': 0.95 }

function movimentosDemo(hoje: string): Movimento[] {
  const out: Movimento[] = []
  for (let k = 0; k < 4; k++) {
    const add = (b: Base, sinal: 1 | -1, i: number) => {
      const f = k === 0 ? 1 : b.grupo === 'receita' ? 1.02 : FATOR_ANTERIOR[b.categoria] ?? 1
      out.push({
        id: `demo-m${k}-${sinal > 0 ? 'e' : 's'}${i}`, data: addDays(hoje, -(b.dia + 30 * k)), valor: r2(sinal * b.valor * f),
        categoria: b.categoria, grupo: b.grupo, conta: 'Banco principal', formaPagamento: null, descricao: b.descricao,
        origem: 'demo', documento: null, responsavel: null,
      })
    }
    SAIDAS.forEach((b, i) => add(b, -1, i))
    ENTRADAS.forEach((b, i) => add(b, 1, i))
  }
  return out.sort((a, b) => a.data.localeCompare(b.data))
}

function aPagarDemo(hoje: string): Compromisso[] {
  const c = (n: number, dias: number, descricao: string, categoria: string, valor: number): Compromisso => ({
    id: `demo-p${n}`, tipo: 'pagar', descricao, categoria, valor, vencimento: addDays(hoje, dias), status: 'aberto', origem: 'demo',
  })
  return [
    c(1, 2, 'Fornecedor de carnes (boleto)', 'Compras de insumos', 1300),
    c(2, 5, 'Salários', 'Folha de pagamento', 2400),
    c(3, 7, 'Honorários do contador', 'Contador', 400),
    c(4, 8, 'Conta de luz', 'Energia', 650),
    c(5, 9, 'Internet e sistema', 'Internet e sistemas', 250),
    c(6, 10, 'Aluguel do ponto', 'Aluguel', 2500),
    c(7, 12, 'Hortifruti (boleto)', 'Compras de insumos', 800),
    c(8, 15, 'Parcela do empréstimo', 'Empréstimo', 1100),
    c(9, 18, 'DAS', 'Impostos', 895),
    c(10, 20, 'Parcela da fatura do cartão', 'Parcelamento do cartão', 700),
  ]
}

function repassesDemo(hoje: string): Repasse[] {
  return [
    { canal: 'ifood', referencia: 'Semana 1', previsto: 1500, dataPrevista: addDays(hoje, -28), recebido: 1500, dataRecebida: addDays(hoje, -28), status: 'ok', diferenca: 0 },
    { canal: 'ifood', referencia: 'Semana 2', previsto: 1520, dataPrevista: addDays(hoje, -21), recebido: 1520, dataRecebida: addDays(hoje, -21), status: 'ok', diferenca: 0 },
    { canal: 'ifood', referencia: 'Semana 3', previsto: 1490, dataPrevista: addDays(hoje, -14), recebido: 1490, dataRecebida: addDays(hoje, -14), status: 'ok', diferenca: 0 },
    { canal: 'ifood', referencia: 'Semana 4', previsto: 1502.1, dataPrevista: addDays(hoje, -7), recebido: 1502.1, dataRecebida: addDays(hoje, -7), status: 'ok', diferenca: 0 },
    { canal: 'ifood', referencia: 'Repasse retido', previsto: CENARIO.repasseIfoodAtrasado, dataPrevista: addDays(hoje, -5), recebido: null, dataRecebida: null, status: 'atrasado', diferenca: null },
    { canal: 'ifood', referencia: 'Semana atual', previsto: 1500, dataPrevista: addDays(hoje, 3), recebido: null, dataRecebida: null, status: 'pendente', diferenca: null },
    { canal: 'anotaai', referencia: 'Semana 3', previsto: 1965, dataPrevista: addDays(hoje, -12), recebido: 1930, dataRecebida: addDays(hoje, -12), status: 'divergente', diferenca: -35 },
    { canal: 'anotaai', referencia: 'Semana atual', previsto: 200, dataPrevista: addDays(hoje, 1), recebido: null, dataRecebida: null, status: 'pendente', diferenca: null },
  ]
}

function recebiveisDemo(hoje: string): Recebivel[] {
  return [
    { data: addDays(hoje, 1), valor: 200, canal: 'anotaai' },
    { data: addDays(hoje, 3), valor: 1500, canal: 'ifood' },
  ]
}

function dreDemo(hoje: string): DreMes[] {
  const [y, m] = hoje.split('-').map(Number)
  const mes = (k: number) => { const d = new Date(y, m - 1 - k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }
  const linha = (k: number, receita: number, taxas: number, cmvPct: number): DreMes => {
    const cmv = r2(receita * cmvPct)
    return { mes: mes(k), receitaBruta: receita, receitaLiquida: r2(receita - taxas), taxas, cmv, custoFixo: CENARIO.custosFixosMes, resultado: r2(receita - taxas - cmv - CENARIO.custosFixosMes) }
  }
  return [linha(3, 21000, 3700, 0.34), linha(2, 21800, 3820, 0.36), linha(1, 21400, 3800, 0.385)]
}

const PRODUTOS: ProdutoMargem[] = [
  { nome: 'Burger clássico', precoVenda: 32, cmvPct: 0.34, mcIfoodPct: 0.36, mcDireto: 19.5, semaforo: 'verde' },
  { nome: 'Burger duplo', precoVenda: 42, cmvPct: 0.41, mcIfoodPct: 0.29, mcDireto: 22.6, semaforo: 'vermelho' },
  { nome: 'Burger bacon', precoVenda: 38, cmvPct: 0.39, mcIfoodPct: 0.31, mcDireto: 21.0, semaforo: 'amarelo' },
  { nome: 'Burger frango', precoVenda: 30, cmvPct: 0.33, mcIfoodPct: 0.37, mcDireto: 18.6, semaforo: 'verde' },
  { nome: 'Combo família', precoVenda: 99, cmvPct: 0.45, mcIfoodPct: 0.25, mcDireto: 49.9, semaforo: 'vermelho' },
  { nome: 'Batata média', precoVenda: 16, cmvPct: 0.22, mcIfoodPct: 0.48, mcDireto: 12.1, semaforo: 'verde' },
  { nome: 'Milkshake', precoVenda: 20, cmvPct: 0.44, mcIfoodPct: 0.26, mcDireto: 10.7, semaforo: 'vermelho' },
  { nome: 'Refrigerante lata', precoVenda: 7, cmvPct: 0.5, mcIfoodPct: 0.2, mcDireto: 3.3, semaforo: 'vermelho' },
]

export function entradaDemo(hoje: string): EntradaDiagnostico {
  const ids = ['resumo', 'movimentos', 'canais', 'repasses', 'recebiveis', 'dre', 'produtos', 'saude', 'premissas'] as const
  return {
    hoje,
    demo: true,
    resumo: {
      fontes: FONTE,
      saldos: CENARIO.contas.map((c) => ({ contaId: c.id, conta: c.nome, saldo: c.saldo, atualizadoEm: hoje, origem: 'cadastro' as const })),
      saldoConsolidado: CENARIO.contas.reduce((a, c) => a + c.saldo, 0),
      aPagar: aPagarDemo(hoje),
      aReceber: [],
      lacunas: [],
    },
    movimentos: movimentosDemo(hoje),
    canais: canaisDemo(),
    repasses: repassesDemo(hoje),
    recebiveis: recebiveisDemo(hoje),
    dre: dreDemo(hoje),
    produtos: PRODUTOS,
    saude: { confiancaDrePct: 72, insumosSemCusto: 4, insumosEstoqueNegativo: 3, movimentacoesCustoZero: 0, notasNaoLancadas: 2, itensNfSemDepara: 0, produtosPendentes: 2 },
    premissas: { cmv_pct: CENARIO.cmvPct, meta_cmv: 0.32, meta_mc_ifood: 0.3, meta_mc_direto: 0.55, taxa_ifood: CENARIO.taxaIfood, taxa_direto: CENARIO.taxaDireto },
    ultimoPedido: { data: hoje, fontes: FONTE },
    saldoInicialPeriodo: saldoInicialDemo(hoje)?.valor ?? null,
    saldoInicialCalculado: saldoInicialDemo(hoje),
    status: ids.map((id) => ({ id, ok: true, fontes: FONTE })),
    lacunas: [],
  }
}

/** Exemplo do saldo inicial calculado (saldo de hoje − extrato). A conta "Caixa da loja" não tem extrato: mostra o aviso. */
function saldoInicialDemo(hoje: string): SaldoInicialCalculado | null {
  const { inicio } = periodoAnalise(hoje)
  return calcularSaldoInicial({
    inicio, hoje,
    contas: CENARIO.contas.map((c) => ({ id: c.id, nome: c.nome, tipo: 'conta_corrente', pessoal: false, ativo: true, saldoAtual: c.saldo, saldoEm: hoje })),
    extrato: [{ contaId: 'demo-c1', data: addDays(hoje, -10), valor: -(4700 - CENARIO.contas[0].saldo) }],
    primeiroExtrato: { 'demo-c1': addDays(hoje, -90) },
  })
}
