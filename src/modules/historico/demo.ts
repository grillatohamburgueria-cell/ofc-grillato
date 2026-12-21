// DADOS DE EXEMPLO (inventados) para o modo demonstração. Não são registros da Grillato.
// Pessoas, fornecedores e valores fictícios; datas relativas a agora.
import type { Evento } from './frases'

export function demoEventos(): Evento[] {
  const agora = Date.now()
  const h = (horas: number) => new Date(agora - horas * 3600_000).toISOString()
  const dia = (n: number) => new Date(agora + n * 86400_000).toISOString().slice(0, 10)
  const ana = { ator: 'demo-u1', ator_papel: 'admin', ator_email: 'ana.exemplo@exemplo.com', ator_nome: null }
  const beto = { ator: 'demo-u2', ator_papel: 'admin', ator_email: 'beto@exemplo.com', ator_nome: 'Beto Fictício' }
  const sistema = { ator: null, ator_papel: 'postgres', ator_email: null, ator_nome: null }
  const servico = { ator: null, ator_papel: 'service_role', ator_email: null, ator_nome: null }
  let id = 1000
  const ev = (p: Partial<Evento>): Evento => ({
    id: id--, criado_em: h(1), ...sistema, origem: 'app', acao: 'UPDATE', alvo: null, alvo_id: null, qtd: 1, detalhe: null, ...p,
  })
  return [
    ev({ ...ana, criado_em: h(0.3), alvo: 'contas_a_pagar', alvo_id: 'demo-cp1',
      detalhe: { tx: '901', rota: '/contas_a_pagar', ref: { descricao: 'Laticínios Serra Azul', valor: 364.68, forma_pagamento: 'Boleto', data_vencimento: dia(0), status: 'pago' },
        mudou: { status: { de: 'aberto', para: 'pago' }, data_pagamento: { de: null, para: dia(0) }, conta_bancaria_id: { de: null, para: '00000000-0000-4000-8000-00000000c001' } } } }),
    ev({ ...ana, criado_em: h(0.8), alvo: 'contas_a_pagar', alvo_id: 'demo-cp3',
      detalhe: { tx: '900', ref: { descricao: 'Embalagens (2/3)', valor: 420, forma_pagamento: 'Boleto' },
        mudou: { valor: { de: 400, para: 420 }, data_vencimento: { de: dia(4), para: dia(6) } } } }),
    ev({ ...servico, origem: 'sincronizacao_banco', criado_em: h(2), acao: 'INSERT', alvo: 'extrato_bancario', qtd: 37,
      detalhe: { tx: '880', rota: '/extrato_bancario', lote: true, ids: [], amostra: [
        { id: 'demo-e1', linha: { data: dia(-1), descricao: 'PIX RECEBIDO CLIENTE EXEMPLO', valor: 58.9, tipo: 'CREDIT' }, ref: { data: dia(-1), descricao: 'PIX RECEBIDO CLIENTE EXEMPLO', valor: 58.9 } },
        { id: 'demo-e2', linha: { data: dia(-1), descricao: 'PAGAMENTO BOLETO EMBALAGENS MODELO', valor: -420, tipo: 'DEBIT' }, ref: { data: dia(-1), descricao: 'PAGAMENTO BOLETO EMBALAGENS MODELO', valor: -420 } },
      ] } }),
    ...['Aluguel da loja', 'Internet', 'Energia'].map((d, i) => ev({ origem: 'rotina:contas_diario', criado_em: h(3), acao: 'INSERT', alvo: 'contas_a_pagar', alvo_id: `demo-fx${i}`,
      detalhe: { tx: '870', linha: { descricao: d, valor: [2200, 120, 500][i], data_vencimento: dia(20 + i), status: 'aberto', origem: 'fixo', forma_pagamento: 'Débito automático' },
        ref: { descricao: d, valor: [2200, 120, 500][i], status: 'aberto' } } })),
    ev({ origem: 'rotina:contas_diario', criado_em: h(3), alvo: 'contas_a_pagar', alvo_id: 'demo-cp9',
      detalhe: { tx: '871', ref: { descricao: 'Gás', valor: 310, forma_pagamento: 'Boleto' }, mudou: { status: { de: 'aberto', para: 'atrasado' } } } }),
    ev({ ...beto, criado_em: h(5), alvo: 'extrato_bancario', qtd: 42,
      detalhe: { tx: '860', lote: true, campos: ['categoria', 'grupo'], ids: [], amostra: [
        { id: 'demo-e9', ref: { descricao: 'COMPRA CARTAO MERCADO EXEMPLO', valor: -89.9 }, mudou: { categoria: { de: null, para: 'Insumos' }, grupo: { de: null, para: 'custo_variavel' } } },
      ] } }),
    ev({ ...beto, criado_em: h(6), acao: 'INSERT', alvo: 'regras_extrato', alvo_id: 'demo-r1',
      detalhe: { tx: '850', linha: { padrao: 'MERCADO EXEMPLO', sentido: 'saida', grupo: 'custo_variavel', categoria: 'Insumos' }, ref: { padrao: 'MERCADO EXEMPLO', categoria: 'Insumos' } } }),
    ev({ ...beto, criado_em: h(20), alvo: 'colaboradores', alvo_id: 'demo-col1',
      detalhe: { tx: '800', ref: { nome: 'Carla Exemplo', funcao: 'Chapeira' }, mudou: { valor_diaria: { de: 100, para: 110 }, chave_pix: { de: '(oculto)', para: '(oculto)' } } } }),
    ev({ ...ana, criado_em: h(26), alvo: 'produtos', alvo_id: 'demo-p1',
      detalhe: { tx: '780', ref: { nome: 'Burger da Casa' }, mudou: { preco_ifood: { de: 36.9, para: 39.9 }, preco_direto: { de: 32.9, para: 34.9 } } } }),
    ev({ origem: 'importacao_anotaai', ator_papel: 'service_role', criado_em: h(30), acao: 'INSERT', alvo: 'produtos', alvo_id: 'demo-p7',
      detalhe: { tx: '760', rota: '/anotaai_eventos', automatico: true, linha: { nome: 'Combo Exemplo Duplo', preco_venda: 44.9, ativo: true, descricao: 'Criado automaticamente pela importação do Anota Aí. Revisar ficha técnica e custo.' }, ref: { nome: 'Combo Exemplo Duplo' } } }),
    ev({ ...ana, criado_em: h(48), acao: 'INSERT', alvo: 'movimentacoes_estoque', alvo_id: 'demo-m1',
      detalhe: { tx: '700', linha: { tipo: 'ajuste', quantidade: 2, referencia_tipo: 'ajuste_inventario', observacao: 'Contagem de sábado' }, ref: { tipo: 'ajuste', quantidade: 2, insumo: 'Pão brioche' } } }),
    ev({ ...beto, criado_em: h(50), acao: 'DELETE', alvo: 'contas_a_pagar', alvo_id: 'demo-cp44',
      detalhe: { tx: '690', linha: { descricao: 'Conta duplicada', valor: 120, data_vencimento: dia(-2), status: 'aberto', forma_pagamento: 'Pix' }, ref: { descricao: 'Conta duplicada', valor: 120 } } }),
    ev({ ...servico, origem: 'servidor', criado_em: h(70), acao: 'INSERT', alvo: 'contas_a_pagar', alvo_id: 'demo-cp50',
      detalhe: { tx: '650', rota: '/rpc/fn_registrar_boleto_dda', linha: { descricao: 'Distribuidora Fictícia de Bebidas', valor: 860, data_vencimento: dia(18), origem: 'dda_email', forma_pagamento: 'Boleto', linha_digitavel: '23790.00000 00000.000000 00000.000000 0 00000000086000' }, ref: { descricao: 'Distribuidora Fictícia de Bebidas', valor: 860, forma_pagamento: 'Boleto' } } }),
    ev({ ...ana, criado_em: h(72), acao: 'LOGIN', alvo: 'auth.users', origem: 'auth', alvo_id: 'demo-u1', detalhe: null }),
  ]
}

export const DEMO_USUARIOS = [
  { ator: 'demo-u1', nome: null, email: 'ana.exemplo@exemplo.com' },
  { ator: 'demo-u2', nome: 'Beto Fictício', email: 'beto@exemplo.com' },
]
