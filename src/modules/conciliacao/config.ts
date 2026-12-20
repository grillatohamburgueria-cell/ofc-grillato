// Premissas EDITÁVEIS de recebimento usadas pela conciliação.
// Enquanto não houver extrato/relatório de repasse importado, o "previsto" é
// calculado a partir dos pedidos com estas regras. Ajuste aqui se o contrato
// com a plataforma ou a maquininha for diferente.

export type ConfigRecebimento = {
  ifood: {
    /** Dia da semana em que o iFood paga o repasse (0 = domingo, 3 = quarta). */
    diaPagamento: number
    /** Quantas semanas depois do fechamento (domingo) cai o pagamento. 1 = na semana seguinte. */
    semanasAposFechamento: number
    /** Base da comissão: valor dos itens (sem entrega) ou itens menos descontos. */
    baseComissao: 'itens' | 'itens_menos_desconto'
  }
  /** Dias corridos até cair na conta o cartão passado na entrega (maquininha própria). */
  cartaoDias: number
  /** Dias corridos até cair na conta o pagamento online do Anota Aí (Pix/cartão pelo link). */
  onlineAnotaaiDias: number
  /** Diferença aceita entre previsto e recebido para considerar "ok" (R$ e fração do previsto; vale o maior). */
  tolerancia: { reais: number; fracao: number }
  /** Agrupa o gráfico por semana quando o período passar deste número de dias. */
  diasParaAgruparSemana: number
}

export const CONFIG_RECEBIMENTO: ConfigRecebimento = {
  ifood: {
    // Regra adotada: vendas de segunda a domingo formam uma semana de repasse;
    // o iFood paga na quarta-feira da semana seguinte ao fechamento.
    diaPagamento: 3,
    semanasAposFechamento: 1,
    baseComissao: 'itens',
  },
  cartaoDias: 1,
  onlineAnotaaiDias: 1,
  tolerancia: { reais: 1, fracao: 0.005 },
  diasParaAgruparSemana: 45,
}

/** Texto que a tela mostra para explicar a regra em uso. */
export function descreverRegra(c: ConfigRecebimento = CONFIG_RECEBIMENTO): string[] {
  const dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
  return [
    `iFood: vendas pagas online de segunda a domingo formam uma semana; o repasse cai na ${dias[c.ifood.diaPagamento]}-feira ${c.ifood.semanasAposFechamento === 1 ? 'da semana seguinte' : `${c.ifood.semanasAposFechamento} semanas depois`}. Comissão e taxa online (premissas do plano) e a taxa de serviço paga pelo cliente são descontadas desse repasse, inclusive as de pedidos pagos na entrega.`,
    `Cartão na entrega (maquininha): cai em ${c.cartaoDias} dia(s) corrido(s), descontada a taxa de cartão do plano.`,
    `Online do Anota Aí (Pix/cartão pelo link): cai em ${c.onlineAnotaaiDias} dia(s) corrido(s), descontada a taxa de cartão do plano.`,
    'Dinheiro: entra no caixa da loja no dia do pedido (não passa por repasse).',
  ]
}
