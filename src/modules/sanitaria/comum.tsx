import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Badge, Notice } from '../../ui/components'
import { isDemo } from '../../lib/demo'
import type { Origem } from './api'
import type { Alerta, SituacaoLeitura, SituacaoPrazo } from './regras'
import { textoDias } from './regras'

export function OrigemAviso({ origem, bloqueado, o_que }: { origem: Origem; bloqueado?: boolean; o_que: string }) {
  if (bloqueado) return <Notice>Sua conta não pode ver {o_que.toLowerCase()}. Isso fica com o gestor.</Notice>
  if (origem === 'local') return <Notice>{o_que} ficam guardados só neste aparelho por enquanto: o banco ainda não tem as tabelas da Vigilância sanitária (o gestor precisa aplicar a atualização). Em outro celular ou tablet eles não aparecem.</Notice>
  return null
}

/** Hora atual que se atualiza sozinha (para prazos e "atrasada"). */
export function useAgora(ms = 30_000): Date {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), ms); return () => clearInterval(t) }, [ms])
  return agora
}

const LEITURA: Record<SituacaoLeitura, { t: string; tone: 'red' | 'ok' | 'warn' | 'mute' }> = {
  ok: { t: 'Dentro da faixa', tone: 'ok' },
  fora: { t: 'Fora da faixa', tone: 'red' },
  pendente: { t: 'Falta medir', tone: 'mute' },
  atrasada: { t: 'Atrasada', tone: 'red' },
}
export const BadgeLeitura = ({ s }: { s: SituacaoLeitura }) => <Badge tone={LEITURA[s].tone}>{LEITURA[s].t}</Badge>

const PRAZO: Record<SituacaoPrazo, { t: string; tone: 'red' | 'ok' | 'warn' | 'mute' }> = {
  em_dia: { t: 'Em dia', tone: 'ok' },
  hoje: { t: 'Fazer hoje', tone: 'warn' },
  atrasada: { t: 'Atrasada', tone: 'red' },
  nunca: { t: 'Sem registro', tone: 'warn' },
}
export const BadgePrazo = ({ s }: { s: SituacaoPrazo }) => <Badge tone={PRAZO[s].tone}>{PRAZO[s].t}</Badge>

export function BadgeAlerta({ a, dias }: { a: Alerta; dias: number | null }) {
  if (a === 'sem_data') return <Badge tone="warn">Sem data</Badge>
  if (a === 'vencido') return <Badge tone="red">{textoDias(dias)}</Badge>
  if (a === 'perto') return <Badge tone="warn">{textoDias(dias)}</Badge>
  return <Badge tone="ok">{textoDias(dias)}</Badge>
}

export function CampoQuem({ valor, onChange, rotulo = 'Quem está fazendo' }: { valor: string; onChange: (v: string) => void; rotulo?: string }) {
  return (
    <label className="field san-quem"><span>{rotulo}</span>
      <input value={valor} maxLength={60} autoComplete="name" onChange={(e) => onChange(e.target.value)} placeholder="Seu nome" />
    </label>
  )
}

/** Fica escondida na tela; na impressão, é a única coisa que aparece. */
export function AreaImpressao({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="san-impressao" aria-hidden="true">
      {isDemo() && <p className="san-imp-demo">DADOS DE EXEMPLO (modo demonstração): não são registros reais.</p>}
      {children}
    </div>,
    document.body,
  )
}

export function imprimir(orientacao: 'portrait' | 'landscape') {
  const estilo = document.createElement('style')
  estilo.textContent = `@page { size: A4 ${orientacao}; margin: 10mm; }`
  document.head.appendChild(estilo)
  document.body.classList.add('san-imprimindo')
  let feito = false
  const fim = () => {
    if (feito) return
    feito = true
    estilo.remove()
    document.body.classList.remove('san-imprimindo')
    window.removeEventListener('afterprint', fim)
  }
  window.addEventListener('afterprint', fim)
  window.print()
  setTimeout(fim, 1000) // navegadores que não disparam afterprint
}

export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
export const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const textoMes = (mes: string) => { const [y, m] = mes.split('-').map(Number); return `${NOMES_MES[m - 1]} de ${y}` }
/** Últimos 12 meses ("YYYY-MM"), do mais novo para o mais antigo. */
export function ultimosMeses(hoje: string, n = 12): string[] {
  const [y, m] = hoje.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => { const d = new Date(y, m - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
}
export const erroTexto = (e: unknown) => (e instanceof Error ? e.message : String(e))
