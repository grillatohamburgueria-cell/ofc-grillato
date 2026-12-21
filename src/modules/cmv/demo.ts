// DADOS DE EXEMPLO do módulo CMV (modo demonstração). Inventados: não são produtos,
// preços nem custos da Grillato. Servem só para mostrar as telas funcionando.
import type { BaseCmv, Insumo, LinhaFicha, Produto } from './tipos'

const ins = (id: string, nome: string, categoria: string, unidadeUso: string, unidadeCompra: string, fator: number, custo: number | null, extra: Partial<Insumo> = {}): Insumo => ({
  id, nome, categoria, unidadeUso, unidadeCompra, fator, custo,
  estimativa: false, fonteCusto: custo == null ? null : 'Nota de exemplo', atualizadoEm: '2026-12-10', atualizadoOrigem: 'historico', ativo: true, ...extra,
})

const prod = (id: string, nome: string, categoria: string, precoVenda: number, precoIfood: number | null, precoDireto: number | null = precoVenda): Produto => ({
  id, nome, categoria, precoVenda, precoDireto, precoIfood, ativo: true,
})

export function criarDemoCmv(): BaseCmv {
  const insumos: Insumo[] = [
    ins('di-blend', 'Blend bovino (exemplo)', 'Carne', 'g', 'kg', 1000, 0.042),
    ins('di-bacon', 'Bacon em tiras (exemplo)', 'Carne', 'g', 'kg', 1000, 0.058),
    ins('di-pao', 'Pão brioche (exemplo)', 'Pão', 'un', 'pct', 12, 1.35),
    ins('di-cheddar', 'Cheddar fatiado (exemplo)', 'Queijo', 'un', 'pct', 160, 0.48),
    ins('di-alface', 'Alface americana (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.012),
    ins('di-tomate', 'Tomate (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.009),
    ins('di-cebola', 'Cebola roxa (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.007),
    ins('di-picles', 'Picles (exemplo)', 'Vegetal', 'g', 'kg', 1000, null, { fonteCusto: null, atualizadoEm: '2026-11-02', atualizadoOrigem: 'cadastro' }),
    ins('di-maionese', 'Maionese base (exemplo)', 'Molho', 'g', 'kg', 1000, 0.018),
    ins('di-alho', 'Alho picado (exemplo)', 'Tempero', 'g', 'kg', 1000, 0.035),
    ins('di-batata', 'Batata congelada (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.016),
    ins('di-oleo', 'Óleo de fritura (exemplo)', 'Tempero', 'ml', 'l', 1000, 0.009),
    ins('di-sal', 'Sal (exemplo)', 'Tempero', 'g', 'kg', 1000, 0.003),
    ins('di-emb', 'Caixa de burger (exemplo)', 'Embalagem', 'un', 'cx', 100, 0.62),
    ins('di-saco', 'Saco kraft (exemplo)', 'Embalagem', 'un', 'fd', 500, 0.3, { estimativa: true, fonteCusto: 'Pedido de exemplo. ESTIMATIVA: 500 unidades no fardo' }),
    ins('di-refri', 'Refrigerante lata (exemplo)', 'Bebida', 'un', 'fd', 12, 3.1),
  ]
  const produtos: Produto[] = [
    prod('dp-smash', 'Smash clássico (exemplo)', 'Smash Burgers', 24.9, 29.9),
    prod('dp-duplo', 'Smash duplo (exemplo)', 'Smash Burgers', 31.9, 37.9),
    prod('dp-casa', 'Burger da casa (exemplo)', 'Burgers Alto', 36.9, 42.9),
    prod('dp-bacon', 'Cheddar bacon (exemplo)', 'Burgers Alto', 38.9, null, null),
    prod('dp-batata', 'Batata frita (exemplo)', 'Acompanhamentos', 14.9, 17.9),
    prod('dp-molho', 'Molho da casa 30 g (exemplo)', 'Acompanhamentos', 4.0, 5.0),
    prod('dp-refri', 'Refrigerante lata (exemplo)', 'Bebidas', 7.0, 8.5),
    prod('dp-milk', 'Milkshake (exemplo)', 'Bebidas', 18.9, 22.9),
  ]
  let n = 0
  const l = (produtoId: string, item: string, quantidade: number, componente = false): LinhaFicha => ({
    id: `df-${++n}`, produtoId, insumoId: componente ? null : item, componenteId: componente ? item : null, quantidade,
  })
  const fichas: LinhaFicha[] = [
    // Molho da casa: componente usado por outros produtos (30 g por porção)
    l('dp-molho', 'di-maionese', 27), l('dp-molho', 'di-alho', 2), l('dp-molho', 'di-sal', 1),
    l('dp-smash', 'di-pao', 1), l('dp-smash', 'di-blend', 90), l('dp-smash', 'di-cheddar', 1), l('dp-smash', 'dp-molho', 0.5, true), l('dp-smash', 'di-emb', 1), l('dp-smash', 'di-saco', 1),
    l('dp-duplo', 'di-pao', 1), l('dp-duplo', 'di-blend', 180), l('dp-duplo', 'di-cheddar', 2), l('dp-duplo', 'dp-molho', 0.5, true), l('dp-duplo', 'di-picles', 10), l('dp-duplo', 'di-emb', 1), l('dp-duplo', 'di-saco', 1),
    l('dp-casa', 'di-pao', 1), l('dp-casa', 'di-blend', 160), l('dp-casa', 'di-cheddar', 1), l('dp-casa', 'di-alface', 15), l('dp-casa', 'di-tomate', 25), l('dp-casa', 'di-cebola', 10), l('dp-casa', 'dp-molho', 1, true), l('dp-casa', 'di-emb', 1), l('dp-casa', 'di-saco', 1),
    l('dp-bacon', 'di-pao', 1), l('dp-bacon', 'di-blend', 160), l('dp-bacon', 'di-cheddar', 2), l('dp-bacon', 'di-bacon', 40), l('dp-bacon', 'di-emb', 1), l('dp-bacon', 'di-saco', 1),
    l('dp-batata', 'di-batata', 200), l('dp-batata', 'di-oleo', 15), l('dp-batata', 'di-sal', 2), l('dp-batata', 'di-saco', 1),
    l('dp-refri', 'di-refri', 1),
  ]
  const premissas = {
    taxa_ifood: 0.2, comissao_ifood: 0.12, taxa_online_ifood: 0.032, promocoes_ifood: 0.05, anuncios_ifood: 0.04,
    taxa_direto: 0.015, taxa_cartao_direto: 0.03, impostos_venda: 0.06, embalagem_direta: 0, embalagem_delivery: 0.5,
    meta_cmv: 0.32, meta_mc_direto: 0.5, meta_mc_ifood: 0.3,
  }
  return {
    demo: true, produtos, insumos, fichas,
    versoes: [
      { produtoId: 'dp-smash', numero: 3, publicadaEm: '2026-12-01T15:00:00', motivo: 'Exemplo: troca de fornecedor do pão' },
      { produtoId: 'dp-casa', numero: 1, publicadaEm: '2026-11-20T10:00:00', motivo: 'Exemplo: ficha inicial' },
    ],
    premissas, desatualizadas: new Set(['dp-bacon']), historicoLido: true,
    fontes: ['dados de exemplo'],
  }
}
