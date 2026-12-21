import { describe, expect, it } from 'vitest'
import {
  alertaPrazo, dentroDaFaixa, diaOperacao, diasDoMes, FAIXA_PADRAO, iniciais, lerTemperatura, prazoLeitura, proximaLimpeza, proximaManutencao,
  resumoLeituras, situacaoLeitura, situacaoLimpeza, somarMeses, textoDias, textoFaixa, turnoAtual, ultimaLeitura, validarLeitura, type LeituraMin,
} from './regras'

describe('faixa de temperatura', () => {
  it('refrigeração 0 a 5 °C, limites inclusos', () => {
    const f = FAIXA_PADRAO.refrigeracao
    expect(dentroDaFaixa(0, f)).toBe(true)
    expect(dentroDaFaixa(5, f)).toBe(true)
    expect(dentroDaFaixa(5.1, f)).toBe(false)
    expect(dentroDaFaixa(-0.5, f)).toBe(false)
  })
  it('congelamento: -18 °C ou menos, sem limite de baixo', () => {
    const f = FAIXA_PADRAO.congelamento
    expect(dentroDaFaixa(-25, f)).toBe(true)
    expect(dentroDaFaixa(-18, f)).toBe(true)
    expect(dentroDaFaixa(-17, f)).toBe(false)
    expect(textoFaixa(f)).toBe('-18 °C ou menos')
    expect(textoFaixa({ min: 0, max: 4.5 })).toBe('0 a 4,5 °C')
  })
  it('lê o que a pessoa digita', () => {
    expect(lerTemperatura('4,5')).toBe(4.5)
    expect(lerTemperatura('−18 °C')).toBe(-18)
    expect(lerTemperatura('abc')).toBeNull()
    expect(lerTemperatura('')).toBeNull()
    expect(lerTemperatura('300')).toBeNull()
  })
  it('fora da faixa exige ação corretiva', () => {
    const f = FAIXA_PADRAO.refrigeracao
    expect(validarLeitura(8, f, '', 'Ana')).toMatch(/ação corretiva/)
    expect(validarLeitura(8, f, 'Porta estava aberta, fechei e medi de novo', 'Ana')).toBeNull()
    expect(validarLeitura(3, f, '', 'Ana')).toBeNull()
    expect(validarLeitura(3, f, '', ' ')).toMatch(/nome/)
    expect(validarLeitura(null, f, '', 'Ana')).toMatch(/Digite/)
  })
})

describe('dia de operação e leituras atrasadas', () => {
  it('madrugada ainda é o dia anterior', () => {
    expect(diaOperacao(new Date(2026, 11, 22, 0, 30))).toBe('2026-12-21')
    expect(diaOperacao(new Date(2026, 11, 22, 5, 0))).toBe('2026-12-22')
  })
  it('prazo do fechamento depois da meia-noite cai no dia seguinte', () => {
    expect(prazoLeitura('2026-12-21', 'fechamento', { abertura: '19:00', fechamento: '00:30' }).getTime()).toBe(new Date(2026, 11, 22, 0, 30).getTime())
    expect(prazoLeitura('2026-12-21', 'abertura').getTime()).toBe(new Date(2026, 11, 21, 19, 0).getTime())
  })
  const l = (equipamento_id: string, turno: 'abertura' | 'fechamento', valor: number, fora_faixa: boolean, registrado_em: string): LeituraMin => ({ equipamento_id, data: '2026-12-21', turno, valor, fora_faixa, registrado_em })
  it('pendente antes do prazo, atrasada depois', () => {
    expect(situacaoLeitura(null, '2026-12-21', 'abertura', new Date(2026, 11, 21, 18, 0))).toBe('pendente')
    expect(situacaoLeitura(null, '2026-12-21', 'abertura', new Date(2026, 11, 21, 19, 1))).toBe('atrasada')
    expect(situacaoLeitura(l('g', 'abertura', 9, true, '2026-12-21T20:00:00Z'), '2026-12-21', 'abertura', new Date(2026, 11, 21, 21, 0))).toBe('fora')
  })
  it('vale a leitura mais nova (medida de novo depois da correção)', () => {
    const ls = [l('g', 'abertura', 9, true, '2026-12-21T20:00:00Z'), l('g', 'abertura', 4, false, '2026-12-21T20:40:00Z')]
    expect(ultimaLeitura(ls, 'g', '2026-12-21', 'abertura')?.valor).toBe(4)
    expect(ultimaLeitura(ls, 'g', '2026-12-21', 'fechamento')).toBeNull()
  })
  it('resume para o painel', () => {
    const ls = [l('g', 'abertura', 3, false, '2026-12-21T20:00:00Z'), l('f', 'abertura', -10, true, '2026-12-21T20:00:00Z')]
    const r = resumoLeituras(['g', 'f', 'b'], ls, '2026-12-21', new Date(2026, 11, 21, 20, 0))
    expect(r).toEqual({ pendentes: 3, atrasadas: 1, fora: 1, feitas: 2, total: 6 })
    expect(turnoAtual('2026-12-21', new Date(2026, 11, 21, 18, 0))).toBe('abertura')
    expect(turnoAtual('2026-12-21', new Date(2026, 11, 21, 22, 0))).toBe('fechamento')
  })
  it('dias do mês, inclusive fevereiro bissexto', () => {
    expect(diasDoMes('2028-02')).toHaveLength(29)
    expect(diasDoMes('2026-12').at(-1)).toBe('2026-12-31')
  })
})

describe('limpeza programada', () => {
  it('próxima data por frequência', () => {
    expect(proximaLimpeza('2026-12-21', 'diaria')).toBe('2026-12-22')
    expect(proximaLimpeza('2026-12-21', 'semanal')).toBe('2026-12-28')
    expect(proximaLimpeza('2026-12-21', 'quinzenal')).toBe('2027-01-05')
    expect(proximaLimpeza('2026-01-31', 'mensal')).toBe('2026-02-28')
  })
  it('situação no dia', () => {
    expect(situacaoLimpeza(null, 'diaria', '2026-12-21').situacao).toBe('nunca')
    expect(situacaoLimpeza('2026-12-21', 'diaria', '2026-12-21')).toMatchObject({ situacao: 'em_dia', feitaHoje: true })
    expect(situacaoLimpeza('2026-12-20', 'diaria', '2026-12-21').situacao).toBe('hoje')
    expect(situacaoLimpeza('2026-12-18', 'diaria', '2026-12-21').situacao).toBe('atrasada')
    expect(situacaoLimpeza('2026-12-18', 'semanal', '2026-12-21').situacao).toBe('em_dia')
  })
})

describe('manutenção e documentos', () => {
  it('soma meses respeitando o fim do mês', () => {
    expect(somarMeses('2026-08-31', 6)).toBe('2027-02-28')
    expect(somarMeses('2026-12-15', 1)).toBe('2027-01-15')
  })
  it('próxima manutenção', () => {
    expect(proximaManutencao('2026-06-10', 6, null)).toBe('2026-12-10')
    expect(proximaManutencao(null, 6, '2027-01-05')).toBe('2027-01-05')
    expect(proximaManutencao(null, 6, null)).toBeNull()
    expect(proximaManutencao('2026-06-10', null, '2027-01-05')).toBeNull()
  })
  it('alerta de vencimento', () => {
    expect(alertaPrazo('2026-12-20', '2026-12-21', 30)).toEqual({ alerta: 'vencido', dias: -1 })
    expect(alertaPrazo('2026-12-21', '2026-12-21', 30)).toEqual({ alerta: 'perto', dias: 0 })
    expect(alertaPrazo('2027-01-20', '2026-12-21', 30)).toEqual({ alerta: 'perto', dias: 30 })
    expect(alertaPrazo('2027-01-21', '2026-12-21', 30)).toEqual({ alerta: 'ok', dias: 31 })
    expect(alertaPrazo(null, '2026-12-21', 30).alerta).toBe('sem_data')
    expect(textoDias(-1)).toBe('venceu há 1 dia')
    expect(textoDias(0)).toBe('vence hoje')
    expect(textoDias(12)).toBe('vence em 12 dias')
  })
  it('iniciais para a planilha', () => {
    expect(iniciais('Ana Maria Souza')).toBe('AS')
    expect(iniciais('bruno')).toBe('BRU')
    expect(iniciais('')).toBe('—')
  })
})
