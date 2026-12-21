// Tipos do módulo Compras. Valor desconhecido é null, nunca 0.

export type Fornecedor = {
  id: string
  nome: string
  cnpj: string | null
  contato: string | null
  telefone: string | null
  email: string | null
  endereco: string | null
  observacoes: string | null
  ativo: boolean
}

export type InsumoC = {
  id: string
  nome: string
  categoria: string | null
  unidadeUso: string
  unidadeCompra: string | null
  /** Quantas unidades de uso cabem numa unidade de compra (1 kg = 1000 g). */
  fator: number | null
  /** Custo médio por unidade de uso (insumos.custo_unitario). null = sem custo. */
  custo: number | null
  /** Saldo no sistema, em unidade de uso. Pode ser negativo (contagem desatualizada). */
  estoqueAtual: number | null
  estoqueMinimo: number | null
  fornecedorPrincipalId: string | null
  /** Consumo médio por dia de venda (v_estoque_alerta), em unidade de uso. null = sem dado. */
  consumoDiario: number | null
  ativo: boolean
}

export type StatusNF = 'pendente' | 'commitada' | 'descartada' | 'equipamento' | string

export type NotaEntrada = {
  id: string
  chave: string | null
  chaveGerada: boolean
  fornecedorId: string | null
  numero: string | null
  dataEmissao: string | null
  valorTotal: number | null
  status: StatusNF
  origem: string | null
  criadaEm: string | null
  confianca: number | null
}

export type StatusMatch = 'auto' | 'auto_desc' | 'ok' | 'manual' | 'pendente' | 'ignorado' | string

export type ItemNota = {
  id: string
  nfId: string
  numItem: number | null
  ean: string | null
  descricao: string
  unidade: string | null
  quantidade: number | null
  valorUnitario: number | null
  valorTotal: number | null
  insumoId: string | null
  deparaId: string | null
  fator: number | null
  qtdConvertida: number | null
  statusMatch: StatusMatch
}

export type Depara = {
  id: string
  fornecedorId: string | null
  ean: string | null
  descricaoNorm: string | null
  insumoId: string | null
  unidade: string | null
  fator: number | null
}

/** Conta a pagar (boleto). */
export type Boleto = {
  id: string
  descricao: string
  fornecedorId: string | null
  nfEntradaId: string | null
  valor: number
  vencimento: string
  emissao: string | null
  status: 'aberto' | 'atrasado' | 'pago' | 'cancelado' | string
  origem: string | null
  observacoes: string | null
}

/** Registro de historico_precos (custo médio do insumo; não traz fornecedor). */
export type HistPreco = {
  id: string
  insumoId: string
  precoAnterior: number | null
  precoNovo: number | null
  variacaoPct: number | null
  fonte: string | null
  data: string
}

/** Uma compra de um insumo, tirada de um item de nota já ligado ao insumo. */
export type Compra = {
  insumoId: string
  fornecedorId: string | null
  nfId: string
  itemId: string
  data: string
  /** Preço por unidade de USO do insumo (ex.: R$/g). */
  precoUso: number
  quantidadeUso: number | null
  valorTotal: number | null
}

export type StatusPedido = 'rascunho' | 'enviado' | 'recebido_parcial' | 'recebido' | 'cancelado'

export type ItemPedido = {
  id: string
  insumoId: string | null
  descricao: string
  quantidade: number
  unidade: string | null
  /** Quantidade equivalente em unidade de uso (para conferir com o estoque). */
  quantidadeUso: number | null
  precoEstimado: number | null
  quantidadeRecebida: number | null
}

export type Pedido = {
  id: string
  fornecedorId: string | null
  status: StatusPedido
  dataPedido: string
  previsaoEntrega: string | null
  observacoes: string | null
  enviadoEm: string | null
  nfEntradaId: string | null
  criadoEm: string
  itens: ItemPedido[]
}

export type Conservacao = 'ambiente' | 'refrigerado' | 'congelado'

export type ItemRecebido = {
  itemPedidoId: string | null
  nfItemId: string | null
  insumoId: string | null
  descricao: string
  conservacao: Conservacao
  quantidadeEsperada: number | null
  quantidadeRecebida: number | null
  unidade: string | null
  temperatura: number | null
  validade: string | null
  embalagemOk: boolean
  divergencia: string | null
}

export type Recebimento = {
  id: string
  pedidoId: string | null
  nfEntradaId: string | null
  recebidoPor: string
  recebidoEm: string
  status: 'ok' | 'com_divergencia' | 'recusado'
  observacoes: string | null
  itens: ItemRecebido[]
}

export type BaseCompras = {
  demo: boolean
  fornecedores: Fornecedor[]
  insumos: InsumoC[]
  notas: NotaEntrada[]
  itens: ItemNota[]
  depara: Depara[]
  /** null = sem permissão para ler (operador) ou falhou. */
  boletos: Boleto[] | null
  historico: HistPreco[] | null
  fontes: string[]
}
