// Tipos e rótulos do módulo Equipe (colaboradores, escala e pagamentos).
import type { Tables } from '../../lib/supabase'

export type Vinculo = 'mensal' | 'diarista' | 'freelancer' | 'motoboy'
export type Frequencia = 'diario' | 'semanal' | 'quinzenal' | 'mensal'
export type Turno = 'almoco' | 'tarde' | 'noite' | 'integral'
export type StatusEscala = 'previsto' | 'presente' | 'falta' | 'folga' | 'ferias' | 'atestado'
export type StatusPagamento = 'aberto' | 'pago' | 'cancelado'

export type Colaborador = Omit<Tables<'colaboradores'>, 'vinculo' | 'pagamento_frequencia' | 'created_at' | 'updated_at'> & {
  vinculo: Vinculo
  pagamento_frequencia: Frequencia
}
export type Escala = Omit<Tables<'escala'>, 'turno' | 'status' | 'created_at'> & { turno: Turno; status: StatusEscala }
export type PagamentoEquipe = Omit<Tables<'pagamentos_equipe'>, 'status' | 'created_at'> & {
  status: StatusPagamento
  /** Situação da conta a pagar vinculada (para saber se a baixa veio do extrato). */
  conta?: { status: string; pago_automaticamente: boolean; data_pagamento: string | null } | null
}
export type MovimentoPix = { id: string; data: string; descricao: string | null; valor: number; grupo: string | null }

export const VINCULOS: Record<Vinculo, string> = { mensal: 'Mensal (salário)', diarista: 'Diarista', freelancer: 'Freelancer', motoboy: 'Motoboy' }
export const FREQUENCIAS: Record<Frequencia, string> = { diario: 'Diário', semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal' }
export const TURNOS: Record<Turno, string> = { almoco: 'Almoço', tarde: 'Tarde', noite: 'Noite', integral: 'Integral' }
export const TURNOS_ORDEM: Turno[] = ['almoco', 'tarde', 'noite', 'integral']
export const HORARIO_PADRAO: Record<Turno, [string, string]> = {
  almoco: ['11:00', '15:00'],
  tarde: ['15:00', '18:00'],
  noite: ['18:00', '23:30'],
  integral: ['11:00', '23:00'],
}
export const STATUS: Record<StatusEscala, string> = {
  previsto: 'Previsto', presente: 'Presente', falta: 'Falta', folga: 'Folga', ferias: 'Férias', atestado: 'Atestado',
}
export const STATUS_ORDEM: StatusEscala[] = ['previsto', 'presente', 'falta', 'folga', 'ferias', 'atestado']
/** Dias da semana começando na segunda (índice 0 = segunda). */
export const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
export const DIAS_SEMANA_LONGO = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Quem recebe por dia trabalhado (o resto recebe salário). */
export const recebePorDia = (v: Vinculo) => v !== 'mensal'
