import { describe, expect, it } from 'vitest'
import type { Compromisso, Movimento } from '../../domain/contratos'
import {
  acumulado, alertas, capacidadeDeGasto, cascata, causaRaiz, classificarSaida, contribuicoes, despesasAcimaDaMedia,
  grauConfianca, historicoCaixa, primeiraDataNegativa, projetarCaixa, resumoPeriodo, todasLacunas,
} from './motor'
import { entradaDemo } from './demo'
import type { EntradaDiagnostico, FonteId } from './tipos'

const HOJE = '2026-03-10'
const ids: FonteId[] = ['resumo', 'movimentos', 'canais', 'repasses', 'recebiveis', 'dre', 'produtos', 'saude', 'premissas']

function vazia(over: Partial<EntradaDiagnostico> = {}): EntradaDiagnostico {
  return {
    hoje: HOJE, demo: false, resumo: null, movimentos: null, canais: null, repasses: null, recebiveis: null, dre: null,
    produtos: null, saude: null, premissas: null, saldoInicialPeriodo: null, ultimoPedido: null, lacunas: [],
    status: ids.map((id) => ({ id, ok: false, fontes: [], erro: 'não implementado' })), ...over,
  }
}
function comFontes(e: EntradaDiagnostico, ok: FonteId[]): EntradaDiagnostico {
  return { ...e, status: ids.map((id) => ({ id, ok: ok.includes(id), fontes: ok.includes(id) ? [`tabela_${id}`] : [] })) }
}
const pagar = (id: string, vencimento: string, valor: number, status: Compromisso['status'] = 'aberto'): Compromisso => ({ id, tipo: 'pagar', descricao: id, categoria: null, valor, vencimento, status, origem: 't' })
const mov = (data: string, valor: number, grupo: string | null, categoria: string | null = null): Movimento => ({ id: `${data}${valor}${categoria}`, data, valor, categoria, grupo, conta: null, formaPagamento: null, descricao: null, origem: 't', documento: null, responsavel: null })

describe('projeção', () => {
  it('conta atrasados no dia de hoje e acha a primeira data negativa', () => {
    const p = projetarCaixa(100, [pagar('a', '2026-03-01', 50, 'atrasado'), pagar('b', '2026-03-12', 100)], [{ data: '2026-03-11', valor: 20, canal: 'ifood' }], HOJE, 5)
    expect(p[0]).toMatchObject({ data: HOJE, saidas: 50, saldo: 50 })
    expect(p[1].saldo).toBe(70)
    expect(p[2].saldo).toBe(-30)
    expect(primeiraDataNegativa(p)).toBe('2026-03-12')
  })
  it('ignora pagos, cancelados e o que vence depois do horizonte', () => {
    const p = projetarCaixa(10, [pagar('a', HOJE, 5, 'pago'), pagar('b', HOJE, 5, 'cancelado'), pagar('c', '2026-04-30', 99)], [], HOJE, 7)
    expect(p.at(-1)!.saldo).toBe(10)
    expect(primeiraDataNegativa(p)).toBeNull()
  })
})

describe('pergunta central', () => {
  it('sem fonte de saldo devolve null com motivo, nunca zero', () => {
    const c = capacidadeDeGasto(vazia(), 30)
    expect(c.valor).toBeNull()
    expect(c.motivo).toMatch(/saldos/i)
  })
  it('saldo desconhecido devolve null mesmo com contas a pagar', () => {
    const e = comFontes(vazia({ resumo: { fontes: [], saldos: [], saldoConsolidado: null, aPagar: [pagar('a', HOJE, 10)], aReceber: [], lacunas: [] } }), ['resumo'])
    const c = capacidadeDeGasto(e, 30)
    expect(c.valor).toBeNull()
    expect(c.compromissos).toBe(10)
    expect(c.motivo).toMatch(/saldo atual/i)
  })
  it('usa o menor saldo projetado quando o recebível chega depois da conta', () => {
    const e = comFontes(vazia({
      resumo: { fontes: [], saldos: [{ contaId: '1', conta: 'B', saldo: 100, atualizadoEm: HOJE, origem: 'cadastro' }], saldoConsolidado: 100, aPagar: [pagar('a', '2026-03-12', 300)], aReceber: [], lacunas: [] },
      recebiveis: [{ data: '2026-03-20', valor: 500, canal: 'ifood' }],
    }), ['resumo', 'recebiveis'])
    const c = capacidadeDeGasto(e, 30)
    expect(c.formula).toBe(300)
    expect(c.menorSaldo).toBe(-200)
    expect(c.valor).toBe(-200)
    expect(c.dataNegativo).toBe('2026-03-12')
  })
  it('sem conciliação usa contas a receber do financeiro e avisa', () => {
    const e = comFontes(vazia({
      resumo: { fontes: [], saldos: [], saldoConsolidado: 50, aPagar: [], aReceber: [{ id: 'r', tipo: 'receber', descricao: 'x', categoria: null, valor: 30, vencimento: '2026-03-11', status: 'aberto', origem: 't' }], lacunas: [] },
    }), ['resumo'])
    const c = capacidadeDeGasto(e, 7)
    expect(c.usouAReceberDoFinanceiro).toBe(true)
    expect(c.formula).toBe(80)
    expect(c.valor).toBe(50) // hoje só há 50; o recebível chega amanhã
  })
})

describe('classificação e período', () => {
  it('separa compras de despesas variáveis e reconhece dívidas e retiradas', () => {
    expect(classificarSaida(mov(HOJE, -1, 'custo_variavel', 'Compras de insumos'))).toBe('compras')
    expect(classificarSaida(mov(HOJE, -1, 'custo_variavel', 'Embalagens'))).toBe('variaveis')
    expect(classificarSaida(mov(HOJE, -1, 'divida', 'X'))).toBe('dividas')
    expect(classificarSaida(mov(HOJE, -1, 'retirada', 'X'))).toBe('retiradas')
    expect(classificarSaida(mov(HOJE, -1, 'custo_fixo', 'Parcela empréstimo'))).toBe('dividas')
    expect(classificarSaida(mov(HOJE, -1, null, 'Qualquer'))).toBe('sem_classificacao')
  })
  it('soma só os últimos 30 dias', () => {
    const e = comFontes(vazia({ movimentos: [mov(HOJE, 100, 'receita'), mov('2026-02-01', 999, 'receita'), mov(HOJE, -40, 'custo_fixo', 'Aluguel')] }), ['movimentos'])
    const r = resumoPeriodo(e)
    expect(r.entradas).toBe(100)
    expect(r.saidas).toBe(40)
    expect(r.saidasPorGrupo!.fixas).toBe(40)
    expect(r.faturamentoBruto).toBeNull()
  })
})

describe('cascata', () => {
  it('fecha do faturamento até o saldo real com a diferença não explicada', () => {
    const e = entradaDemo(HOJE)
    const c = cascata(e)
    const ult = c.passos.at(-1)!
    expect(ult.rotulo).toBe('Existe nas contas hoje')
    expect(ult.valor).toBe(150)
    // A soma dos passos bate com o saldo real
    expect(acumulado(c.passos.slice(0, -1))).toBeCloseTo(150, 2)
    const contrib = contribuicoes(c)
    expect(contrib.itens[0].valor).toBeGreaterThanOrEqual(contrib.itens.at(-1)!.valor)
    expect(contrib.itens.reduce((a, b) => a + b.fracao, 0)).toBeCloseTo(1, 5)
  })
  it('sem saldo inicial registra a lacuna em vez de inventar', () => {
    const e = { ...entradaDemo(HOJE), saldoInicialPeriodo: null }
    const c = cascata(e)
    expect(c.passos.some((p) => p.rotulo === 'Deveria existir nas contas')).toBe(false)
    expect(c.lacunas.join(' ')).toMatch(/início do período/)
  })
  it('sem canais começa pelas entradas registradas', () => {
    const e = comFontes(vazia({ movimentos: [mov(HOJE, 100, 'receita'), mov(HOJE, -30, 'divida', 'Empréstimo')] }), ['movimentos'])
    const c = cascata(e)
    expect(c.passos[0].rotulo).toBe('Entrou nas contas')
    expect(c.lacunas.length).toBeGreaterThan(0)
  })
})

describe('alertas', () => {
  it('sem dados, todos os alertas ficam como não verificáveis', () => {
    const a = alertas(vazia())
    expect(a).toHaveLength(9)
    expect(a.every((x) => x.status === 'nao_verificavel' && x.valor === null)).toBe(true)
  })
  it('na demonstração, detecta risco, repasse atrasado, divergência, CMV e despesas acima da média', () => {
    const a = Object.fromEntries(alertas(entradaDemo(HOJE)).map((x) => [x.id, x]))
    expect(a.risco.status).toBe('alerta')
    expect(a.risco.severidade).toBe('alta')
    expect(a.repasses.valor).toBe(900)
    expect(a.conciliacao.valor).toBe(35)
    expect(a.cmv.status).toBe('alerta')
    expect(a.cmv.estimativa).toBe(true)
    expect(a.despesas.evidencias.join(' ')).toMatch(/Energia/)
    expect(a.produtos.status).toBe('alerta')
  })
  it('média móvel precisa de histórico', () => {
    expect(despesasAcimaDaMedia([mov(HOJE, -100, 'custo_fixo', 'Energia')], HOJE)).toBeNull()
    const movs = [mov('2026-03-05', -300, 'custo_fixo', 'Energia'), mov('2026-02-01', -100, 'custo_fixo', 'Energia'), mov('2026-01-02', -100, 'custo_fixo', 'Energia'), mov('2025-12-03', -100, 'custo_fixo', 'Energia')]
    const r = despesasAcimaDaMedia(movs, HOJE)!
    expect(r.itens[0]).toMatchObject({ categoria: 'Energia', atual: 300, media: 100, excesso: 200 })
  })
  it('compras acima do CMV estimado viram alerta marcado como estimativa', () => {
    const e = comFontes(vazia({
      movimentos: [mov(HOJE, -2000, 'custo_variavel', 'Compras de insumos')],
      canais: [{ canal: 'anotaai', pedidos: 10, bruto: 3000, descontos: 0, taxasPlataforma: 0, frete: 0, cancelamentos: 0, liquido: 3000, recebido: 3000, pendente: 0, margemContribuicao: null }],
      premissas: { cmv_pct: 0.4 },
    }), ['movimentos', 'canais', 'premissas'])
    const a = alertas(e).find((x) => x.id === 'compras')!
    expect(a.status).toBe('alerta')
    expect(a.valor).toBe(800)
    expect(a.estimativa).toBe(true)
  })
})

describe('importação de pedidos', () => {
  it('pedido com mais de 2 dias gera alerta crítico e derruba a confiança do que depende de vendas', () => {
    const e = { ...entradaDemo(HOJE), ultimoPedido: { data: '2026-03-01', fontes: ['pedidos'] } }
    const a = alertas(e).find((x) => x.id === 'vendas')!
    expect(a.status).toBe('alerta')
    expect(a.severidade).toBe('critica')
    expect(a.titulo).toBe('Importação de pedidos parada desde 01/03')
    expect(grauConfianca(e, ['canais']).grau).toBe('baixo')
    expect(grauConfianca(e, ['movimentos']).grau).toBe('alto')
    const ps = causaRaiz(e)
    expect(ps[0].id).toBe('vendas')
    expect(todasLacunas(e)[0].dado).toBe('Pedidos recentes')
  })
  it('até 2 dias está ok; sem consulta é não verificável', () => {
    const ok = alertas({ ...entradaDemo(HOJE), ultimoPedido: { data: '2026-03-08', fontes: ['pedidos'] } }).find((x) => x.id === 'vendas')!
    expect(ok.status).toBe('ok')
    expect(alertas(vazia()).find((x) => x.id === 'vendas')!.status).toBe('nao_verificavel')
  })
})

describe('confiança e causa raiz', () => {
  it('regra de confiança segue a cobertura', () => {
    const e = comFontes(vazia({ resumo: { fontes: [], saldos: [], saldoConsolidado: 1, aPagar: [], aReceber: [], lacunas: [] } }), ['resumo'])
    expect(grauConfianca(e, ['resumo']).grau).toBe('alto')
    expect(grauConfianca(e, ['resumo'], { estimativa: true }).grau).toBe('medio')
    expect(grauConfianca(e, ['resumo', 'canais']).grau).toBe('baixo')
  })
  it('causa raiz da demo traz problemas ordenados, com impacto só como estimativa', () => {
    const ps = causaRaiz(entradaDemo(HOJE))
    expect(ps.length).toBeGreaterThan(3)
    const ids = ps.map((p) => p.id)
    expect(ids).toEqual(expect.arrayContaining(['risco', 'taxas', 'repasses', 'retiradas', 'diferenca']))
    for (const p of ps) if (p.impacto) expect(p.impacto.descricao).toMatch(/^Estimativa/)
    const v = ps.map((p) => p.valor ?? -1)
    expect([...v].sort((a, b) => b - a)).toEqual(v)
  })
  it('sem dados não inventa problema e lista as lacunas', () => {
    expect(causaRaiz(vazia())).toEqual([])
    expect(todasLacunas(vazia()).length).toBeGreaterThanOrEqual(9)
  })
  it('histórico reconstrói o saldo para trás', () => {
    const e = comFontes(vazia({
      resumo: { fontes: [], saldos: [], saldoConsolidado: 100, aPagar: [], aReceber: [], lacunas: [] },
      movimentos: [mov(HOJE, 40, 'receita'), mov('2026-03-09', -10, 'custo_fixo')],
    }), ['resumo', 'movimentos'])
    const h = historicoCaixa(e, 3)!
    expect(h.map((x) => x.saldo)).toEqual([70, 60, 100])
  })
})

describe('dados de exemplo', () => {
  it('o saldo reconstruído da demonstração não fica negativo no passado', () => {
    const h = historicoCaixa(entradaDemo('2026-12-20'))!
    const min = Math.min(...h.map((x) => x.saldo))
    if (min < 0) console.log(h.map((x) => Math.round(x.saldo)).join(' '))
    expect(min).toBeGreaterThanOrEqual(0)
  })
})
