// Resumo da Vigilância sanitária para a tela inicial do módulo e para o Painel da cozinha.
import { addDays, today } from '../../lib/format'
import { listar, listarEquipamentos, listarLeituras, listarTarefas, ultimasLimpezas, type Equipamento, type Leitura, type Origem } from './api'
import { alertaPrazo, diaOperacao, proximaManutencao, resumoLeituras, situacaoLeitura, situacaoLimpeza, turnoAtual, ultimaLeitura, type Alerta, type SituacaoLeitura, type Turno } from './regras'

export type ResumoSanitario = {
  dia: string
  turno: Turno
  origem: Origem
  temperatura: ReturnType<typeof resumoLeituras> & { equipamentos: { e: Equipamento; turno: Turno; situacao: SituacaoLeitura; ultima: Leitura | null }[] }
  limpeza: { total: number; atrasadas: number; paraHoje: number; feitasHoje: number }
  /** null quando a conta não pode ver (operador) */
  manutencao: { vencidas: number; perto: number; semData: number } | null
  documentos: { vencidos: number; perto: number } | null
}

const contar = (as: Alerta[]) => ({ vencidos: as.filter((a) => a === 'vencido').length, perto: as.filter((a) => a === 'perto').length, semData: as.filter((a) => a === 'sem_data').length })

export async function carregarResumoSanitario(agora = new Date(), completo = true): Promise<ResumoSanitario> {
  const dia = diaOperacao(agora)
  const hoje = today()
  const [eq, le, ta, li, ma, mr, dc] = await Promise.all([
    listarEquipamentos(), listarLeituras(dia, dia), listarTarefas(), ultimasLimpezas(dia, addDays(dia, -62)),
    completo ? listar('manutencoes', [{ col: 'ativo', op: 'eq', v: true }]) : null,
    completo ? listar('manutencoes_registros') : null,
    completo ? listar('documentos_validade', [{ col: 'ativo', op: 'eq', v: true }]) : null,
  ])
  const turno = turnoAtual(dia, agora)
  const ids = eq.itens.map((e) => e.id)
  const temperatura = {
    ...resumoLeituras(ids, le.itens, dia, agora),
    equipamentos: eq.itens.map((e) => {
      // Mostra o turno atual; se a abertura ficou sem leitura, ela continua aparecendo como atrasada.
      const abertura = situacaoLeitura(ultimaLeitura(le.itens, e.id, dia, 'abertura'), dia, 'abertura', agora)
      const t: Turno = turno === 'fechamento' && abertura === 'atrasada' ? 'abertura' : turno
      const ultima = ultimaLeitura(le.itens, e.id, dia, t)
      return { e, turno: t, situacao: situacaoLeitura(ultima, dia, t, agora), ultima }
    }),
  }
  const sl = ta.itens.map((t) => situacaoLimpeza(li.ultima.get(t.id)?.data ?? null, t.frequencia, dia))
  const limpeza = { total: sl.length, atrasadas: sl.filter((s) => s.situacao === 'atrasada' || s.situacao === 'nunca').length, paraHoje: sl.filter((s) => s.situacao === 'hoje').length, feitasHoje: sl.filter((s) => s.feitaHoje).length }

  let manutencao: ResumoSanitario['manutencao'] = null
  if (ma && mr && !ma.bloqueado && !mr.bloqueado) {
    const c = contar(ma.itens.map((m) => {
      const ult = mr.itens.filter((r) => r.manutencao_id === m.id).reduce<string | null>((u, r) => (!u || r.data > u ? r.data : u), null)
      return alertaPrazo(proximaManutencao(ult, m.periodicidade_meses, m.primeira_data), hoje, m.aviso_dias).alerta
    }))
    manutencao = { vencidas: c.vencidos, perto: c.perto, semData: c.semData }
  }
  let documentos: ResumoSanitario['documentos'] = null
  if (dc && !dc.bloqueado) {
    const c = contar(dc.itens.map((d) => alertaPrazo(d.validade, hoje, d.aviso_dias).alerta))
    documentos = { vencidos: c.vencidos, perto: c.perto }
  }
  return { dia, turno, origem: eq.origem, temperatura, limpeza, manutencao, documentos }
}
