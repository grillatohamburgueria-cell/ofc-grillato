// Tipos do módulo CMV e cardápio.

export type Insumo = {
  id: string
  nome: string
  categoria: string | null
  unidadeUso: string // g, ml, un
  unidadeCompra: string | null
  /** Quantas unidades de uso cabem numa unidade de compra (ex.: 1 kg = 1000 g). */
  fator: number | null
  /** Custo por unidade de USO. null = sem custo cadastrado (0 no banco também conta como sem custo). */
  custo: number | null
  /** O último preço registrado foi marcado como ESTIMATIVA (texto da fonte em historico_precos). */
  estimativa: boolean
  /** Texto da fonte do último preço (nota, recibo...). null = não há registro de onde veio. */
  fonteCusto: string | null
  /** Data do último preço registrado (historico_precos) ou, sem histórico, da última alteração do cadastro. */
  atualizadoEm: string | null
  atualizadoOrigem: 'historico' | 'cadastro' | null
  ativo: boolean
}

export type Produto = {
  id: string
  nome: string
  categoria: string | null
  /** Preço base do cardápio (produtos.preco_venda). */
  precoVenda: number | null
  precoDireto: number | null
  precoIfood: number | null
  ativo: boolean
}

/** Uma linha da ficha técnica: ou um insumo, ou outro produto usado como componente (ex.: molho da casa). */
export type LinhaFicha = {
  id: string
  produtoId: string
  insumoId: string | null
  componenteId: string | null
  quantidade: number
}

export type VersaoFicha = {
  produtoId: string
  numero: number
  publicadaEm: string | null
  motivo: string | null
}

/** Premissas do plano (plano_premissas): chave → valor. Chave ausente = não cadastrada. */
export type Premissas = Record<string, number | null>

export type BaseCmv = {
  demo: boolean
  produtos: Produto[]
  insumos: Insumo[]
  fichas: LinhaFicha[]
  versoes: VersaoFicha[]
  premissas: Premissas
  /** Produtos cuja ficha mudou depois da última versão publicada (v_fichas_desatualizadas). */
  desatualizadas: Set<string>
  /** false quando o usuário não pode ler historico_precos (operador): sem como saber o que é estimativa. */
  historicoLido: boolean
  fontes: string[]
}
