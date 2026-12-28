// Tipos do módulo Estoque.
//
// Unidades (convenção do banco, ver migração 20261221050000):
// - saldo, mínimo e contagem: UNIDADE DE COMPRA (kg, pct, cx...) — insumos.estoque_atual
// - custo: por UNIDADE DE USO (g, ml, un) — insumos.custo_unitario
// - fator: quantas unidades de uso cabem em 1 unidade de compra (1 kg = 1000 g)
// - movimentos de venda e perda: quantidade em UNIDADE DE USO

export type ItemEstoque = {
  id: string
  nome: string
  categoriaId: string | null
  categoria: string | null
  unidadeUso: string
  unidadeCompra: string
  /** null = fator não cadastrado (não dá para converter uso ↔ compra). */
  fator: number | null
  /** Custo por unidade de uso. null = sem custo (0 no banco conta como sem custo). */
  custoUso: number | null
  /** Saldo em unidade de compra. null = nunca informado. */
  saldo: number | null
  minimo: number | null
}

export type TipoMov =
  | 'entrada' | 'saida_venda' | 'saida_perda' | 'ajuste' | 'inventario' | 'ajuste_inventario'
  // Produção de sub-receita em lote (migração 20261228120000): consumo de insumos de entrada e
  // crédito do item produzido. Ficam de fora do CMV e do consumo médio (ver regras.ts).
  | 'saida_producao' | 'entrada_producao'

export type Movimento = {
  insumoId: string
  tipo: TipoMov
  /** Unidade depende do tipo (ver topo do arquivo). */
  quantidade: number
  /** R$ do movimento (null = sem valor no banco). */
  valor: number | null
  /** Custo unitário usado no momento (0/null = item estava sem custo). */
  custoMomento: number | null
  referenciaTipo: string | null
  em: string // ISO
}

export type Categoria = { id: string; nome: string }

export type BaseEstoque = {
  demo: boolean
  itens: ItemEstoque[]
  categorias: Categoria[]
  /** Movimentos desde `desde` (inclusive). */
  movimentos: Movimento[]
  desde: string
  fontes: string[]
}

// ───────────── Contagem ─────────────

export type StatusContagem = 'aberta' | 'conferencia' | 'confirmada' | 'cancelada'

export type Contagem = {
  id: string
  tipo: string // GERAL | CATEGORIA | ...
  status: StatusContagem
  descricao: string | null
  filtro: string | null
  abertaEm: string
  abertaPor: string | null
  finalizadaEm: string | null
  finalizadaPor: string | null
  justificativa: string | null
  totalItens: number
  itensContados: number
  itensDivergentes: number | null
  valorDivergencia: number | null
}

export type ItemContagem = {
  insumoId: string
  /** Saldo do sistema usado na comparação (unidade de compra). */
  teorico: number
  contado: number | null
  fator: number
  /** Custo por unidade de uso gravado na contagem (0 = sem custo). */
  custo: number
  contadoEm: string | null
  contadoPor: string | null
}

// ───────────── Perdas ─────────────

export type MotivoPerda = 'venceu' | 'preparo' | 'devolvido' | 'caiu' | 'outro'

export const MOTIVOS: { id: MotivoPerda; rotulo: string }[] = [
  { id: 'venceu', rotulo: 'Venceu / estragou' },
  { id: 'preparo', rotulo: 'Queimou / erro de preparo' },
  { id: 'devolvido', rotulo: 'Pedido devolvido ou refeito' },
  { id: 'caiu', rotulo: 'Caiu / derramou' },
  { id: 'outro', rotulo: 'Outro' },
]
export const rotuloMotivo = (m: string) => MOTIVOS.find((x) => x.id === m)?.rotulo ?? m

export type Perda = {
  id: string
  em: string
  tipoItem: 'insumo' | 'produto'
  insumoId: string | null
  produtoId: string | null
  quantidade: number
  unidade: string
  motivo: MotivoPerda
  observacao: string | null
  registradoPor: string | null
  /** Soma dos itens com custo. */
  valor: number | null
  itensSemCusto: number
  estornada: boolean
}

export type ProdutoSimples = { id: string; nome: string; categoria: string | null }
export type LinhaFicha = { produtoId: string; insumoId: string | null; componenteId: string | null; quantidade: number }

// ───────────── Produção de sub-receita em lote ─────────────

/** Um insumo de entrada da receita de lote (quantidade em unidade de USO, por 1 lote). */
export type InsumoLote = { insumoId: string; quantidadeUso: number }

/** Receita de lote: insumos de entrada → 1 insumo produzido, com rendimento por lote. */
export type SubReceita = {
  id: string
  nome: string
  /** Insumo do catálogo que representa o item produzido (ex.: "molho vermelho pronto"). */
  insumoProduzidoId: string
  /** Rendimento por 1 lote, em unidade de USO do insumo produzido (ex.: 1500 g). */
  rendimentoUso: number
  ativo: boolean
  observacao: string | null
  insumos: InsumoLote[]
}

/** Um lote de produção registrado. */
export type Producao = {
  id: string
  em: string
  subReceitaId: string
  subReceitaNome: string
  insumoProduzidoId: string
  insumoProduzidoNome: string | null
  /** Unidade de USO do insumo produzido (ex.: "g"). */
  unidadeProduzido: string
  lotes: number
  rendimentoEsperadoUso: number
  /** Rendimento real informado (null = usou o esperado). */
  rendimentoRealUso: number | null
  /** O que entrou no estoque (real, ou esperado se não informado). */
  creditadoUso: number
  /** Soma dos insumos com custo (null = algum insumo sem custo: valor incompleto). */
  custoTotal: number | null
  /** R$ por unidade de USO do item produzido neste lote (null = custo desconhecido). */
  custoUnitUso: number | null
  itens: number
  itensSemCusto: number
  responsavel: string | null
  observacao: string | null
}
