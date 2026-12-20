// Números inventados. Nada aqui é dado real.
import { describe, expect, it } from 'vitest'
import type { Compromisso, Movimento } from '../../domain/contratos'
import {
  dataCaixaNegativo, fluxoRealizado, grupoEspecial, juntarFontes, menorSaldo, possiveisDuplicados,
  previstosDoPlano, projetar, semPrevistosJaLancados, statusPorData,
} from './calculos'
import { financeiro } from './api'

const HOJE = '2030-03-10'
const c = (p: Partial<Compromisso>): Compromisso => ({
  id: Math.random().toString(36), tipo: 'pagar', descricao: 'Conta', categoria: null, valor: 100,
  vencimento: HOJE, status: 'aberto', origem: 'teste', ...p,
})
const mv = (p: Partial<Movimento>): Movimento => ({
  id: Math.random().toString(36), data: HOJE, valor: -10, categoria: 'x', grupo: null, conta: null,
  formaPagamento: null, descricao: 'algo', origem: 'teste', documento: null, responsavel: null, ...p,
})

describe('projetar', () => {
  it('gera hoje até hoje + dias, inclusive', () => {
    const p = projetar(500, [], HOJE, 7)
    expect(p).toHaveLength(8)
    expect(p[0].data).toBe(HOJE)
    expect(p[7].data).toBe('2030-03-17')
    expect(p.every((d) => d.saldo === 500)).toBe(true)
  })

  it('acumula entradas e saídas dia a dia e detecta o dia do caixa negativo', () => {
    const p = projetar(300, [
      c({ vencimento: '2030-03-11', valor: 200 }),
      c({ vencimento: '2030-03-13', valor: 250 }),
      c({ tipo: 'receber', vencimento: '2030-03-15', valor: 400 }),
    ], HOJE, 7)
    expect(p.map((d) => d.saldo)).toEqual([300, 100, 100, -150, -150, 250, 250, 250])
    expect(dataCaixaNegativo(p)).toBe('2030-03-13')
    expect(menorSaldo(p)?.saldo).toBe(-150)
  })

  it('compromissos atrasados entram no dia de hoje', () => {
    const p = projetar(100, [c({ vencimento: '2030-02-20', valor: 130, status: 'atrasado' }), c({ vencimento: '2030-03-01', valor: 20 })], HOJE, 3)
    expect(p[0].saidas).toBe(150)
    expect(p[0].saldo).toBe(-50)
    expect(dataCaixaNegativo(p)).toBe(HOJE)
  })

  it('ignora pagos e cancelados', () => {
    const p = projetar(100, [c({ valor: 999, status: 'pago' }), c({ valor: 999, status: 'cancelado' })], HOJE, 2)
    expect(p.at(-1)?.saldo).toBe(100)
  })

  it('soma recebíveis previstos dentro do horizonte e ignora os passados', () => {
    const p = projetar(0, [c({ vencimento: '2030-03-12', valor: 80 })], HOJE, 5, [
      { data: '2030-03-12', valor: 50 },
      { data: '2030-03-12', valor: 40 },
      { data: '2030-03-01', valor: 1000 }, // já deveria ter caído: fora
      { data: '2030-04-30', valor: 1000 }, // depois do horizonte: fora
    ])
    expect(p[2]).toEqual({ data: '2030-03-12', entradas: 90, saidas: 80, saldo: 10 })
    expect(p.at(-1)?.saldo).toBe(10)
    expect(dataCaixaNegativo(p)).toBeNull()
  })

  it('respeita o horizonte: conta depois do último dia não entra', () => {
    const contas = [c({ vencimento: '2030-03-20', valor: 500 })]
    expect(dataCaixaNegativo(projetar(100, contas, HOJE, 7))).toBeNull()
    expect(dataCaixaNegativo(projetar(100, contas, HOJE, 15))).toBe('2030-03-20')
    expect(projetar(100, contas, HOJE, 15)).toHaveLength(16)
    expect(projetar(100, contas, HOJE, 30)).toHaveLength(31)
  })

  it('evita erro de arredondamento com centavos', () => {
    const p = projetar(0.3, [c({ valor: 0.1 }), c({ valor: 0.2 })], HOJE, 0)
    expect(p[0].saldo).toBe(0)
    expect(dataCaixaNegativo(p)).toBeNull()
  })

  it('a API usa as mesmas funções puras', () => {
    const p = financeiro.projetar(10, [c({ valor: 20 })], HOJE, 1)
    expect(financeiro.dataCaixaNegativo(p)).toBe(HOJE)
  })
})

describe('statusPorData', () => {
  it('marca vencido como atrasado e mantém pago', () => {
    expect(statusPorData('aberto', '2030-03-09', HOJE)).toBe('atrasado')
    expect(statusPorData('aberto', HOJE, HOJE)).toBe('aberto')
    expect(statusPorData('pago', '2030-01-01', HOJE)).toBe('pago')
  })
})

describe('previstosDoPlano', () => {
  const plano = [
    { id: 'a', nome: 'Aluguel', valor: 1000, dia_vencimento: 5, ativo: true },
    { id: 'b', nome: 'Inativo', valor: 50, dia_vencimento: 12, ativo: false },
    { id: 'c', nome: 'Dia 31', valor: 10, dia_vencimento: 31, ativo: true },
  ]
  it('gera ocorrências futuras dentro do horizonte, ajustando fim de mês', () => {
    const r = previstosDoPlano(plano, '2030-01-20', 40)
    expect(r.map((x) => `${x.descricao}@${x.vencimento}`)).toEqual(['Aluguel@2030-02-05', 'Dia 31@2030-01-31', 'Dia 31@2030-02-28'])
    expect(r.every((x) => x.origem === 'plano_custos_fixos' && x.status === 'aberto')).toBe(true)
  })
  it('não repete o que já está lançado no mesmo mês com o mesmo valor', () => {
    const prev = previstosDoPlano(plano, '2030-01-20', 40)
    const r = semPrevistosJaLancados(prev, [c({ vencimento: '2030-02-07', valor: 1000 })])
    expect(r.find((x) => x.descricao === 'Aluguel')).toBeUndefined()
    expect(r).toHaveLength(2)
  })
})

describe('lançamentos', () => {
  it('acha pagamento duplicado: mesmo valor, descrição parecida, até 3 dias', () => {
    const a = mv({ id: 'a', data: '2030-03-01', valor: -250, descricao: 'Boleto Fornecedor de Pães' })
    const b = mv({ id: 'b', data: '2030-03-03', valor: -250, descricao: 'boleto fornecedor paes' })
    const longe = mv({ id: 'c', data: '2030-03-09', valor: -250, descricao: 'Boleto Fornecedor de Pães' })
    const outro = mv({ id: 'd', data: '2030-03-02', valor: -250, descricao: 'Energia elétrica' })
    const d = possiveisDuplicados([a, b, longe, outro])
    expect(d.get('a')).toBe('b')
    expect(d.get('b')).toBe('a')
    expect(d.has('c')).toBe(false)
    expect(d.has('d')).toBe(false)
  })

  it('classifica retirada e transferência pelo texto', () => {
    expect(grupoEspecial('Retirada do sócio')).toBe('retirada')
    expect(grupoEspecial('Pró-labore')).toBe('retirada')
    expect(grupoEspecial('Transferência entre contas')).toBe('transferencia')
    expect(grupoEspecial('Compra de carne')).toBeNull()
  })

  it('junta fontes sem duplicar o mesmo pagamento', () => {
    const l = mv({ id: 'l1', origem: 'lancamentos', valor: -90, descricao: 'Gás' })
    const p = mv({ id: 'p1', origem: 'contas_a_pagar', valor: -90, descricao: 'gas' })
    const q = mv({ id: 'p2', origem: 'contas_a_pagar', valor: -40, descricao: 'Água' })
    const r = juntarFontes([l], [p, q])
    expect(r.map((x) => x.id).sort()).toEqual(['l1', 'p2'])
  })

  it('fluxo realizado por dia ignora transferências', () => {
    const r = fluxoRealizado([
      mv({ data: '2030-03-01', valor: 100 }), mv({ data: '2030-03-01', valor: -30 }),
      mv({ data: '2030-03-02', valor: -50, grupo: 'transferencia' }),
    ])
    expect(r).toEqual([{ data: '2030-03-01', entradas: 100, saidas: 30, liquido: 70 }])
  })
})
