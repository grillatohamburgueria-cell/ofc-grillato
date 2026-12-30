import { describe, expect, it } from 'vitest'
import {
  agoraEmSaoPaulo, alertaCaixa, alertaDocumentos, alertaEstoque, alertaLimpeza, alertasBoletos, alertasTemperatura, avisaDocumentoHoje,
  alertaIfood, alertaEstoqueBaixo, calcularAlertas, diaOperacao, mesAnterior, filtrarNovos, montarNotificacao, paraAparelho, prazoPassou, projetarCaixa, reais, somarDias, tiposPermitidos,
  type Agora, type Conta, type Dados, type Leitura,
} from './regras'

const HOJE = '2026-12-21'
const as = (hora: number, minuto = 10, dia = HOJE): Agora => ({ dia, hora, minuto })
const conta = (id: string, venc: string, valor = 100, extra: Partial<Conta> = {}): Conta => ({
  id, descricao: `Fornecedor ${id}`, valor, data_vencimento: venc, status: venc < HOJE ? 'atrasado' : 'aberto', origem: null, criado_dia: null, ...extra,
})
const leitura = (id: string, equip: string, data: string, turno: 'abertura' | 'fechamento', fora = false, hora = '20:00'): Leitura => ({
  id, equipamento_id: equip, data, turno, valor: fora ? 9 : 3, fora_faixa: fora, registrado_em: `${data}T${hora}:00Z`,
})
const vazio = (agora: Agora): Dados => ({ agora, contas: [], saldoEmpresa: null, equipamentos: [], leituras: [], limpeza: [], documentos: [], ultimaContagem: null })

describe('datas e fuso', () => {
  it('converte UTC para São Paulo (UTC−3)', () => {
    expect(agoraEmSaoPaulo(new Date('2026-12-21T11:10:00Z'))).toEqual({ dia: '2026-12-21', hora: 8, minuto: 10 })
    expect(agoraEmSaoPaulo(new Date('2026-12-22T02:30:00Z'))).toEqual({ dia: '2026-12-21', hora: 23, minuto: 30 })
  })
  it('madrugada conta no dia anterior', () => {
    expect(diaOperacao(as(1))).toBe('2026-12-20')
    expect(diaOperacao(as(6))).toBe(HOJE)
  })
  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('formata reais', () => {
    expect(reais(1234.5)).toBe('R$ 1.234,50')
    expect(reais(-10)).toBe('-R$ 10,00')
  })
})

describe('boletos', () => {
  it('separa atrasados, hoje e amanhã; ignora pagos e futuros', () => {
    const r = alertasBoletos([
      conta('a', '2026-12-19'), conta('b', HOJE, 50), conta('c', HOJE, 25), conta('d', '2026-12-22'),
      conta('e', '2026-12-28'), conta('f', HOJE, 10, { status: 'pago' }),
    ], HOJE)
    const por = Object.fromEntries(r.map((a) => [a.grupo, a.itens.map((i) => i.chave)]))
    expect(por.atrasados).toEqual(['atrasado:a'])
    expect(por.venc_hoje).toEqual(['hoje:b', 'hoje:c'])
    expect(por.venc_amanha).toEqual(['amanha:d'])
    expect(por.boleto_novo).toBeUndefined()
  })
  it('boleto novo do DDA criado hoje', () => {
    const r = alertasBoletos([conta('n', '2026-12-30', 80, { origem: 'email_dda', criado_dia: HOJE }), conta('v', '2026-12-30', 80, { origem: 'email_dda', criado_dia: '2026-12-20' })], HOJE)
    expect(r).toHaveLength(1)
    expect(r[0].grupo).toBe('boleto_novo')
    expect(r[0].itens[0].chave).toBe('novo:n')
    expect(r[0].itens[0].texto).toContain('vence 30/12')
  })
})

describe('caixa projetado', () => {
  it('vencidas entram hoje e acumula por dia', () => {
    const p = projetarCaixa(1000, [conta('a', '2026-12-10', 300), conta('b', '2026-12-23', 800), conta('c', '2027-01-10', 5000)], HOJE)
    expect(p).toHaveLength(8)
    expect(p[0]).toEqual({ dia: HOJE, saldo: 700 })
    expect(p[2]).toEqual({ dia: '2026-12-23', saldo: -100 })
    expect(p[7].saldo).toBe(-100)
  })
  it('alerta quando fica negativo e diz quanto falta', () => {
    const a = alertaCaixa(1000, [conta('b', '2026-12-23', 1250.5)], HOJE)!
    expect(a.itens[0].chave).toBe('caixa:2026-12-23')
    expect(a.itens[0].texto).toContain('em 23/12')
    expect(a.itens[0].texto).toContain('R$ 250,50')
  })
  it('sem saldo cadastrado não inventa alerta; saldo suficiente não avisa', () => {
    expect(alertaCaixa(null, [conta('b', HOJE, 99999)], HOJE)).toBeNull()
    expect(alertaCaixa(5000, [conta('b', HOJE, 100)], HOJE)).toBeNull()
  })
})

describe('temperatura', () => {
  const equip = [{ id: 'g1', nome: 'Geladeira', ativo: true }, { id: 'f1', nome: 'Freezer', ativo: true }, { id: 'x', nome: 'Desligada', ativo: false }]
  it('prazo da abertura é 19:00', () => {
    expect(prazoPassou(HOJE, 'abertura', as(18, 59))).toBe(false)
    expect(prazoPassou(HOJE, 'abertura', as(19, 5))).toBe(true)
    expect(prazoPassou(HOJE, 'fechamento', as(23, 5))).toBe(false)
    expect(prazoPassou('2026-12-20', 'fechamento', as(8))).toBe(true)
  })
  it('antes do prazo nada; depois, avisa só quem não mediu (equipamento inativo fica fora)', () => {
    expect(alertasTemperatura({ agora: as(15), equipamentos: equip, leituras: [] }, false)).toEqual([])
    const r = alertasTemperatura({ agora: as(20), equipamentos: equip, leituras: [leitura('l1', 'g1', HOJE, 'abertura')] }, false)
    expect(r).toHaveLength(1)
    expect(r[0].grupo).toBe('temp_atrasada')
    expect(r[0].itens.map((i) => i.chave)).toEqual([`temp_atrasada:f1:${HOJE}:abertura`])
  })
  it('fora da faixa avisa; se mediu de novo e voltou ao normal, não avisa', () => {
    const fora = alertasTemperatura({ agora: as(16), equipamentos: equip, leituras: [leitura('l1', 'g1', HOJE, 'abertura', true)] }, false)
    expect(fora[0].grupo).toBe('temp_fora')
    expect(fora[0].itens[0].chave).toBe('temp_fora:l1')
    const voltou = alertasTemperatura({
      agora: as(16), equipamentos: equip,
      leituras: [leitura('l1', 'g1', HOJE, 'abertura', true, '15:00'), leitura('l2', 'g1', HOJE, 'abertura', false, '15:30')],
    }, false)
    expect(voltou).toEqual([])
  })
  it('de manhã confere o fechamento de ontem', () => {
    const r = alertasTemperatura({ agora: as(8), equipamentos: [equip[0]], leituras: [leitura('l1', 'g1', '2026-12-20', 'abertura')] }, true)
    expect(r[0].itens[0].chave).toBe('temp_atrasada:g1:2026-12-20:fechamento')
    expect(r[0].itens[0].texto).toContain('de 20/12')
  })
  it('na madrugada o dia de operação ainda é ontem', () => {
    const r = alertasTemperatura({ agora: as(1), equipamentos: [equip[0]], leituras: [leitura('l1', 'g1', '2026-12-20', 'abertura'), leitura('l2', 'g1', '2026-12-20', 'fechamento')] }, false)
    expect(r).toEqual([])
  })
})

describe('limpeza, documentos e estoque', () => {
  it('limpeza: atrasada sempre; vence hoje só à noite; nunca feita não avisa', () => {
    const t = [
      { id: 'a', nome: 'Coifa', frequencia: 'semanal' as const, ativo: true, ultima: '2026-12-10' },
      { id: 'b', nome: 'Chão', frequencia: 'diaria' as const, ativo: true, ultima: '2026-12-20' },
      { id: 'c', nome: 'Nova', frequencia: 'diaria' as const, ativo: true, ultima: null },
      { id: 'd', nome: 'Feita', frequencia: 'diaria' as const, ativo: true, ultima: HOJE },
    ]
    expect(alertaLimpeza(t, as(8))!.itens.map((i) => i.chave)).toEqual(['limpeza:a'])
    expect(alertaLimpeza(t, as(18))!.itens.map((i) => i.chave)).toEqual(['limpeza:a', 'limpeza:b'])
  })
  it('documento avisa em marcos, não todo dia', () => {
    expect(avisaDocumentoHoje(30, 30)).toBe(true)
    expect(avisaDocumentoHoje(29, 30)).toBe(false)
    expect(avisaDocumentoHoje(7, 30)).toBe(true)
    expect(avisaDocumentoHoje(0, 30)).toBe(true)
    expect(avisaDocumentoHoje(45, 60)).toBe(false)
    expect(avisaDocumentoHoje(60, 60)).toBe(true)
    expect(avisaDocumentoHoje(15, 10)).toBe(false)
    expect(avisaDocumentoHoje(-1, 30)).toBe(true)
    expect(avisaDocumentoHoje(-3, 30)).toBe(false)
    expect(avisaDocumentoHoje(-8, 30)).toBe(true)
    const a = alertaDocumentos([
      { id: 'd1', nome: 'Alvará', pessoa: null, validade: '2026-12-28', aviso_dias: 30, ativo: true },
      { id: 'd2', nome: 'ASO', pessoa: 'Ana', validade: HOJE, aviso_dias: 30, ativo: true },
      { id: 'd3', nome: 'Sem data', pessoa: null, validade: null, aviso_dias: 30, ativo: true },
    ], HOJE)!
    expect(a.itens.map((i) => i.texto)).toEqual(['Alvará: vence em 7 dias', 'ASO (Ana): vence hoje'])
  })
  it('estoque: mais de 8 dias sem contagem finalizada', () => {
    expect(alertaEstoque('2026-12-13', HOJE)).toBeNull()
    expect(alertaEstoque('2026-12-12', HOJE)!.itens[0].texto).toContain('9 dias')
    expect(alertaEstoque(null, HOJE)!.itens[0].texto).toContain('Nenhuma')
  })
})

describe('rodadas, destinatários e repetição', () => {
  const dados: Dados = {
    ...vazio(as(20)),
    contas: [conta('b', HOJE, 50)],
    saldoEmpresa: 10,
    equipamentos: [{ id: 'g1', nome: 'Geladeira', ativo: true }],
    ultimaContagem: '2026-12-01',
  }
  it('rodada de temperatura só traz temperatura', () => {
    expect(calcularAlertas(dados, 'temperatura').map((a) => a.grupo)).toEqual(['temp_atrasada'])
    expect(calcularAlertas(dados, 'geral').map((a) => a.grupo)).toEqual(['temp_atrasada', 'venc_hoje', 'caixa', 'estoque'])
  })
  it('operador só recebe cozinha; prefs desligam; sem papel não recebe nada', () => {
    expect([...tiposPermitidos('operador', null)]).toEqual(['temperatura', 'limpeza'])
    expect(tiposPermitidos('admin', { caixa: false }).has('caixa')).toBe(false)
    expect(tiposPermitidos('admin', { caixa: false }).has('boletos')).toBe(true)
    expect(tiposPermitidos(null, null).size).toBe(0)
    const todos = calcularAlertas(dados, 'geral')
    expect(paraAparelho(todos, 'operador', {}, new Set()).map((a) => a.grupo)).toEqual(['temp_atrasada'])
    expect(paraAparelho(todos, 'operador', { temperatura: false }, new Set())).toEqual([])
  })
  it('não repete o que já foi enviado hoje', () => {
    const al = [{ grupo: 'venc_hoje' as const, itens: [{ chave: 'hoje:a', texto: 'A' }, { chave: 'hoje:b', texto: 'B' }] }, { grupo: 'estoque' as const, itens: [{ chave: 'estoque', texto: 'E' }] }]
    const r = filtrarNovos(al, new Set(['hoje:a', 'estoque']))
    expect(r).toEqual([{ grupo: 'venc_hoje', itens: [{ chave: 'hoje:b', texto: 'B' }] }])
    expect(filtrarNovos(al, new Set(['hoje:a', 'hoje:b', 'estoque']))).toEqual([])
  })
})

describe('texto da notificação', () => {
  it('soma valores e resume listas longas', () => {
    const n = montarNotificacao({ grupo: 'venc_hoje', itens: [1, 2, 3, 4, 5].map((i) => ({ chave: `k${i}`, texto: `Conta ${i}`, valor: 10 })) })
    expect(n.titulo).toBe('5 contas vencem hoje · R$ 50,00')
    expect(n.corpo.split('\n')).toEqual(['Conta 1', 'Conta 2', 'Conta 3', 'e mais 2'])
    expect(n.url).toBe('#/financeiro/boletos')
    expect(n.urgente).toBe(false)
  })
  it('temperatura é urgente e singular fica no singular', () => {
    const n = montarNotificacao({ grupo: 'temp_fora', itens: [{ chave: 'a', texto: 'Geladeira: 9 °C' }] })
    expect(n.titulo).toBe('Temperatura fora da faixa')
    expect(n.urgente).toBe(true)
  })
})

describe('estoque baixo', () => {
  const ins = (id: string, estoque: number, minimo: number) => ({ id, nome: `Insumo ${id}`, estoque, minimo, unidade: 'kg' })
  it('não avisa quando não há insumo no mínimo', () => {
    expect(alertaEstoqueBaixo([])).toBeNull()
    expect(alertaEstoqueBaixo(undefined)).toBeNull()
  })
  it('avisa cada insumo no mínimo ou abaixo, com chave por insumo', () => {
    const a = alertaEstoqueBaixo([ins('carne', 1.5, 1.5), ins('pao', 0.2, 1)])!
    expect(a.grupo).toBe('estoque_baixo')
    expect(a.itens.map((i) => i.chave)).toEqual(['estoque_baixo:carne', 'estoque_baixo:pao'])
    expect(a.itens[0].texto).toContain('1,5 kg')
  })
  it('é urgente e usa a permissão de estoque', () => {
    const a = alertaEstoqueBaixo([ins('carne', 1.2, 1.5)])!
    const n = montarNotificacao(a)
    expect(n.urgente).toBe(true)
    expect(paraAparelho([a], 'gestor', null, new Set()).length).toBe(1)
    expect(paraAparelho([a], 'operador', null, new Set()).length).toBe(0)
  })
})

describe('relatório mensal do iFood', () => {
  it('do dia 1 ao 7 avisa se o mês anterior não foi enviado', () => {
    const a = alertaIfood([], '2027-01-03')
    expect(a?.grupo).toBe('ifood_relatorio')
    expect(a?.itens[0]).toEqual({ chave: 'ifood_relatorio:2026-12', texto: 'Envie o relatório do iFood de dezembro (Financeiro → Relatório do iFood).' })
    expect(montarNotificacao(a!).url).toBe('#/financeiro/ifood')
  })
  it('não avisa depois do dia 7, quando já foi enviado ou quando não dá para saber', () => {
    expect(alertaIfood([], '2027-01-08')).toBeNull()
    expect(alertaIfood(['2026-12-01'], '2027-01-03')).toBeNull()
    expect(alertaIfood(null, '2027-01-03')).toBeNull()
    expect(mesAnterior('2027-03-05')).toBe('2027-02-01')
  })
  it('entra na rodada geral e só para quem recebe o tipo ifood', () => {
    const d: Dados = { agora: as(8, 10, '2027-01-02'), contas: [], saldoEmpresa: null, equipamentos: [], leituras: [], limpeza: [], documentos: [], ultimaContagem: '2027-01-01', ifoodImportados: [] }
    const al = calcularAlertas(d, 'geral')
    expect(al.map((x) => x.grupo)).toContain('ifood_relatorio')
    expect(paraAparelho(al, 'operador', null, new Set()).map((x) => x.grupo)).not.toContain('ifood_relatorio')
    expect(paraAparelho(al, 'gestor', { ifood: false }, new Set()).map((x) => x.grupo)).not.toContain('ifood_relatorio')
  })
})
