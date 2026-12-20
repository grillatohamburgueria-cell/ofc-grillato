import { describe, expect, it } from 'vitest'
import {
  cobertura, copiarSemanaAnterior, diaDaSemana, diasDaSemana, gerarEscalaRepetida, gradeMes, inicioSemana, proximoStatus,
} from './calendario'
import {
  calcularPagamento, custoPrevisto, dataPrevista, fracaoDeMes, periodoPreset, pixDoColaborador, primeiroNome, situacao,
} from './pagamento'
import type { Colaborador, Escala, PagamentoEquipe } from './tipos'

// Dados inventados para teste.
const colab = (o: Partial<Colaborador>): Colaborador => ({
  id: 'c1', nome: 'Fulano Teste', funcao: null, vinculo: 'diarista', valor_diaria: 70, salario_mensal: null, dia_pagamento: null,
  pagamento_frequencia: 'semanal', chave_pix: null, telefone: null, cor: '#123456', ativo: true, observacoes: null, ...o,
})
let n = 0
const turno = (o: Partial<Escala>): Escala => ({
  id: `e${++n}`, colaborador_id: 'c1', data: '2026-12-14', turno: 'noite', hora_inicio: null, hora_fim: null, status: 'previsto',
  valor: null, pagamento_id: null, observacao: null, ...o,
})
const pag = (o: Partial<PagamentoEquipe>): PagamentoEquipe => ({
  id: 'p1', colaborador_id: 'c1', periodo_ini: '2026-12-07', periodo_fim: '2026-12-13', valor: 100, data_prevista: '2026-12-14',
  data_pagamento: null, status: 'aberto', conta_a_pagar_id: null, extrato_id: null, observacao: null, ...o,
})

describe('semanas e meses', () => {
  it('semana começa na segunda', () => {
    expect(diaDaSemana('2026-12-21')).toBe(0) // segunda
    expect(diaDaSemana('2026-12-20')).toBe(6) // domingo
    expect(inicioSemana('2026-12-20')).toBe('2026-12-14')
    expect(diasDaSemana('2026-12-16')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
  })
  it('grade do mês completa semanas', () => {
    const g = gradeMes('2026-12-10')
    expect(g[0][0]).toEqual({ data: '2026-11-30', doMes: false })
    expect(g[0][1].data).toBe('2026-12-01')
    expect(g.at(-1)!.at(-1)!.data).toBe('2027-01-03')
    expect(g.every((s) => s.length === 7)).toBe(true)
    expect(g.flat().filter((d) => d.doMes)).toHaveLength(31)
  })
  it('fevereiro que começa na segunda tem 4 semanas', () => {
    expect(gradeMes('2027-02-01')).toHaveLength(4)
  })
})

describe('status', () => {
  it('toque rápido gira os 4 status e não mexe em férias/atestado', () => {
    expect(proximoStatus('previsto')).toBe('presente')
    expect(proximoStatus('presente')).toBe('falta')
    expect(proximoStatus('falta')).toBe('folga')
    expect(proximoStatus('folga')).toBe('previsto')
    expect(proximoStatus('ferias')).toBeNull()
    expect(proximoStatus('atestado')).toBeNull()
  })
})

describe('escala repetida', () => {
  const padrao = [3, 4, 5, 6].map((dia) => ({ dia, turno: 'noite' as const, inicio: '18:00', fim: '23:30' }))
  it('gera qui–dom por N semanas', () => {
    const r = gerarEscalaRepetida('c1', padrao, '2026-12-16', 2, [])
    expect(r.map((x) => x.data)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
    expect(r[0]).toMatchObject({ status: 'previsto', turno: 'noite', hora_inicio: '18:00' })
  })
  it('não duplica e respeita a data inicial', () => {
    const r = gerarEscalaRepetida('c1', padrao, '2026-12-14', 1, [turno({ data: '2026-12-18' })], '2026-12-18')
    expect(r.map((x) => x.data)).toEqual(['2026-12-19', '2026-12-20'])
  })
  it('copia a semana anterior com status previsto', () => {
    const esc = [turno({ data: '2026-12-10', status: 'presente', valor: 80 }), turno({ data: '2026-12-11', status: 'ferias' }), turno({ data: '2026-12-15' })]
    const r = copiarSemanaAnterior(esc, '2026-12-16')
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ data: '2026-12-17', status: 'previsto', valor: 80 })
    expect(r[1]).toMatchObject({ data: '2026-12-18', status: 'ferias' })
    expect(copiarSemanaAnterior([...esc, turno({ data: '2026-12-17' })], '2026-12-16')).toHaveLength(1)
  })
})

describe('cobertura mínima', () => {
  it('aponta turnos com menos gente; integral cobre todos; falta não conta', () => {
    const nec = { 4: { noite: 2, almoco: 1 } } // sexta
    const esc = [
      turno({ data: '2026-12-18', colaborador_id: 'a', turno: 'noite' }),
      turno({ data: '2026-12-18', colaborador_id: 'b', turno: 'noite', status: 'falta' }),
      turno({ data: '2026-12-18', colaborador_id: 'c', turno: 'integral', status: 'presente' }),
    ]
    const r = cobertura(esc, ['2026-12-17', '2026-12-18'], nec)
    expect(r.has('2026-12-17')).toBe(false)
    expect(r.get('2026-12-18')).toBeUndefined()
    const r2 = cobertura(esc.slice(0, 2), ['2026-12-18'], nec)
    expect(r2.get('2026-12-18')).toEqual([{ turno: 'almoco', precisa: 1, tem: 0 }, { turno: 'noite', precisa: 2, tem: 1 }])
  })
})

describe('pagamento', () => {
  const hoje = '2026-12-20'
  it('períodos prontos', () => {
    expect(periodoPreset('semana', hoje)).toEqual({ ini: '2026-12-14', fim: '2026-12-20' })
    expect(periodoPreset('semana_passada', hoje)).toEqual({ ini: '2026-12-07', fim: '2026-12-13' })
    expect(periodoPreset('quinzena', hoje)).toEqual({ ini: '2026-12-16', fim: '2026-12-31' })
    expect(periodoPreset('quinzena', '2026-12-03')).toEqual({ ini: '2026-12-01', fim: '2026-12-15' })
    expect(periodoPreset('mes_passado', hoje)).toEqual({ ini: '2026-11-01', fim: '2026-11-30' })
  })
  it('diarista: turnos presentes × diária (valor do dia tem prioridade), sem repetir os já pagos', () => {
    const esc = [
      turno({ data: '2026-12-14', status: 'presente' }),
      turno({ data: '2026-12-15', status: 'presente', valor: 90 }),
      turno({ data: '2026-12-16', status: 'falta' }),
      turno({ data: '2026-12-17', status: 'folga' }),
      turno({ data: '2026-12-18', status: 'previsto' }),
      turno({ data: '2026-12-19', status: 'presente', pagamento_id: 'x' }),
      turno({ data: '2026-12-21', status: 'previsto' }),
    ]
    const r = calcularPagamento(colab({}), esc, { ini: '2026-12-14', fim: '2026-12-20' }, hoje)
    expect(r.total).toBe(160)
    expect(r.turnosPagos).toBe(2)
    expect(r.faltas).toBe(1)
    expect(r.folgas).toBe(1)
    expect(r.semMarcacao).toBe(1)
    expect(r.jaPagos).toBe(1)
    expect(r.escalaIds).toHaveLength(2)
    const r2 = calcularPagamento(colab({}), esc, { ini: '2026-12-14', fim: '2026-12-20' }, hoje, { contarPrevistos: true })
    expect(r2.total).toBe(230)
  })
  it('diária não cadastrada: total desconhecido (nunca zero)', () => {
    const r = calcularPagamento(colab({ valor_diaria: null }), [turno({ status: 'presente' })], { ini: '2026-12-14', fim: '2026-12-20' }, hoje)
    expect(r.total).toBeNull()
    expect(r.lacunas.length).toBeGreaterThan(0)
  })
  it('mensal: salário proporcional e desconto de faltas opcional', () => {
    const c = colab({ vinculo: 'mensal', salario_mensal: 1500, valor_diaria: null, dia_pagamento: 5 })
    expect(fracaoDeMes({ ini: '2026-11-01', fim: '2026-11-30' })).toBeCloseTo(1)
    expect(calcularPagamento(c, [], { ini: '2026-11-01', fim: '2026-11-30' }, hoje).total).toBe(1500)
    expect(calcularPagamento(c, [], { ini: '2026-11-01', fim: '2026-11-15' }, hoje).total).toBe(750)
    const esc = [turno({ data: '2026-11-10', status: 'falta' })]
    expect(calcularPagamento(c, esc, { ini: '2026-11-01', fim: '2026-11-30' }, hoje, { descontarFaltas: true }).total).toBe(1450)
    expect(calcularPagamento(colab({ vinculo: 'mensal', salario_mensal: null }), [], { ini: '2026-11-01', fim: '2026-11-30' }, hoje).total).toBeNull()
  })
  it('data prevista', () => {
    expect(dataPrevista({ dia_pagamento: 5 }, '2026-12-31')).toBe('2027-01-05')
    expect(dataPrevista({ dia_pagamento: 20 }, '2026-12-13')).toBe('2026-12-20')
    expect(dataPrevista({ dia_pagamento: 31 }, '2027-01-31')).toBe('2027-02-28')
    expect(dataPrevista({ dia_pagamento: null }, '2026-12-20')).toBe('2026-12-21')
  })
  it('situação: baixa automática pelo extrato ou pela conta vinculada', () => {
    expect(situacao(pag({}), hoje)).toBe('atrasado')
    expect(situacao(pag({ data_prevista: '2026-12-21' }), hoje)).toBe('aberto')
    expect(situacao(pag({ status: 'pago', extrato_id: 'x' }), hoje)).toBe('pago_auto')
    expect(situacao(pag({ status: 'pago' }), hoje)).toBe('pago')
    expect(situacao(pag({ conta: { status: 'pago', pago_automaticamente: true, data_pagamento: '2026-12-15' } }), hoje)).toBe('pago_auto')
  })
})

describe('custo previsto', () => {
  it('soma gerados, devidos, escala futura e salários sem duplicar', () => {
    const hoje = '2026-12-20'
    const d = colab({ id: 'd', valor_diaria: 70 })
    const m = colab({ id: 'm', vinculo: 'mensal', salario_mensal: 1500, dia_pagamento: 5, valor_diaria: null })
    const m2 = colab({ id: 'm2', vinculo: 'mensal', salario_mensal: 300, dia_pagamento: 5, valor_diaria: null })
    const esc = [
      turno({ colaborador_id: 'd', data: '2026-12-18', status: 'presente' }),
      turno({ colaborador_id: 'd', data: '2026-12-24', status: 'previsto' }),
      turno({ colaborador_id: 'd', data: '2026-12-25', status: 'folga' }),
      turno({ colaborador_id: 'd', data: '2027-02-01', status: 'previsto' }),
    ]
    const pags = [pag({ colaborador_id: 'm2', valor: 300, data_prevista: '2027-01-05' }), pag({ id: 'p2', colaborador_id: 'd', valor: 140, status: 'pago' })]
    const r = custoPrevisto([d, m, m2], esc, pags, hoje)
    expect(r.porTipo).toEqual({ gerado: 300, devido: 70, escala: 70, salario: 1500 })
    expect(r.total).toBe(1940)
  })
})

describe('extrato', () => {
  it('acha Pix pelo primeiro nome, como palavra, sem acento', () => {
    const movs = [
      { id: '1', data: '2026-12-10', descricao: 'PIX ENVIADO JOAO DA SILVA', valor: -70, grupo: null },
      { id: '2', data: '2026-12-11', descricao: 'Pix recebido João', valor: 70, grupo: null },
      { id: '3', data: '2026-12-12', descricao: 'PIX JOAOZINHO LANCHES', valor: -50, grupo: null },
      { id: '4', data: '2026-12-13', descricao: 'Pix João', valor: -10, grupo: 'transferencia_interna' },
    ]
    expect(pixDoColaborador('João Teste', movs).map((m) => m.id)).toEqual(['1'])
    expect(primeiroNome('Diarista')).toBeNull()
    expect(pixDoColaborador('Diarista', movs)).toEqual([])
  })
})
