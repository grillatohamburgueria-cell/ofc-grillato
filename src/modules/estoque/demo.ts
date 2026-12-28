// DADOS DE EXEMPLO do módulo Estoque (modo demonstração). Inventados: não são saldos, custos
// nem perdas da Grillato. Usam os insumos, produtos e fichas de exemplo do módulo CMV para o
// cenário ser o mesmo nas duas telas. Tudo é gerado de forma determinística a partir de hoje.
import { addDays, today } from '../../lib/format'
import { criarDemoCmv } from '../cmv/demo'
import { explodirProduto } from './regras'
import type { Categoria, Contagem, ItemContagem, ItemEstoque, LinhaFicha, Movimento, Perda, Producao, ProdutoSimples, SubReceita } from './tipos'

export type DemoEstoque = {
  itens: ItemEstoque[]
  categorias: Categoria[]
  movimentos: Movimento[]
  contagens: Contagem[]
  itensContagem: Map<string, ItemContagem[]>
  perdas: Perda[]
  produtos: ProdutoSimples[]
  fichas: LinhaFicha[]
  subReceitas: SubReceita[]
  producoes: Producao[]
}

// Desperdício "escondido" de exemplo (o que some além da ficha): mostra a diferença real x teórico.
const EXCESSO: Record<string, number> = { 'di-blend': 0.07, 'di-cheddar': 0.04, 'di-batata': 0.05, 'di-oleo': 0.12 }
const MINIMO_DIAS = 6 // estoque mínimo de exemplo ≈ 6 dias de consumo

export function criarDemoEstoque(): DemoEstoque {
  const cmv = criarDemoCmv()
  const hoje = today()
  const extras: ItemEstoque[] = [
    { id: 'de-bbq', nome: 'Molho barbecue (exemplo)', categoriaId: 'dc-molho', categoria: 'Molho', unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.028, saldo: 3, minimo: 0 },
    { id: 'de-guardanapo', nome: 'Guardanapo (exemplo)', categoriaId: 'dc-embalagem', categoria: 'Embalagem', unidadeUso: 'un', unidadeCompra: 'pct', fator: 500, custoUso: 0.02, saldo: 4, minimo: 1 },
    // Produção de sub-receita em lote (molho pronto + seus insumos de entrada).
    { id: 'de-sweetchilli', nome: 'Sweet chilli (exemplo)', categoriaId: 'dc-molho', categoria: 'Molho', unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.03, saldo: 5, minimo: 1 },
    { id: 'de-catchup', nome: 'Catchup (exemplo)', categoriaId: 'dc-molho', categoria: 'Molho', unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.012, saldo: 4, minimo: 1 },
    { id: 'de-molho-vermelho', nome: 'Molho vermelho pronto (exemplo)', categoriaId: 'dc-molho', categoria: 'Molho', unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custoUso: 0.02, saldo: 1.2, minimo: 0 },
  ]
  const catId = (nome: string) => `dc-${nome.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}`
  const itens: ItemEstoque[] = [
    ...cmv.insumos.map((i) => ({
      id: i.id, nome: i.nome, categoriaId: i.categoria ? catId(i.categoria) : null, categoria: i.categoria,
      unidadeUso: i.unidadeUso, unidadeCompra: i.unidadeCompra ?? i.unidadeUso, fator: i.fator, custoUso: i.custo,
      saldo: 0, minimo: 0,
    })),
    ...extras,
  ]
  const categorias = [...new Map(itens.filter((i) => i.categoriaId).map((i) => [i.categoriaId!, { id: i.categoriaId!, nome: i.categoria! }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome))
  const fichas: LinhaFicha[] = cmv.fichas.map((f) => ({ produtoId: f.produtoId, insumoId: f.insumoId, componenteId: f.componenteId, quantidade: f.quantidade }))
  const porId = new Map(itens.map((i) => [i.id, i]))
  const fator = (id: string) => porId.get(id)?.fator ?? 1
  const custo = (id: string) => porId.get(id)?.custoUso ?? null

  // Vendas por dia (terça a sábado), 120 dias para trás.
  const base: [string, number][] = [['dp-smash', 6], ['dp-duplo', 4], ['dp-casa', 3], ['dp-bacon', 3], ['dp-batata', 5], ['dp-refri', 4]]
  const consumoDia = (i: number) => {
    const data = addDays(hoje, -i)
    const dia = new Date(`${data}T12:00:00`).getDay()
    const total = new Map<string, number>()
    if (dia === 0 || dia === 1) return { data, total }
    const pico = dia === 5 || dia === 6 ? 2 : 1
    for (const [p, q] of base) {
      const n = Math.max(0, q * pico + (((i * 7 + p.length * 3) % 5) - 2))
      for (const [ins, qtd] of explodirProduto(p, n, fichas).insumos) total.set(ins, (total.get(ins) ?? 0) + qtd)
    }
    return { data, total }
  }
  const dias = Array.from({ length: 120 }, (_, k) => consumoDia(120 - k)) // do mais antigo para ontem
  const mediaUso = new Map<string, number>()
  for (const d of dias.slice(-28)) for (const [k, v] of d.total) mediaUso.set(k, (mediaUso.get(k) ?? 0) + v / 28)

  // Simulação: saldo do sistema (só baixa pela ficha) e estoque real (baixa a ficha + desperdício escondido).
  const sistema = new Map<string, number>()
  const real = new Map<string, number>()
  for (const i of itens) {
    const ini = i.id.startsWith('de-') ? i.saldo! : Math.ceil(((mediaUso.get(i.id) ?? 0) * 21) / fator(i.id))
    sistema.set(i.id, ini); real.set(i.id, ini)
  }
  const movimentos: Movimento[] = []
  const contagens: Contagem[] = []
  const itensContagem = new Map<string, ItemContagem[]>()
  const diasContagem = [70, 35, 3]
  const em = (data: string, h: string) => `${data}T${h}`

  dias.forEach(({ data, total }, k) => {
    const idx = 120 - k
    // Compra semanal (toda terça): completa o estoque real até ~14 dias de consumo, arredondado para a unidade de compra.
    if (new Date(`${data}T12:00:00`).getDay() === 2) {
      for (const i of itens) {
        const m = mediaUso.get(i.id) ?? 0
        if (!m) continue
        const q = Math.ceil((m * 14 * (1 + (EXCESSO[i.id] ?? 0.01))) / fator(i.id) - real.get(i.id)!)
        if (q <= 0) continue
        const c = custo(i.id)
        sistema.set(i.id, sistema.get(i.id)! + q); real.set(i.id, real.get(i.id)! + q)
        movimentos.push({ insumoId: i.id, tipo: 'entrada', quantidade: q, valor: c != null ? q * fator(i.id) * c : null, custoMomento: c, referenciaTipo: 'nf', em: em(data, '09:30:00') })
      }
    }
    for (const [ins, qtd] of total) {
      const c = custo(ins)
      sistema.set(ins, sistema.get(ins)! - qtd / fator(ins))
      real.set(ins, real.get(ins)! - (qtd * (1 + (EXCESSO[ins] ?? 0.01))) / fator(ins))
      movimentos.push({ insumoId: ins, tipo: 'saida_venda', quantidade: -qtd, valor: qtd * (c ?? 0), custoMomento: c ?? 0, referenciaTipo: 'venda', em: em(data, '21:00:00') })
    }
    // Contagens finalizadas (no fechamento, depois das vendas do dia).
    if (diasContagem.includes(idx)) {
      const id = `dcont-${idx}`
      const momento = em(data, '23:30:00')
      const its: ItemContagem[] = itens.map((i) => {
        const contado = Math.max(0, Math.round(real.get(i.id)! * 10) / 10)
        real.set(i.id, contado)
        return { insumoId: i.id, teorico: Math.round(sistema.get(i.id)! * 1000) / 1000, contado, fator: fator(i.id), custo: custo(i.id) ?? 0, contadoEm: momento, contadoPor: idx === 3 ? 'Ana (exemplo)' : 'Bruno (exemplo)' }
      })
      let div = 0, abs = 0
      for (const it of its) {
        const d = it.contado! - it.teorico
        if (Math.abs(d) < 1e-9) continue
        div++; abs += Math.abs(d * it.fator * it.custo)
        movimentos.push({ insumoId: it.insumoId, tipo: 'ajuste_inventario', quantidade: d, valor: it.custo > 0 ? d * it.fator * it.custo : null, custoMomento: it.custo, referenciaTipo: 'inventario', em: momento })
        sistema.set(it.insumoId, it.contado!)
      }
      itensContagem.set(id, its)
      contagens.push({
        id, tipo: 'GERAL', status: 'confirmada', descricao: 'Contagem geral (exemplo)', filtro: null,
        abertaEm: em(data, '23:00:00'), abertaPor: its[0].contadoPor, finalizadaEm: momento, finalizadaPor: its[0].contadoPor,
        justificativa: 'contagem', totalItens: its.length, itensContados: its.length, itensDivergentes: div, valorDivergencia: abs,
      })
    }
  })

  const perdas: Perda[] = [
    { dias: 2, tipoItem: 'produto' as const, item: 'dp-smash', q: 1, motivo: 'preparo' as const, obs: 'Ponto passou (exemplo)' },
    { dias: 5, tipoItem: 'insumo' as const, item: 'di-alface', q: 300, motivo: 'venceu' as const, obs: null },
    { dias: 9, tipoItem: 'produto' as const, item: 'dp-batata', q: 2, motivo: 'devolvido' as const, obs: 'Cliente reclamou de fria (exemplo)' },
    { dias: 12, tipoItem: 'insumo' as const, item: 'di-maionese', q: 500, motivo: 'caiu' as const, obs: null },
    { dias: 16, tipoItem: 'produto' as const, item: 'dp-duplo', q: 1, motivo: 'devolvido' as const, obs: null },
  ].map((p, n) => {
    const qtds = p.tipoItem === 'produto' ? explodirProduto(p.item, p.q, fichas).insumos : new Map([[p.item, p.q]])
    let valor = 0, sem = 0
    const quando = em(addDays(hoje, -p.dias), '15:20:00')
    for (const [ins, q] of qtds) {
      const c = custo(ins)
      if (c == null) sem++; else valor += q * c
      sistema.set(ins, sistema.get(ins)! - q / fator(ins))
      movimentos.push({ insumoId: ins, tipo: 'saida_perda', quantidade: -q, valor: c != null ? q * c : null, custoMomento: c ?? 0, referenciaTipo: 'perda', em: quando })
    }
    return {
      id: `dperda-${n}`, em: quando, tipoItem: p.tipoItem, insumoId: p.tipoItem === 'insumo' ? p.item : null, produtoId: p.tipoItem === 'produto' ? p.item : null,
      quantidade: p.q, unidade: p.tipoItem === 'produto' ? 'un' : porId.get(p.item)?.unidadeUso ?? 'un', motivo: p.motivo, observacao: p.obs,
      registradoPor: n % 2 ? 'Bruno (exemplo)' : 'Ana (exemplo)', valor, itensSemCusto: sem, estornada: false,
    }
  })

  for (const i of itens) {
    i.saldo = Math.round(sistema.get(i.id)! * 1000) / 1000
    if (!i.id.startsWith('de-')) i.minimo = Math.ceil(((mediaUso.get(i.id) ?? 0) * MINIMO_DIAS) / fator(i.id))
  }
  // Para a tela mostrar casos: um item abaixo do mínimo e um com saldo negativo (baixa sem entrada lançada).
  const bacon = porId.get('di-bacon'); if (bacon) bacon.saldo = Math.max(0, Math.round((bacon.minimo! * 0.4) * 10) / 10)
  const refri = porId.get('di-refri'); if (refri) refri.saldo = -1

  // Produção de sub-receita em lote: receita do molho vermelho + duas produções de exemplo.
  const subReceitas: SubReceita[] = [
    {
      id: 'dsr-molho-vermelho', nome: 'Molho vermelho (exemplo)', insumoProduzidoId: 'de-molho-vermelho',
      rendimentoUso: 1500, ativo: true, observacao: 'Rende ~1,5 kg por lote (exemplo)',
      insumos: [
        { insumoId: 'de-sweetchilli', quantidadeUso: 500 },
        { insumoId: 'di-maionese', quantidadeUso: 500 },
        { insumoId: 'de-catchup', quantidadeUso: 500 },
      ],
    },
  ]
  const nomeIns = (id: string) => porId.get(id)?.nome ?? null
  const prod = (id: string, dias: number, lotes: number, realUso: number | null, quem: string): Producao => {
    const esperado = 1500 * lotes
    const creditado = realUso ?? esperado
    const custoTotal = Math.round(30 * lotes * 100) / 100
    return {
      id, em: em(addDays(hoje, -dias), '10:00:00'), subReceitaId: 'dsr-molho-vermelho', subReceitaNome: 'Molho vermelho (exemplo)',
      insumoProduzidoId: 'de-molho-vermelho', insumoProduzidoNome: nomeIns('de-molho-vermelho'), unidadeProduzido: 'g',
      lotes, rendimentoEsperadoUso: esperado, rendimentoRealUso: realUso, creditadoUso: creditado,
      custoTotal, custoUnitUso: Math.round((custoTotal / creditado) * 1e6) / 1e6, itens: 3, itensSemCusto: 0,
      responsavel: quem, observacao: null,
    }
  }
  const producoes: Producao[] = [
    prod('dprod-2', 2, 1, null, 'Bruno (exemplo)'),
    prod('dprod-1', 6, 2, 2900, 'Ana (exemplo)'),
  ]

  return {
    itens, categorias, movimentos: movimentos.sort((a, b) => a.em.localeCompare(b.em)),
    contagens: contagens.reverse(), itensContagem, perdas,
    produtos: cmv.produtos.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria })), fichas,
    subReceitas, producoes,
  }
}
