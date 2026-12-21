import { describe, expect, it } from 'vitest'
import {
  alertaAlta, boletosDoFornecedor, chaveValida, comprasDosItens, conservacaoPorCategoria, converter, fatorSugerido, fornecedorUsual,
  maisBaratoRecente, nomeParecido, normalizar, precoPorUso, problemasDoItem, statusAposRecebimento, sugerirBoletos, sugerirCompra,
  temperaturaOk, textoPedido, totalPorMes, unidadePadrao,
} from './regras'
import type { Boleto, Compra, Fornecedor, InsumoC, ItemNota, NotaEntrada } from './tipos'

const insumo = (p: Partial<InsumoC> = {}): InsumoC => ({
  id: 'i1', nome: 'Blend', categoria: 'Carne', unidadeUso: 'g', unidadeCompra: 'kg', fator: 1000, custo: 0.04,
  estoqueAtual: 1000, estoqueMinimo: 2000, fornecedorPrincipalId: null, consumoDiario: null, ativo: true, ...p,
})
const nota = (p: Partial<NotaEntrada> = {}): NotaEntrada => ({
  id: 'n1', chave: null, chaveGerada: false, fornecedorId: 'f1', numero: '1', dataEmissao: '2026-12-01', valorTotal: 1000,
  status: 'pendente', origem: 'xml', criadaEm: null, confianca: 1, ...p,
})
const item = (p: Partial<ItemNota> = {}): ItemNota => ({
  id: 'it1', nfId: 'n1', numItem: 1, ean: null, descricao: 'CARNE', unidade: 'KG', quantidade: 10, valorUnitario: 40, valorTotal: 400,
  insumoId: 'i1', deparaId: null, fator: 1000, qtdConvertida: 10000, statusMatch: 'ok', ...p,
})
const compra = (p: Partial<Compra>): Compra => ({ insumoId: 'i1', fornecedorId: 'f1', nfId: 'n1', itemId: 'x', data: '2026-12-01', precoUso: 0.04, quantidadeUso: 1000, valorTotal: 40, ...p })
const boleto = (p: Partial<Boleto> = {}): Boleto => ({
  id: 'b1', descricao: 'Boleto', fornecedorId: null, nfEntradaId: null, valor: 1000, vencimento: '2026-12-20', emissao: null,
  status: 'aberto', origem: 'email_dda', observacoes: null, ...p,
})
const forn = (p: Partial<Fornecedor> = {}): Fornecedor => ({ id: 'f1', nome: 'Frigorífico Boa Carne Ltda', cnpj: null, contato: null, telefone: null, email: null, endereco: null, observacoes: null, ativo: true, ...p })

describe('unidades e conversão', () => {
  it('normaliza como o f_norm do banco', () => {
    expect(normalizar('  Pão   de  Hambúrguer ')).toBe('PAO DE HAMBURGUER')
  })
  it('padroniza unidades da nota', () => {
    expect(unidadePadrao('KG')).toBe('kg')
    expect(unidadePadrao('UN1')).toBe('un')
    expect(unidadePadrao('Pct')).toBe('pct')
    expect(unidadePadrao(null)).toBeNull()
  })
  it('sugere o fator de conversão', () => {
    expect(fatorSugerido('KG', insumo())).toBe(1000) // kg → g (cadastro)
    expect(fatorSugerido('KG', insumo({ unidadeCompra: 'cx', fator: 12 }))).toBe(1000) // conversão fixa
    expect(fatorSugerido('CX', insumo({ unidadeUso: 'un', unidadeCompra: 'cx', fator: 100 }))).toBe(100)
    expect(fatorSugerido('UN', insumo({ unidadeUso: 'un' }))).toBe(1)
    expect(fatorSugerido('L', insumo({ unidadeUso: 'ml', unidadeCompra: 'fr', fator: 900 }))).toBe(1000)
    expect(fatorSugerido('CX', insumo({ unidadeUso: 'un', unidadeCompra: 'pct', fator: 12 }))).toBeNull() // ninguém sabe quantas por caixa
    expect(fatorSugerido(null, insumo())).toBeNull()
  })
  it('converte quantidade e calcula preço por unidade de uso', () => {
    expect(converter(2.5, 1000)).toBe(2500)
    expect(converter(2, null)).toBeNull()
    expect(converter(2, 0)).toBeNull()
    expect(precoPorUso(item())).toBeCloseTo(0.04)
    // sem quantidade convertida: usa quantidade × fator
    expect(precoPorUso(item({ qtdConvertida: null }))).toBeCloseTo(0.04)
    // sem total: valor unitário ÷ fator
    expect(precoPorUso(item({ valorTotal: null, qtdConvertida: null }))).toBeCloseTo(0.04)
    expect(precoPorUso(item({ valorTotal: null, valorUnitario: null }))).toBeNull()
  })
})

describe('preços', () => {
  it('monta compras só com itens ligados e notas válidas', () => {
    const c = comprasDosItens(
      [nota(), nota({ id: 'n2', status: 'descartada' })],
      [item(), item({ id: 'it2', insumoId: null }), item({ id: 'it3', statusMatch: 'ignorado' }), item({ id: 'it4', nfId: 'n2' })],
    )
    expect(c.map((x) => x.itemId)).toEqual(['it1'])
    expect(c[0].precoUso).toBeCloseTo(0.04)
  })
  it('alerta quando a última compra subiu mais que o limite', () => {
    const cs = [compra({ nfId: 'a', data: '2026-11-01', precoUso: 0.04 }), compra({ nfId: 'b', data: '2026-12-01', precoUso: 0.046 })]
    const a = alertaAlta(cs, 0.1)
    expect(a?.variacao).toBeCloseTo(0.15)
    expect(alertaAlta(cs, 0.2)).toBeNull()
    expect(alertaAlta([cs[0]], 0.1)).toBeNull() // só uma compra: nada a comparar
  })
  it('itens repetidos na mesma nota viram média ponderada', () => {
    const cs = [
      compra({ nfId: 'a', data: '2026-11-01', precoUso: 1 }),
      compra({ nfId: 'b', data: '2026-12-01', precoUso: 1, quantidadeUso: 1000 }),
      compra({ nfId: 'b', data: '2026-12-01', precoUso: 1.6, quantidadeUso: 1000 }),
    ]
    expect(alertaAlta(cs, 0.1)?.variacao).toBeCloseTo(0.3)
  })
  it('acha o fornecedor mais barato pela última compra de cada um', () => {
    const cs = [
      compra({ fornecedorId: 'f1', data: '2026-10-01', precoUso: 0.03 }), // fora da janela
      compra({ fornecedorId: 'f1', data: '2026-12-01', precoUso: 0.05 }),
      compra({ fornecedorId: 'f2', data: '2026-11-20', precoUso: 0.045 }),
    ]
    expect(maisBaratoRecente(cs, '2026-12-21', 60)).toEqual({ fornecedorId: 'f2', preco: 0.045, data: '2026-11-20', fornecedores: 2 })
    expect(maisBaratoRecente([], '2026-12-21')).toBeNull()
  })
  it('fornecedor usual: cadastro primeiro, depois a última compra', () => {
    const cs = [compra({ fornecedorId: 'f1', data: '2026-11-01' }), compra({ fornecedorId: 'f2', data: '2026-12-01' })]
    expect(fornecedorUsual(insumo(), cs)).toEqual({ id: 'f2', origem: 'historico' })
    expect(fornecedorUsual(insumo({ fornecedorPrincipalId: 'f9' }), cs)).toEqual({ id: 'f9', origem: 'cadastro' })
    expect(fornecedorUsual(insumo(), [])).toEqual({ id: null, origem: null })
  })
})

describe('lista de compras', () => {
  it('abaixo do mínimo: repõe até o mínimo, em unidade de compra arredondada para cima', () => {
    const s = sugerirCompra(insumo({ estoqueAtual: 500, estoqueMinimo: 2000 }), 7)
    expect(s?.faltaUso).toBe(1500)
    expect(s?.quantidadeCompra).toBe(2)
    expect(s?.unidadeCompra).toBe('kg')
  })
  it('com consumo: soma os dias de cobertura', () => {
    const s = sugerirCompra(insumo({ estoqueAtual: 3000, estoqueMinimo: 1000, consumoDiario: 500 }), 7)
    // alvo = 1000 + 500×7 = 4500; falta 1500 → 2 kg
    expect(s?.faltaUso).toBe(1500)
    expect(s?.quantidadeCompra).toBe(2)
  })
  it('saldo suficiente não entra', () => {
    expect(sugerirCompra(insumo({ estoqueAtual: 9000, estoqueMinimo: 2000, consumoDiario: 500 }), 7)).toBeNull()
  })
  it('saldo negativo conta como zero e fica marcado como duvidoso', () => {
    const s = sugerirCompra(insumo({ estoqueAtual: -300, estoqueMinimo: 1000 }), 7)
    expect(s?.faltaUso).toBe(1000)
    expect(s?.saldoDuvidoso).toBe(true)
    expect(s?.motivo).toContain('negativo')
  })
  it('sem mínimo e sem consumo não há critério; sem fator fica na unidade de uso', () => {
    expect(sugerirCompra(insumo({ estoqueMinimo: null, consumoDiario: null }), 7)).toBeNull()
    const s = sugerirCompra(insumo({ fator: null, estoqueAtual: 0 }), 7)
    expect(s?.quantidadeCompra).toBeNull()
    expect(s?.faltaUso).toBe(2000)
  })
  it('monta o texto do pedido para o WhatsApp', () => {
    const t = textoPedido([{ insumoId: 'i1', nome: 'Blend', quantidade: 2.5, unidade: 'kg', preco: null }, { insumoId: 'i2', nome: 'Zero', quantidade: 0, unidade: 'un', preco: null }], '2026-12-21', 'Frigorífico', 'Entregar de manhã')
    expect(t).toContain('21/12/2026')
    expect(t).toContain('• 2,5 kg — Blend')
    expect(t).not.toContain('Zero')
    expect(t).toContain('Entregar de manhã')
  })
})

describe('nota ↔ boleto', () => {
  it('reconhece o nome do fornecedor sem palavras genéricas', () => {
    expect(nomeParecido('Frigorífico Boa Carne Ltda', 'Beneficiário: FRIGORIFICO BOA CARNE')).toBe(true)
    expect(nomeParecido('Comércio de Alimentos Ltda', 'Beneficiário: OUTRO COMERCIO DE ALIMENTOS')).toBe(false)
  })
  it('sugere boleto de mesmo valor e mesmo fornecedor', () => {
    const r = sugerirBoletos(nota(), [boleto({ id: 'b1', fornecedorId: 'f1' }), boleto({ id: 'b2', valor: 999 }), boleto({ id: 'b3', observacoes: 'Beneficiário: FRIGORIFICO BOA CARNE' })], forn())
    expect(r.map((x) => x.boleto.id)).toEqual(['b1', 'b3'])
    expect(r[0].motivos).toContain('mesmo fornecedor no cadastro')
    expect(r[1].motivos).toContain('nome do fornecedor parecido')
  })
  it('reconhece parcela e descarta boleto muito anterior à nota ou já ligado a outra', () => {
    const r = sugerirBoletos(nota(), [
      boleto({ id: 'p', valor: 500, fornecedorId: 'f1' }),
      boleto({ id: 'velho', fornecedorId: 'f1', vencimento: '2026-10-01' }),
      boleto({ id: 'outra', fornecedorId: 'f1', nfEntradaId: 'n9' }),
      boleto({ id: 'canc', fornecedorId: 'f1', status: 'cancelado' }),
    ], forn())
    expect(r.map((x) => x.boleto.id)).toEqual(['p'])
    expect(r[0].motivos).toContain('valor de 1 parcela em 2x')
  })
  it('valor igual sozinho (sem fornecedor nem data) também aparece, com pontuação baixa', () => {
    const r = sugerirBoletos(nota({ dataEmissao: null }), [boleto()], forn({ nome: 'Outro' }))
    expect(r).toHaveLength(1)
    expect(r[0].pontos).toBe(50)
  })
  it('separa boletos ligados (fato) de sugeridos (nome)', () => {
    const r = boletosDoFornecedor(forn(), [
      boleto({ id: 'a', fornecedorId: 'f1' }), boleto({ id: 'b', descricao: 'Frigorifico Boa Carne' }),
      boleto({ id: 'c', descricao: 'Frigorifico Boa Carne', status: 'pago' }), boleto({ id: 'd', fornecedorId: 'f2', descricao: 'Boa Carne' }),
    ])
    expect(r.ligados.map((b) => b.id)).toEqual(['a'])
    expect(r.sugeridos.map((b) => b.id)).toEqual(['b'])
  })
})

describe('outros', () => {
  it('valida a chave de acesso pelo dígito verificador', () => {
    expect(chaveValida('3523 1255 5555 5500 0191 5500 1000 0001 2310 0000 1232')).toBe(true)
    expect(chaveValida('35231255555555000191550010000001231000001233')).toBe(false)
    expect(chaveValida('123')).toBe(false)
  })
  it('confere temperatura e problemas do item recebido', () => {
    expect(temperaturaOk('refrigerado', 5)).toBe(true)
    expect(temperaturaOk('refrigerado', 9)).toBe(false)
    expect(temperaturaOk('congelado', -15)).toBe(true)
    expect(temperaturaOk('congelado', null)).toBeNull()
    expect(temperaturaOk('ambiente', null)).toBe(true)
    expect(problemasDoItem({ conservacao: 'congelado', quantidadeEsperada: 10, quantidadeRecebida: 8, temperatura: -5, validade: '2026-12-01', embalagemOk: false }, '2026-12-21'))
      .toEqual(['quantidade', 'temperatura', 'validade', 'embalagem'])
    expect(problemasDoItem({ conservacao: 'ambiente', quantidadeEsperada: 10, quantidadeRecebida: 10, temperatura: null, validade: '2027-01-01', embalagemOk: true }, '2026-12-21')).toEqual([])
  })
  it('palpite de conservação pela categoria', () => {
    expect(conservacaoPorCategoria('Carne')).toBe('refrigerado')
    expect(conservacaoPorCategoria('Vegetal', 'Batata congelada')).toBe('congelado')
    expect(conservacaoPorCategoria('Embalagem')).toBe('ambiente')
  })
  it('status do pedido depois do recebimento', () => {
    expect(statusAposRecebimento([{ quantidade: 2, recebidaTotal: 2 }, { quantidade: 1, recebidaTotal: 1.5 }])).toBe('recebido')
    expect(statusAposRecebimento([{ quantidade: 2, recebidaTotal: 1 }])).toBe('recebido_parcial')
  })
  it('total comprado por mês ignora descartadas e conta notas sem valor', () => {
    const r = totalPorMes([nota(), nota({ id: 'b', valorTotal: 200, dataEmissao: '2026-12-15' }), nota({ id: 'c', valorTotal: null }), nota({ id: 'd', status: 'descartada' }), nota({ id: 'e', dataEmissao: '2026-11-03', valorTotal: 50 })])
    expect(r).toEqual([{ mes: '2026-12', total: 1200, semValor: 1 }, { mes: '2026-11', total: 50, semValor: 0 }])
  })
})
