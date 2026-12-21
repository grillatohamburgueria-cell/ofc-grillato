// DADOS DE EXEMPLO (inventados) do módulo Compras, para o modo demonstração.
// Não são fornecedores, preços nem notas da Grillato. Os insumos usam os mesmos ids do exemplo do CMV.
import { addDays, today } from '../../lib/format'
import type { BaseCompras, Boleto, Depara, Fornecedor, HistPreco, InsumoC, ItemNota, NotaEntrada, Pedido, Recebimento } from './tipos'

export type DemoCompras = BaseCompras & { pedidos: Pedido[]; recebimentos: Recebimento[] }

export function criarDemoCompras(): DemoCompras {
  const h = today()
  const d = (n: number) => addDays(h, n)
  const f = (id: string, nome: string, p: Partial<Fornecedor> = {}): Fornecedor => ({ id, nome, cnpj: null, contato: null, telefone: null, email: null, endereco: null, observacoes: null, ativo: true, ...p })
  const fornecedores: Fornecedor[] = [
    f('demo-f1', 'Frigorífico Exemplo', { cnpj: '00000000000100', contato: 'Vendedor (exemplo)', telefone: '(00) 90000-0001' }),
    f('demo-f2', 'Embalagens Modelo', { telefone: '(00) 90000-0002' }),
    f('demo-f3', 'Distribuidora Fictícia de Bebidas'),
    f('demo-f4', 'Hortifrúti Modelo', { contato: 'Balcão (exemplo)', telefone: '(00) 90000-0004' }),
    f('demo-f5', 'Atacado Exemplo', { observacoes: 'Compra no balcão, paga no cartão (exemplo)' }),
  ]
  const ins = (id: string, nome: string, categoria: string, unidadeUso: string, unidadeCompra: string, fator: number, custo: number | null, estoqueAtual: number, estoqueMinimo: number | null, consumoDiario: number | null): InsumoC =>
    ({ id, nome, categoria, unidadeUso, unidadeCompra, fator, custo, estoqueAtual, estoqueMinimo, consumoDiario, fornecedorPrincipalId: null, ativo: true })
  const insumos: InsumoC[] = [
    ins('di-blend', 'Blend bovino (exemplo)', 'Carne', 'g', 'kg', 1000, 0.045, 3500, 5000, 1800),
    ins('di-bacon', 'Bacon em tiras (exemplo)', 'Carne', 'g', 'kg', 1000, 0.056, 800, 1000, 200),
    ins('di-pao', 'Pão brioche (exemplo)', 'Pão', 'un', 'pct', 12, 1.35, 40, 60, 35),
    ins('di-cheddar', 'Cheddar fatiado (exemplo)', 'Queijo', 'un', 'pct', 160, 0.45, 100, 160, 50),
    ins('di-alface', 'Alface americana (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.011, -200, 500, 80),
    ins('di-tomate', 'Tomate (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.0085, 2500, 1500, 150),
    ins('di-cebola', 'Cebola roxa (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.0065, 900, 1000, 60),
    ins('di-picles', 'Picles (exemplo)', 'Vegetal', 'g', 'kg', 1000, null, 300, null, null),
    ins('di-maionese', 'Maionese base (exemplo)', 'Molho', 'g', 'kg', 1000, 0.017, 2500, 2000, 300),
    ins('di-batata', 'Batata congelada (exemplo)', 'Vegetal', 'g', 'kg', 1000, 0.016, 9000, 5000, 1200),
    ins('di-oleo', 'Óleo de fritura (exemplo)', 'Tempero', 'ml', 'l', 1000, 0.0085, 6000, 9000, 900),
    ins('di-emb', 'Caixa de burger (exemplo)', 'Embalagem', 'un', 'cx', 100, 0.62, 60, 100, 30),
    ins('di-saco', 'Saco kraft (exemplo)', 'Embalagem', 'un', 'fd', 500, 0.34, 400, 200, 40),
    ins('di-refri', 'Refrigerante lata (exemplo)', 'Bebida', 'un', 'fd', 12, 3.1, 30, 24, 6),
  ]
  const nf = (id: string, fornecedorId: string, dias: number, valorTotal: number | null, status: string, origem = 'xml', p: Partial<NotaEntrada> = {}): NotaEntrada =>
    ({ id, chave: null, chaveGerada: origem === 'foto', fornecedorId, numero: id.replace('demo-nf', '10'), dataEmissao: d(dias), valorTotal, status, origem, criadaEm: `${d(dias)}T10:00:00`, confianca: origem === 'foto' ? 0.82 : 1, ...p })
  const notas: NotaEntrada[] = [
    nf('demo-nf1', 'demo-f1', -40, 536, 'commitada'),
    nf('demo-nf2', 'demo-f1', -12, 687, 'commitada'),
    nf('demo-nf3', 'demo-f1', -2, 1380, 'pendente'),
    nf('demo-nf4', 'demo-f5', -20, 420, 'commitada', 'nfce_qrcode'),
    nf('demo-nf5', 'demo-f4', -5, 84, 'pendente'),
    nf('demo-nf6', 'demo-f2', -25, 840, 'commitada'),
    nf('demo-nf7', 'demo-f3', -8, 196, 'commitada'),
    nf('demo-nf8', 'demo-f5', -1, 129, 'pendente', 'foto'),
  ]
  let n = 0
  const it = (nfId: string, descricao: string, unidade: string, quantidade: number, valorUnitario: number, insumoId: string | null, fator: number | null, statusMatch: string): ItemNota => ({
    id: `demo-it${++n}`, nfId, numItem: n, ean: null, descricao, unidade, quantidade, valorUnitario, valorTotal: Math.round(quantidade * valorUnitario * 100) / 100,
    insumoId, deparaId: null, fator, qtdConvertida: fator ? quantidade * fator : null, statusMatch,
  })
  const itens: ItemNota[] = [
    it('demo-nf1', 'BLEND BOVINO 150G CX KG', 'KG', 10, 38, 'di-blend', 1000, 'auto'),
    it('demo-nf1', 'BACON EM TIRAS KG', 'KG', 3, 52, 'di-bacon', 1000, 'auto'),
    it('demo-nf2', 'BLEND BOVINO 150G CX KG', 'KG', 12, 44, 'di-blend', 1000, 'auto'),
    it('demo-nf2', 'BACON EM TIRAS KG', 'KG', 3, 53, 'di-bacon', 1000, 'auto'),
    it('demo-nf3', 'BLEND BOVINO 150G CX KG', 'KG', 25, 46, 'di-blend', 1000, 'auto'),
    it('demo-nf3', 'BACON FATIADO DEFUMADO PCT 1KG', 'PCT', 4, 57.5, null, null, 'pendente'),
    it('demo-nf4', 'QUEIJO CHEDDAR FATIADO 160 FATIAS', 'PCT', 3, 72, 'di-cheddar', 160, 'ok'),
    it('demo-nf4', 'MAIONESE TRADICIONAL 3KG', 'BD', 1, 51, 'di-maionese', 3000, 'ok'),
    it('demo-nf4', 'OLEO DE SOJA 900ML', 'UN', 18, 8.5, 'di-oleo', 900, 'ok'),
    it('demo-nf5', 'ALFACE AMERICANA KG', 'KG', 2, 11, 'di-alface', 1000, 'auto'),
    it('demo-nf5', 'TOMATE ITALIANO KG', 'KG', 5, 8.5, 'di-tomate', 1000, 'auto'),
    it('demo-nf5', 'CEBOLA ROXA KG', 'KG', 3, 6.5, null, null, 'pendente'),
    it('demo-nf6', 'CAIXA HAMBURGUER KRAFT C/100', 'CX', 8, 62, 'di-emb', 100, 'ok'),
    it('demo-nf6', 'SACO KRAFT DELIVERY FD 500', 'FD', 2, 172, 'di-saco', 500, 'ok'),
    it('demo-nf7', 'REFRIGERANTE LATA 350ML FD C/12', 'FD', 5, 37.2, 'di-refri', 12, 'auto'),
    it('demo-nf7', 'GELO EM CUBOS 5KG', 'UN', 1, 10, null, null, 'ignorado'),
    it('demo-nf8', 'PAO BRIOCHE PCT C/12', 'PCT', 6, 16.2, null, null, 'pendente'),
    it('demo-nf8', 'MAIONESE TRADICIONAL BALDE 3KG', 'BD', 1, 31.8, null, null, 'pendente'),
  ]
  const depara: Depara[] = [
    { id: 'demo-dp1', fornecedorId: 'demo-f1', ean: null, descricaoNorm: 'BLEND BOVINO 150G CX KG', insumoId: 'di-blend', unidade: 'KG', fator: 1000 },
    { id: 'demo-dp2', fornecedorId: 'demo-f1', ean: null, descricaoNorm: 'BACON EM TIRAS KG', insumoId: 'di-bacon', unidade: 'KG', fator: 1000 },
  ]
  const b = (id: string, descricao: string, valor: number, dias: number, p: Partial<Boleto> = {}): Boleto =>
    ({ id, descricao, fornecedorId: null, nfEntradaId: null, valor, vencimento: d(dias), emissao: null, status: dias < 0 ? 'atrasado' : 'aberto', origem: 'manual', observacoes: null, ...p })
  const boletos: Boleto[] = [
    b('demo-cp1', 'Carne moída e blend', 1380, 2, { fornecedorId: 'demo-f1', origem: 'linha_digitavel' }),
    b('demo-cpx1', 'Boleto DDA', 687, -2, { origem: 'email_dda', observacoes: 'Beneficiário: FRIGORIFICO EXEMPLO LTDA', status: 'pago' }),
    b('demo-cp3', 'Embalagens (2/3)', 420, 6, { fornecedorId: 'demo-f2' }),
    b('demo-cpx2', 'Embalagens (1/3)', 420, -24, { fornecedorId: 'demo-f2', status: 'pago', nfEntradaId: 'demo-nf6' }),
    b('demo-cpx3', 'Boleto DDA', 84, 20, { origem: 'email_dda', observacoes: 'Beneficiário: HORTIFRUTI MODELO' }),
    b('demo-cp5', 'Bebidas', 860, 18, { fornecedorId: 'demo-f3', origem: 'boleto_pdf' }),
  ]
  const historico: HistPreco[] = [
    { id: 'demo-h1', insumoId: 'di-blend', precoAnterior: 0.036, precoNovo: 0.038, variacaoPct: 5.56, fonte: 'nota_fiscal', data: `${d(-40)}T12:00:00` },
    { id: 'demo-h2', insumoId: 'di-blend', precoAnterior: 0.038, precoNovo: 0.0415, variacaoPct: 9.2, fonte: 'nota_fiscal', data: `${d(-12)}T12:00:00` },
    { id: 'demo-h3', insumoId: 'di-saco', precoAnterior: 0.3, precoNovo: 0.344, variacaoPct: 14.67, fonte: 'Pedido de exemplo. ESTIMATIVA: 500 unidades no fardo', data: `${d(-25)}T12:00:00` },
  ]
  const pedidos: Pedido[] = [
    {
      id: 'demo-pc1', fornecedorId: 'demo-f4', status: 'enviado', dataPedido: d(-1), previsaoEntrega: h, observacoes: 'Entregar até 10h (exemplo)',
      enviadoEm: `${d(-1)}T18:00:00`, nfEntradaId: null, criadoEm: `${d(-1)}T17:50:00`,
      itens: [
        { id: 'demo-ipc1', insumoId: 'di-alface', descricao: 'Alface americana (exemplo)', quantidade: 2, unidade: 'kg', quantidadeUso: 2000, precoEstimado: 11, quantidadeRecebida: null },
        { id: 'demo-ipc2', insumoId: 'di-cebola', descricao: 'Cebola roxa (exemplo)', quantidade: 2, unidade: 'kg', quantidadeUso: 2000, precoEstimado: 6.5, quantidadeRecebida: null },
      ],
    },
    {
      id: 'demo-pc0', fornecedorId: 'demo-f1', status: 'recebido', dataPedido: d(-13), previsaoEntrega: d(-12), observacoes: null,
      enviadoEm: `${d(-13)}T15:00:00`, nfEntradaId: 'demo-nf2', criadoEm: `${d(-13)}T14:40:00`,
      itens: [
        { id: 'demo-ipc3', insumoId: 'di-blend', descricao: 'Blend bovino (exemplo)', quantidade: 12, unidade: 'kg', quantidadeUso: 12000, precoEstimado: 38, quantidadeRecebida: 12 },
        { id: 'demo-ipc4', insumoId: 'di-bacon', descricao: 'Bacon em tiras (exemplo)', quantidade: 3, unidade: 'kg', quantidadeUso: 3000, precoEstimado: 52, quantidadeRecebida: 3 },
      ],
    },
  ]
  const recebimentos: Recebimento[] = [
    {
      id: 'demo-rc0', pedidoId: 'demo-pc0', nfEntradaId: 'demo-nf2', recebidoPor: 'Cozinheiro (exemplo)', recebidoEm: `${d(-12)}T09:40:00`, status: 'ok', observacoes: null,
      itens: [
        { itemPedidoId: 'demo-ipc3', nfItemId: null, insumoId: 'di-blend', descricao: 'Blend bovino (exemplo)', conservacao: 'refrigerado', quantidadeEsperada: 12, quantidadeRecebida: 12, unidade: 'kg', temperatura: 3, validade: d(-2), embalagemOk: true, divergencia: null },
        { itemPedidoId: 'demo-ipc4', nfItemId: null, insumoId: 'di-bacon', descricao: 'Bacon em tiras (exemplo)', conservacao: 'refrigerado', quantidadeEsperada: 3, quantidadeRecebida: 3, unidade: 'kg', temperatura: 4, validade: d(20), embalagemOk: true, divergencia: null },
      ],
    },
  ]
  return { demo: true, fornecedores, insumos, notas, itens, depara, boletos, historico, pedidos, recebimentos, fontes: ['dados de exemplo'] }
}
