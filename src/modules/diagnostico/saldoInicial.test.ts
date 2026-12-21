import { describe, expect, it } from 'vitest'
import { cascata, resumoPeriodo } from './motor'
import { entradaDemo } from './demo'
import { calcularSaldoInicial, type ContaParaSaldo, type LinhaExtratoSaldo } from './saldoInicial'

const HOJE = '2026-03-10'
const INICIO = '2026-02-09'
const conta = (id: string, saldoAtual: number | null, extra: Partial<ContaParaSaldo> = {}): ContaParaSaldo =>
  ({ id, nome: `Conta ${id}`, tipo: 'checking_account', pessoal: false, ativo: true, saldoAtual, saldoEm: HOJE, ...extra })
const mov = (contaId: string, data: string, valor: number): LinhaExtratoSaldo => ({ contaId, data, valor })

describe('saldo inicial calculado (saldo de hoje − extrato do período)', () => {
  it('desconta do saldo de hoje tudo o que o extrato mostra desde o início do período', () => {
    const r = calcularSaldoInicial({
      inicio: INICIO, hoje: HOJE,
      contas: [conta('a', 1000), conta('b', 200)],
      extrato: [mov('a', '2026-02-09', 500), mov('a', '2026-03-01', -300), mov('b', '2026-02-20', -50.25), mov('a', '2026-02-08', 999)],
      primeiroExtrato: { a: '2026-01-01', b: '2026-02-01' },
    })!
    // a: 1000 − (500 − 300) = 800 ; b: 200 − (−50,25) = 250,25. O lançamento de 08/02 é anterior ao período e não entra.
    expect(r.contas.map((c) => c.saldoInicial)).toEqual([800, 250.25])
    expect(r.valor).toBe(1050.25)
    expect(r.completo).toBe(true)
    expect(r.avisos).toEqual([])
  })

  it('deixa de fora contas pessoais, cartão de crédito e contas inativas', () => {
    const r = calcularSaldoInicial({
      inicio: INICIO, hoje: HOJE,
      contas: [conta('a', 100), conta('p', 5000, { pessoal: true }), conta('c', -800, { tipo: 'cartao_credito' }), conta('x', 70, { ativo: false })],
      extrato: [mov('p', '2026-03-01', -1000), mov('c', '2026-03-01', -200)],
      primeiroExtrato: { a: '2026-01-01', p: '2026-01-01', c: '2026-01-01', x: '2026-01-01' },
    })!
    expect(r.contas.map((c) => c.id)).toEqual(['a'])
    expect(r.valor).toBe(100)
  })

  it('avisa quando a conta não tem extrato ou o extrato começa depois do início do período', () => {
    const r = calcularSaldoInicial({
      inicio: INICIO, hoje: HOJE,
      contas: [conta('a', 100), conta('b', 300), conta('c', 50)],
      extrato: [mov('b', '2026-02-20', 100)],
      primeiroExtrato: { a: null, b: '2026-02-20', c: INICIO },
    })!
    expect(r.completo).toBe(false)
    expect(r.contas.map((c) => c.cobre)).toEqual([false, false, true])
    expect(r.avisos).toHaveLength(2)
    expect(r.avisos[0]).toMatch(/Conta a: não tem extrato/)
    expect(r.avisos[1]).toMatch(/Conta b: o extrato só começa em 20\/02\/2026/)
    expect(r.valor).toBe(100 + 200 + 50)
  })

  it('conta sem saldo de hoje fica fora e gera aviso; sem nenhuma conta com saldo, não calcula', () => {
    const r = calcularSaldoInicial({ inicio: INICIO, hoje: HOJE, contas: [conta('a', 100), conta('b', null)], extrato: [], primeiroExtrato: { a: '2026-01-01' } })!
    expect(r.valor).toBe(100)
    expect(r.avisos.join(' ')).toMatch(/Conta b: sem saldo de hoje/)
    expect(calcularSaldoInicial({ inicio: INICIO, hoje: HOJE, contas: [conta('b', null)], extrato: [], primeiroExtrato: {} })).toBeNull()
    expect(calcularSaldoInicial({ inicio: INICIO, hoje: HOJE, contas: [], extrato: [], primeiroExtrato: {} })).toBeNull()
  })

  it('não conta movimentos posteriores à data do saldo (já não estão no saldo de hoje)', () => {
    const r = calcularSaldoInicial({
      inicio: INICIO, hoje: HOJE,
      contas: [conta('a', 1000, { saldoEm: '2026-03-05' })],
      extrato: [mov('a', '2026-03-01', 100), mov('a', '2026-03-08', 400)],
      primeiroExtrato: { a: '2026-01-01' },
    })!
    expect(r.valor).toBe(900)
  })

  it('na cascata aparece como calculado (não registrado) e leva os avisos para as lacunas', () => {
    const e = entradaDemo(HOJE)
    const c = cascata(e, resumoPeriodo(e))
    const passo = c.passos.find((p) => p.rotulo === 'Saldo no início do período')!
    expect(passo.valor).toBe(4700)
    expect(passo.nota).toMatch(/Calculado a partir do saldo de hoje e do extrato/)
    expect(passo.nota).toMatch(/incompleto/)
    expect(passo.fonte).toContain('extrato_bancario')
    expect(c.lacunas.some((l) => /Caixa da loja: não tem extrato/.test(l))).toBe(true)
  })
})
