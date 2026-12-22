// DADOS DE EXEMPLO (inventados) para o modo demonstração. Não são pessoas nem valores da Grillato.
import { addDays, today } from '../../lib/format'
import { inicioMes, inicioSemana } from './calendario'
import { dataPrevista } from './pagamento'
import type { Colaborador, Escala, MovimentoPix, PagamentoEquipe, StatusEscala, Turno } from './tipos'

export type DemoStore = { colaboradores: Colaborador[]; escala: Escala[]; pagamentos: PagamentoEquipe[]; extrato: MovimentoPix[] }

const base = { funcao: null, telefone: null, observacoes: null, ativo: true, chave_pix: null, valor_diaria: null, salario_mensal: null, dia_pagamento: null, dia_semana_pagamento: null }

export function criarDemo(): DemoStore {
  const hoje = today()
  const seg = inicioSemana(hoje)
  const colaboradores: Colaborador[] = [
    { ...base, id: 'demo-1', nome: 'Marcos Exemplo', funcao: 'Chapeiro', vinculo: 'mensal', salario_mensal: 1800, dia_pagamento: 5, pagamento_frequencia: 'mensal', cor: '#e8251a', chave_pix: 'marcos.exemplo@pix.demo', telefone: '(00) 90000-0001' },
    { ...base, id: 'demo-2', nome: 'Bia Exemplo', funcao: 'Atendente', vinculo: 'diarista', valor_diaria: 70, pagamento_frequencia: 'semanal', dia_semana_pagamento: 2, cor: '#0b5cad', chave_pix: '000.000.000-00' },
    { ...base, id: 'demo-3', nome: 'Téo Exemplo', funcao: 'Entregas', vinculo: 'motoboy', valor_diaria: 60, pagamento_frequencia: 'semanal', dia_semana_pagamento: 2, cor: '#0f7b3c', chave_pix: '(00) 90000-0003' },
    { ...base, id: 'demo-4', nome: 'Lu Exemplo', funcao: 'Montagem (sábado)', vinculo: 'freelancer', valor_diaria: 90, pagamento_frequencia: 'diario', cor: '#8a4fd8' },
    { ...base, id: 'demo-5', nome: 'Rui Exemplo', funcao: 'Ajudante (saiu)', vinculo: 'diarista', valor_diaria: 65, pagamento_frequencia: 'semanal', cor: '#a35a00', ativo: false },
  ]
  // Dias fixos (0 = segunda): chapeiro ter–dom, atendente qui–dom, motoboy sex–dom, freelancer sábado.
  const fixos: [string, number[], Turno, string, string][] = [
    ['demo-1', [1, 2, 3, 4, 5, 6], 'noite', '17:30', '23:30'],
    ['demo-2', [3, 4, 5, 6], 'noite', '18:00', '23:30'],
    ['demo-3', [4, 5, 6], 'noite', '18:30', '23:30'],
    ['demo-4', [5], 'noite', '18:00', '23:30'],
  ]
  const especiais: Record<string, StatusEscala> = {
    [`demo-2|${addDays(seg, -10)}`]: 'falta',
    [`demo-3|${addDays(seg, -2)}`]: 'folga',
    [`demo-1|${addDays(seg, -5)}`]: 'atestado',
    [`demo-1|${addDays(seg, 15)}`]: 'ferias',
    [`demo-1|${addDays(seg, 16)}`]: 'ferias',
  }
  const escala: Escala[] = []
  let n = 0
  for (let s = -3; s <= 3; s++) {
    for (const [cid, dias, turno, ini, fim] of fixos) {
      for (const d of dias) {
        const data = addDays(seg, s * 7 + d)
        // Na semana atual, os dias passados ficam sem marcação para mostrar o lembrete.
        const passado = data < hoje
        let status: StatusEscala = passado && data < seg ? 'presente' : 'previsto'
        if (passado && data >= seg && n % 2 === 0) status = 'presente'
        status = especiais[`${cid}|${data}`] ?? status
        escala.push({ id: `demo-e${++n}`, colaborador_id: cid, data, turno, hora_inicio: ini, hora_fim: fim, status, valor: null, pagamento_id: null, observacao: null })
      }
    }
  }
  // Sexta-feira com reforço no almoço (motoboy, valor do dia diferente).
  escala.push({ id: `demo-e${++n}`, colaborador_id: 'demo-3', data: addDays(seg, 4), turno: 'almoco', hora_inicio: '11:00', hora_fim: '14:30', status: 'previsto', valor: 45, pagamento_id: null, observacao: 'Reforço no almoço' })

  // Pagamentos: duas semanas atrás (atendente pago pelo extrato; motoboy pago à mão), semana passada em aberto, salário do mês passado pago.
  const pagamentos: PagamentoEquipe[] = []
  const extrato: MovimentoPix[] = []
  const semana = (k: number) => ({ ini: addDays(seg, -7 * k), fim: addDays(seg, -7 * k + 6) })
  const gerar = (id: string, cid: string, p: { ini: string; fim: string }, status: 'aberto' | 'pago', auto: boolean) => {
    const linhas = escala.filter((e) => e.colaborador_id === cid && e.data >= p.ini && e.data <= p.fim && e.status === 'presente')
    const c = colaboradores.find((x) => x.id === cid)!
    const valor = linhas.reduce((s, e) => s + (e.valor ?? c.valor_diaria ?? 0), 0)
    const prev = dataPrevista(c, p.fim)
    for (const e of linhas) e.pagamento_id = id
    const extratoId = auto ? `demo-x-${id}` : null
    if (auto) extrato.push({ id: extratoId!, data: addDays(prev, 1), descricao: `PIX ENVIADO ${c.nome.toUpperCase()}`, valor: -valor, grupo: 'equipe' })
    pagamentos.push({ id, colaborador_id: cid, periodo_ini: p.ini, periodo_fim: p.fim, valor, data_prevista: prev, data_pagamento: status === 'pago' ? addDays(prev, auto ? 1 : 0) : null, status, conta_a_pagar_id: null, extrato_id: extratoId, observacao: null, conta: null })
  }
  gerar('demo-p1', 'demo-2', semana(2), 'pago', true)
  gerar('demo-p2', 'demo-3', semana(2), 'pago', false)
  gerar('demo-p3', 'demo-2', semana(1), 'aberto', false)
  const mesPassadoFim = addDays(inicioMes(hoje), -1)
  const prevSal = dataPrevista(colaboradores[0], mesPassadoFim)
  pagamentos.push({ id: 'demo-p4', colaborador_id: 'demo-1', periodo_ini: inicioMes(mesPassadoFim), periodo_fim: mesPassadoFim, valor: 1800, data_prevista: prevSal, data_pagamento: prevSal, status: prevSal <= hoje ? 'pago' : 'aberto', conta_a_pagar_id: null, extrato_id: prevSal <= hoje ? 'demo-x-sal' : null, observacao: null, conta: null })
  if (prevSal <= hoje) extrato.push({ id: 'demo-x-sal', data: prevSal, descricao: 'PIX ENVIADO MARCOS EXEMPLO', valor: -1800, grupo: 'equipe' })
  extrato.push({ id: 'demo-x-vale', data: addDays(hoje, -12), descricao: 'PIX ENVIADO MARCOS EXEMPLO (vale)', valor: -200, grupo: null })
  extrato.push({ id: 'demo-x-lu', data: addDays(seg, -8), descricao: 'Pix enviado · Lu Exemplo', valor: -90, grupo: null })
  return { colaboradores, escala, pagamentos, extrato }
}
