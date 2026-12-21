// Regras puras da Vigilância sanitária (testadas em regras.test.ts):
// faixa de temperatura, leituras atrasadas, limpeza programada, próxima manutenção e vencimento de documentos.
import { addDays, parseYmd, ymd } from '../../lib/format'

// ───────────── Dia de operação ─────────────

/** Até esta hora da madrugada, ainda conta como o dia anterior (a loja fecha depois da meia-noite). */
export const HORA_VIRADA = 5

/** Data (YYYY-MM-DD) do dia de operação: 00:30 de terça ainda é o turno de segunda. */
export function diaOperacao(agora: Date, horaVirada = HORA_VIRADA): string {
  const d = new Date(agora)
  if (d.getHours() < horaVirada) d.setDate(d.getDate() - 1)
  return ymd(d)
}

// ───────────── Equipamentos e faixa ─────────────

export type TipoEquipamento = 'geladeira' | 'freezer' | 'camara' | 'balcao'
export type Modo = 'refrigeracao' | 'congelamento'
export const NOME_TIPO: Record<TipoEquipamento, string> = { geladeira: 'Geladeira', freezer: 'Freezer', camara: 'Câmara fria', balcao: 'Balcão refrigerado' }
export const NOME_MODO: Record<Modo, string> = { refrigeracao: 'Refrigeração', congelamento: 'Congelamento' }

/** Faixa padrão (pode ser mudada por equipamento). null = sem limite daquele lado. */
export const FAIXA_PADRAO: Record<Modo, { min: number | null; max: number | null }> = {
  refrigeracao: { min: 0, max: 5 },
  congelamento: { min: null, max: -18 },
}
export const modoPadrao = (t: TipoEquipamento): Modo => (t === 'freezer' ? 'congelamento' : 'refrigeracao')

export type Faixa = { min: number | null; max: number | null }

/** true quando o valor está dentro da faixa (limites inclusos). */
export function dentroDaFaixa(valor: number, f: Faixa): boolean {
  if (!Number.isFinite(valor)) return false
  if (f.min != null && valor < f.min) return false
  if (f.max != null && valor > f.max) return false
  return true
}

const n1 = (v: number) => String(+v.toFixed(1)).replace('.', ',')
/** "0 a 5 °C", "-18 °C ou menos", "a partir de 2 °C". */
export function textoFaixa(f: Faixa): string {
  if (f.min != null && f.max != null) return `${n1(f.min)} a ${n1(f.max)} °C`
  if (f.max != null) return `${n1(f.max)} °C ou menos`
  if (f.min != null) return `${n1(f.min)} °C ou mais`
  return 'sem faixa'
}
export const textoTemp = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : `${n1(v)} °C`)

/** Lê "4,5", "-18", "−18 °C" (com vírgula, sinal tipográfico ou unidade). null se não for número. */
export function lerTemperatura(s: string): number | null {
  const t = s.replace(/[−–]/g, '-').replace(/°\s*c?/i, '').replace(',', '.').trim()
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  const v = Number(t)
  return v >= -60 && v <= 60 ? v : null
}

/** Valida o que a cozinha vai gravar. Devolve a mensagem de erro ou null. */
export function validarLeitura(valor: number | null, faixa: Faixa, acao: string, quem: string): string | null {
  if (!quem.trim()) return 'Escreva seu nome em “Quem está medindo”.'
  if (valor == null) return 'Digite a temperatura (ex.: 3 ou -18).'
  if (!dentroDaFaixa(valor, faixa) && acao.trim().length < 3) return 'Temperatura fora da faixa: escreva o que foi feito (ação corretiva).'
  return null
}

// ───────────── Leituras: pendentes e atrasadas ─────────────

export type Turno = 'abertura' | 'fechamento'
export const TURNOS: Turno[] = ['abertura', 'fechamento']
/** Horário-limite de cada leitura (no dia de operação). Fechamento pode passar da meia-noite: "00:30" = 00:30 do dia seguinte. */
export const PRAZO_PADRAO: Record<Turno, string> = { abertura: '19:00', fechamento: '23:59' }

/** Momento-limite da leitura daquele turno no dia de operação. */
export function prazoLeitura(dia: string, turno: Turno, prazos: Record<Turno, string> = PRAZO_PADRAO): Date {
  const [h, m] = prazos[turno].split(':').map(Number)
  const d = parseYmd(dia)
  d.setHours(h, m, 0, 0)
  if (h < HORA_VIRADA) d.setDate(d.getDate() + 1)
  return d
}

export type SituacaoLeitura = 'ok' | 'fora' | 'pendente' | 'atrasada'
export type LeituraMin = { equipamento_id: string; data: string; turno: Turno; valor: number; fora_faixa: boolean; registrado_em: string }

/** Última leitura do equipamento naquele dia e turno (se mediu de novo depois da ação corretiva, vale a mais nova). */
export function ultimaLeitura<T extends LeituraMin>(leituras: T[], equipamentoId: string, dia: string, turno: Turno): T | null {
  let r: T | null = null
  for (const l of leituras) if (l.equipamento_id === equipamentoId && l.data === dia && l.turno === turno && (!r || l.registrado_em > r.registrado_em)) r = l
  return r
}

export function situacaoLeitura(l: LeituraMin | null, dia: string, turno: Turno, agora: Date, prazos?: Record<Turno, string>): SituacaoLeitura {
  if (l) return l.fora_faixa ? 'fora' : 'ok'
  return agora.getTime() > prazoLeitura(dia, turno, prazos).getTime() ? 'atrasada' : 'pendente'
}

/** Turno que a cozinha deve estar medindo agora: abertura até o prazo dela, depois fechamento. */
export function turnoAtual(dia: string, agora: Date, prazos?: Record<Turno, string>): Turno {
  return agora.getTime() <= prazoLeitura(dia, 'abertura', prazos).getTime() ? 'abertura' : 'fechamento'
}

/** Resumo para o painel: quantas leituras faltam e quantas estão atrasadas/fora hoje. */
export function resumoLeituras(equipIds: string[], leituras: LeituraMin[], dia: string, agora: Date, prazos?: Record<Turno, string>) {
  let pendentes = 0, atrasadas = 0, fora = 0, feitas = 0
  for (const id of equipIds) for (const t of TURNOS) {
    const s = situacaoLeitura(ultimaLeitura(leituras, id, dia, t), dia, t, agora, prazos)
    if (s === 'pendente') pendentes++
    else if (s === 'atrasada') atrasadas++
    else { feitas++; if (s === 'fora') fora++ }
  }
  return { pendentes, atrasadas, fora, feitas, total: equipIds.length * 2 }
}

/** Todos os dias do mês "YYYY-MM". */
export function diasDoMes(mes: string): string[] {
  const [y, m] = mes.split('-').map(Number)
  const n = new Date(y, m, 0).getDate()
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)
}

// ───────────── Limpeza programada ─────────────

export type Frequencia = 'diaria' | 'semanal' | 'quinzenal' | 'mensal'
export const NOME_FREQ: Record<Frequencia, string> = { diaria: 'Diária', semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal' }

/** Data até quando a tarefa precisa ser feita de novo. */
export function proximaLimpeza(ultima: string, f: Frequencia): string {
  if (f === 'diaria') return addDays(ultima, 1)
  if (f === 'semanal') return addDays(ultima, 7)
  if (f === 'quinzenal') return addDays(ultima, 15)
  return somarMeses(ultima, 1)
}

export type SituacaoPrazo = 'em_dia' | 'hoje' | 'atrasada' | 'nunca'
/** Situação da tarefa de limpeza no dia: feita hoje/em dia, vence hoje, atrasada ou nunca registrada. */
export function situacaoLimpeza(ultima: string | null, f: Frequencia, dia: string): { situacao: SituacaoPrazo; proxima: string | null; feitaHoje: boolean } {
  if (!ultima) return { situacao: 'nunca', proxima: null, feitaHoje: false }
  const proxima = proximaLimpeza(ultima, f)
  const feitaHoje = ultima === dia
  if (feitaHoje || proxima > dia) return { situacao: 'em_dia', proxima, feitaHoje }
  if (proxima === dia) return { situacao: 'hoje', proxima, feitaHoje }
  return { situacao: 'atrasada', proxima, feitaHoje }
}

// ───────────── Manutenção ─────────────

/** Soma meses mantendo o fim do mês: 31/01 + 1 mês = 28/02 (ou 29). */
export function somarMeses(dia: string, meses: number): string {
  const d = parseYmd(dia)
  const alvo = new Date(d.getFullYear(), d.getMonth() + meses, 1)
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
  alvo.setDate(Math.min(d.getDate(), ultimoDia))
  return ymd(alvo)
}

/**
 * Próxima manutenção: última feita + periodicidade (meses). Sem nenhuma feita, vale a data marcada
 * na mão (`primeira`); sem as duas, não há como saber (null).
 */
export function proximaManutencao(ultima: string | null, periodicidadeMeses: number | null, primeira: string | null): string | null {
  if (ultima && periodicidadeMeses && periodicidadeMeses > 0) return somarMeses(ultima, periodicidadeMeses)
  if (!ultima) return primeira
  return null
}

export type Alerta = 'vencido' | 'perto' | 'ok' | 'sem_data'
/** Alerta de prazo (manutenção ou documento): vencido, vence dentro do aviso, em dia ou sem data. */
export function alertaPrazo(vence: string | null, hoje: string, avisoDias: number): { alerta: Alerta; dias: number | null } {
  if (!vence) return { alerta: 'sem_data', dias: null }
  const dias = Math.round((parseYmd(vence).getTime() - parseYmd(hoje).getTime()) / 86_400_000)
  if (dias < 0) return { alerta: 'vencido', dias }
  if (dias <= Math.max(0, avisoDias)) return { alerta: 'perto', dias }
  return { alerta: 'ok', dias }
}

/** "venceu há 3 dias", "vence hoje", "vence em 12 dias". */
export function textoDias(dias: number | null): string {
  if (dias == null) return 'sem data'
  if (dias < 0) return `venceu há ${-dias} dia${dias === -1 ? '' : 's'}`
  if (dias === 0) return 'vence hoje'
  return `vence em ${dias} dia${dias === 1 ? '' : 's'}`
}

// ───────────── Documentos ─────────────

export type TipoDocumento = 'alvara' | 'licenca_sanitaria' | 'dedetizacao' | 'aso' | 'caixa_dagua' | 'outro'
export const NOME_DOC: Record<TipoDocumento, string> = {
  alvara: 'Alvará de funcionamento',
  licenca_sanitaria: 'Licença sanitária',
  dedetizacao: 'Certificado de dedetização',
  aso: 'Saúde do manipulador (ASO)',
  caixa_dagua: 'Laudo da caixa d’água',
  outro: 'Outro documento',
}

/** Ordena para mostrar primeiro o que mais precisa de atenção. */
export const PESO_ALERTA: Record<Alerta, number> = { vencido: 0, perto: 1, sem_data: 2, ok: 3 }

/** Iniciais para a planilha impressa: "Ana Souza" → "AS". */
export function iniciais(nome: string | null | undefined): string {
  const p = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (!p.length) return '—'
  return (p.length === 1 ? p[0].slice(0, 3) : p[0][0] + p[p.length - 1][0]).toUpperCase()
}
