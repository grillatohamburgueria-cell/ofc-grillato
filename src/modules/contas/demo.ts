// DADOS DE EXEMPLO (inventados) para o modo demonstração. Não são números da Grillato.
// Datas relativas a hoje, para a tela sempre mostrar contas a vencer, vencidas e pagas.
import { CENARIO } from '../../domain/cenario-demo'
import { addDays, today } from '../../lib/format'
import { montarLinhaBancaria, montarLinhaConvenio } from './boleto'
import { somarMeses, type Conta, type Movimento } from './regras'

export type ContaBancaria = { id: string; nome: string; pessoal: boolean }
export type Fornecedor = { id: string; nome: string; cnpj: string | null }

export function demoDados(): { contas: Conta[]; extrato: Movimento[]; bancos: ContaBancaria[]; fornecedores: Fornecedor[] } {
  const h = today()
  const d = (n: number) => addDays(h, n)
  const [b1, b2] = CENARIO.contas
  const bancos: ContaBancaria[] = [
    { id: b1.id, nome: b1.nome, pessoal: false },
    { id: b2.id, nome: b2.nome, pessoal: false },
    { id: 'demo-c3', nome: 'Conta pessoal do sócio', pessoal: true },
  ]
  const fornecedores: Fornecedor[] = [
    { id: 'demo-f1', nome: 'Frigorífico Exemplo', cnpj: '00.000.000/0001-00' },
    { id: 'demo-f2', nome: 'Embalagens Modelo', cnpj: null },
    { id: 'demo-f3', nome: 'Distribuidora Fictícia de Bebidas', cnpj: null },
  ]
  let n = 0
  const c = (p: Partial<Conta>): Conta => ({
    id: `demo-cp${++n}`, descricao: 'Conta', fornecedor_id: null, fornecedor: null, categoria: null, valor: 0,
    data_vencimento: h, data_pagamento: null, conta_bancaria_id: null, forma_pagamento: 'Boleto', status: 'aberto',
    observacoes: null, linha_digitavel: null, origem: 'manual', extrato_id: null, pago_automaticamente: false, ...p,
  })
  const contas: Conta[] = [
    c({ descricao: 'Carne moída e blend', fornecedor_id: 'demo-f1', fornecedor: 'Frigorífico Exemplo', valor: 1380, data_vencimento: d(2), origem: 'linha_digitavel',
      linha_digitavel: montarLinhaBancaria('341', d(2), 1380, '1098765432101234567890123'), categoria: 'Insumos' }),
    c({ descricao: 'Energia', valor: 500, data_vencimento: d(5), origem: 'fixo', forma_pagamento: 'Débito automático', categoria: 'Custo fixo' }),
    c({ descricao: 'Embalagens (2/3)', fornecedor_id: 'demo-f2', fornecedor: 'Embalagens Modelo', valor: 420, data_vencimento: d(6), origem: 'manual' }),
    c({ descricao: 'Internet', valor: 120, data_vencimento: d(12), origem: 'fixo', forma_pagamento: 'Débito automático', categoria: 'Custo fixo' }),
    c({ descricao: 'Bebidas', fornecedor_id: 'demo-f3', fornecedor: 'Distribuidora Fictícia de Bebidas', valor: 860, data_vencimento: d(18), origem: 'boleto_pdf',
      linha_digitavel: montarLinhaBancaria('237', d(18), 860, '5555512345678901234567890') }),
    c({ descricao: 'Aluguel da loja', valor: 2200, data_vencimento: d(24), origem: 'fixo', categoria: 'Custo fixo' }),
    // Vencidas
    c({ descricao: 'Água', valor: 180, data_vencimento: d(-6), status: 'atrasado', origem: 'fixo', forma_pagamento: 'Boleto', categoria: 'Custo fixo',
      linha_digitavel: montarLinhaConvenio('2', '6', 180, '00071234567890123456789012345') }),
    c({ descricao: 'Parcela do empréstimo', valor: 950, data_vencimento: d(-9), status: 'atrasado', origem: 'fixo', categoria: 'Custo fixo' }),
    c({ descricao: 'Gás de cozinha', valor: 260, data_vencimento: d(-3), status: 'atrasado', origem: 'manual', forma_pagamento: 'Pix' }),
    // Cartão de crédito (compras parceladas)
    ...[1, 2, 3, 4, 5, 6].map((i) => c({
      descricao: `Chapa elétrica — parcela ${i}/6`, valor: 312.5, data_vencimento: somarMeses(addDays(h, -100), i - 1),
      forma_pagamento: 'cartao_credito', categoria: 'equipamento', origem: 'manual',
    })),
    // Pagas
    c({ descricao: 'Pão de hambúrguer', valor: 640, data_vencimento: d(-12), data_pagamento: d(-12), status: 'pago', origem: 'linha_digitavel', extrato_id: 'demo-e1', pago_automaticamente: true, conta_bancaria_id: b1.id }),
    c({ descricao: 'Contabilidade', valor: 450, data_vencimento: d(-15), data_pagamento: d(-14), status: 'pago', origem: 'fixo', conta_bancaria_id: b1.id }),
    c({ descricao: 'Sistema de pedidos', valor: 149.9, data_vencimento: d(-20), data_pagamento: d(-20), status: 'pago', origem: 'fixo', extrato_id: 'demo-e2', pago_automaticamente: true, conta_bancaria_id: b1.id }),
  ]
  for (const x of contas) if (x.status === 'aberto' && x.data_vencimento < h) x.status = 'atrasado'
  const extrato: Movimento[] = [
    { id: 'demo-e1', data: d(-12), descricao: 'PAGAMENTO DE BOLETO|PADARIA EXEMPLO', valor: -640, categoria_pluggy: 'Groceries', grupo: 'insumos', conta_bancaria_id: b1.id, conta: b1.nome },
    { id: 'demo-e2', data: d(-20), descricao: 'DEBITO AUTOMATICO|SISTEMA PEDIDOS', valor: -149.9, categoria_pluggy: 'Services', grupo: null, conta_bancaria_id: b1.id, conta: b1.nome },
    // Pagamento da água com valor diferente do previsto (sugestão por tema)
    { id: 'demo-e3', data: d(-5), descricao: 'PAGAMENTO CONTA|SANEAMENTO EXEMPLO', valor: -163.27, categoria_pluggy: 'Water', grupo: null, conta_bancaria_id: b1.id, conta: b1.nome },
    // Empréstimo pago pela conta pessoal (sugestão por valor)
    { id: 'demo-e4', data: d(-8), descricao: 'PAGAMENTO DE TITULO|BANCO EXEMPLO', valor: -950, categoria_pluggy: 'Loans and financing', grupo: 'divida', conta_bancaria_id: 'demo-c3', conta: 'Conta pessoal do sócio' },
    { id: 'demo-e5', data: d(-4), descricao: 'CARTAO DEBITO|ATACADO CENTRAL', valor: -935.4, categoria_pluggy: 'Groceries', grupo: 'insumos', conta_bancaria_id: b1.id, conta: b1.nome },
  ]
  return { contas, extrato, bancos, fornecedores }
}
