import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { addDays, dateBR, today } from '../../lib/format'
import { Notice } from '../../ui/components'
import { MIGRACAO, type Origem } from './api'
import { inicioSemana } from './regras'

/** Cozinha/balcão (operador) não vê dinheiro. No modo demonstração dá para alternar a visão. */
export function useGestor(): { gestor: boolean; demo: boolean } {
  const { role, demo } = useAuth()
  return { gestor: role !== 'operador', demo }
}

export function OrigemAviso({ origem }: { origem: Origem }) {
  if (origem === 'sem_migracao') {
    return (
      <Notice tone="red">
        Esta tela ainda não funciona: falta aplicar a atualização do banco <code>{MIGRACAO}</code>. Nada foi gravado.
        Peça ao responsável pelo sistema para aplicar; depois é só recarregar a página.
      </Notice>
    )
  }
  return null
}

export function SoGestor() {
  return <Notice>Esta tela mostra valores de pagamento e é só para o gestor. Na cozinha, use <a href="#/entregas/dia">Entregas do dia</a>.</Notice>
}

const NOME_KEY = 'gos-entregas-quem'
export function lerQuem(): string { try { return localStorage.getItem(NOME_KEY) ?? '' } catch { return '' } }
export function gravarQuem(v: string) { try { localStorage.setItem(NOME_KEY, v) } catch { /* sem armazenamento */ } }

export function DiaNav({ data, setData }: { data: string; setData: (d: string) => void }) {
  const ehHoje = data === today()
  return (
    <div className="ent-data">
      <button className="btn ghost" onClick={() => setData(addDays(data, -1))} aria-label="Dia anterior">‹</button>
      <input type="date" value={data} max={today()} onChange={(e) => e.target.value && setData(e.target.value)} aria-label="Data" />
      <button className="btn ghost" onClick={() => setData(addDays(data, 1))} disabled={ehHoje} aria-label="Próximo dia">›</button>
      {!ehHoje && <button className="btn ghost" onClick={() => setData(today())}>Hoje</button>}
    </div>
  )
}

export type Intervalo = { ini: string; fim: string }
type Atalho = 'semana' | 'semana_passada' | '30d' | 'livre'

export function intervaloDe(a: Atalho, hoje = today()): Intervalo {
  const seg = inicioSemana(hoje)
  if (a === 'semana') return { ini: seg, fim: hoje }
  if (a === 'semana_passada') return { ini: addDays(seg, -7), fim: addDays(seg, -1) }
  return { ini: addDays(hoje, -29), fim: hoje }
}

export function PeriodoSel({ valor, onChange, padrao = 'semana' }: { valor: Intervalo; onChange: (v: Intervalo) => void; padrao?: Atalho }) {
  const [a, setA] = useState<Atalho>(padrao)
  const escolher = (x: Atalho) => { setA(x); if (x !== 'livre') onChange(intervaloDe(x)) }
  return (
    <div className="ent-periodo">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={a === 'semana'} onClick={() => escolher('semana')}>Esta semana</button>
        <button role="tab" aria-selected={a === 'semana_passada'} onClick={() => escolher('semana_passada')}>Semana passada</button>
        <button role="tab" aria-selected={a === '30d'} onClick={() => escolher('30d')}>30 dias</button>
        <button role="tab" aria-selected={a === 'livre'} onClick={() => escolher('livre')}>Escolher</button>
      </div>
      {a === 'livre' ? (
        <div className="ent-linha">
          <label className="field">De<input type="date" value={valor.ini} max={valor.fim} onChange={(e) => e.target.value && onChange({ ...valor, ini: e.target.value })} /></label>
          <label className="field">Até<input type="date" value={valor.fim} min={valor.ini} max={today()} onChange={(e) => e.target.value && onChange({ ...valor, fim: e.target.value })} /></label>
        </div>
      ) : (
        <p className="ent-mute">{dateBR(valor.ini)} a {dateBR(valor.fim)}</p>
      )}
    </div>
  )
}

export const NOME_CANAL: Record<string, string> = { ifood: 'iFood', anotaai: 'Anota Aí', whatsapp: 'WhatsApp', balcao: 'Balcão', outro: 'Outro' }
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
/** Número do pedido encurtado (os ids do Anota Aí são longos). */
export const curto = (n: string | null) => (n ? (n.length > 8 ? `…${n.slice(-6)}` : n) : 'avulsa')
export const erroMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
