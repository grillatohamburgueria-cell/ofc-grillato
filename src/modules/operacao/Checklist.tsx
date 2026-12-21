import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead } from '../../ui/components'
import { addDays, dateBR, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import {
  desmarcarItem, excluirItemChecklist, gravarResponsavel, lerResponsavel, listarChecklist, marcarItem, salvarItemChecklist, usarChecklistSugerido,
  type ItemChecklist, type Turno,
} from './api'
import { OrigemAviso } from './Etiquetas'

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export default function Checklist() {
  const [data, setData] = useState(today())
  const [turno, setTurno] = useState<Turno>(() => (new Date().getHours() >= 21 ? 'fechamento' : 'abertura'))
  const [quem, setQuem] = useState(lerResponsavel)
  const [editando, setEditando] = useState(false)
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const st = useAsync(() => listarChecklist(data), [data])

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null

  const { itens, registros, origem } = st.data
  const doTurno = itens.filter((i) => i.turno === turno)
  const feito = new Map(registros.map((r) => [r.itemId, r]))
  const nFeitos = doTurno.filter((i) => feito.has(i.id)).length
  const ehHoje = data === today()

  const alternar = async (i: ItemChecklist) => {
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem está fazendo” antes de marcar.')
    setErro(undefined); setOcupado(i.id)
    try {
      gravarResponsavel(quem.trim())
      if (feito.has(i.id)) await desmarcarItem(i.id, data)
      else await marcarItem(i.id, data, quem)
      st.reload()
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)) } finally { setOcupado(null) }
  }

  return (
    <div className="op">
      <PageHead title="Checklist do turno" sub="O que precisa ser feito na abertura e no fechamento. Cada item marcado fica com o nome de quem fez e a hora." />
      <OrigemAviso origem={origem} o_que="As marcações e os itens" />
      <Card>
        <div className="op-barra">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={turno === 'abertura'} onClick={() => setTurno('abertura')}>Abertura</button>
            <button role="tab" aria-selected={turno === 'fechamento'} onClick={() => setTurno('fechamento')}>Fechamento</button>
          </div>
          <div className="op-data">
            <button className="btn ghost op-mini" onClick={() => setData(addDays(data, -1))} aria-label="Dia anterior">‹</button>
            <span>{ehHoje ? 'Hoje' : dateBR(data)}</span>
            <button className="btn ghost op-mini" onClick={() => setData(addDays(data, 1))} disabled={ehHoje} aria-label="Próximo dia">›</button>
          </div>
        </div>
        {!editando && (
          <>
            <label className="field op-quem"><span>Quem está fazendo</span><input value={quem} maxLength={40} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" /></label>
            {erro && <Notice tone="red">{erro}</Notice>}
            {!doTurno.length ? (
              <Empty>
                Nenhum item no checklist de {turno}.{' '}
                {!itens.length && <button className="btn op-mini" onClick={async () => { await usarChecklistSugerido(); st.reload() }}>Começar com a lista sugerida</button>}
              </Empty>
            ) : (
              <>
                <div className="op-progresso" role="progressbar" aria-valuemin={0} aria-valuemax={doTurno.length} aria-valuenow={nFeitos} aria-label="Itens feitos">
                  <span style={{ width: `${(100 * nFeitos) / doTurno.length}%` }} />
                </div>
                <p className="op-legenda">{nFeitos} de {doTurno.length} feitos{nFeitos === doTurno.length ? ' — checklist completo!' : ''}</p>
                <ul className="op-check">
                  {doTurno.map((i) => {
                    const r = feito.get(i.id)
                    return (
                      <li key={i.id} className={r ? 'feito' : ''}>
                        <label>
                          <input type="checkbox" checked={!!r} disabled={ocupado === i.id} onChange={() => alternar(i)} />
                          <span>
                            {i.texto}
                            {r && <small className="op-sub">Feito por {r.feitoPor ?? 'alguém sem nome'} às {hora(r.feitoEm)}</small>}
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </>
        )}
        {editando && <EditorItens itens={doTurno} turno={turno} onMudou={st.reload} />}
        <div className="op-botoes">
          <button className="btn ghost op-mini" onClick={() => setEditando(!editando)}>{editando ? 'Voltar ao checklist' : 'Editar itens'}</button>
        </div>
      </Card>
    </div>
  )
}

function EditorItens({ itens, turno, onMudou }: { itens: ItemChecklist[]; turno: Turno; onMudou: () => void }) {
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState<string>()
  const rodar = async (f: () => Promise<void>) => {
    setErro(undefined)
    try { await f(); onMudou() } catch (e) { setErro(e instanceof Error ? e.message : String(e)) }
  }
  const mover = (i: number, d: -1 | 1) => rodar(async () => {
    const a = itens[i]; const b = itens[i + d]
    if (!a || !b) return
    // Renumera para garantir ordem única e troca os dois de lugar.
    const lista = itens.map((x, k) => ({ ...x, ordem: k }))
    lista[i].ordem = i + d; lista[i + d].ordem = i
    for (const x of lista) if (x.ordem !== itens.find((y) => y.id === x.id)?.ordem) await salvarItemChecklist(x)
  })
  return (
    <div>
      <ul className="op-edit">
        {itens.map((i, k) => (
          <li key={i.id}>
            <input defaultValue={i.texto} maxLength={160} aria-label="Texto do item" onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== i.texto) rodar(() => salvarItemChecklist({ ...i, texto: e.target.value })) }} />
            <button className="btn ghost op-mini" onClick={() => mover(k, -1)} disabled={k === 0} aria-label="Subir">↑</button>
            <button className="btn ghost op-mini" onClick={() => mover(k, 1)} disabled={k === itens.length - 1} aria-label="Descer">↓</button>
            <button className="btn ghost op-mini" onClick={() => { if (confirm('Remover este item do checklist?')) rodar(() => excluirItemChecklist(i.id)) }}>Remover</button>
          </li>
        ))}
      </ul>
      <div className="op-add">
        <label className="field"><span>Novo item de {turno}</span><input value={novo} maxLength={160} onChange={(e) => setNovo(e.target.value)} placeholder="ex.: Conferir troco do caixa" /></label>
        <button className="btn" onClick={() => { if (novo.trim()) rodar(async () => { await salvarItemChecklist({ turno, texto: novo, ordem: (itens.at(-1)?.ordem ?? -1) + 1 }); setNovo('') }) }}>Adicionar</button>
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
      <p className="op-legenda">Para mudar o texto, edite e toque fora do campo. Remover um item não apaga o que já foi marcado em dias anteriores.</p>
    </div>
  )
}
