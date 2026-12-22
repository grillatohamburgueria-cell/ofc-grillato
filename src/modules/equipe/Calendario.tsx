import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorBox, Loading, Notice, PageHead } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { addDays, dateBR, money, parseYmd, today } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import {
  addMeses, cobertura, copiarSemanaAnterior, diaDaSemana, diasDaSemana, gerarEscalaRepetida, gradeMes, hora, indexarEscala,
  inicioSemana, proximoStatus, TURNOS_COBERTURA, type FaltaGente, type Necessidade, type PadraoDia,
} from './calendario'
import { assinarMudancas, excluirTurno, inserirTurnos, listarColaboradores, listarEscala, mudarStatus, salvarTurno, type TurnoForm } from './api'
import {
  DIAS_SEMANA, DIAS_SEMANA_LONGO, HORARIO_PADRAO, MESES, STATUS, STATUS_ORDEM, TURNOS, TURNOS_ORDEM,
  type Colaborador, type Escala, type StatusEscala, type Turno,
} from './tipos'
import { Modal, Pessoa, lerNumero, mostrarNumero, useLocal } from './ui'
import { DiaristaRapida } from './DiaristaRapida'
import './equipe.css'

/** Pessoas necessárias por padrão (editável na tela; fica salvo neste navegador). 0 = segunda. */
const NECESSIDADE_PADRAO: Necessidade = { 0: { noite: 1 }, 1: { noite: 1 }, 2: { noite: 1 }, 3: { noite: 2 }, 4: { noite: 2 }, 5: { noite: 2 }, 6: { noite: 2 } }
const TURNO_CURTO: Record<Turno, string> = { almoco: 'Almoço', tarde: 'Tarde', noite: 'Noite', integral: 'Integral' }
const ICONE: Record<StatusEscala, string> = { previsto: '', presente: '✓', falta: '✕', folga: '–', ferias: '☀', atestado: '✚' }

type Editando = { turno: Partial<Escala> & { colaborador_id: string; data: string } } | null

export default function Calendario() {
  const demo = isDemo()
  const hoje = today()
  const [modo, setModo] = useState<'semana' | 'mes'>('semana')
  const [ref, setRef] = useState(hoje)
  const [editando, setEditando] = useState<Editando>(null)
  const [diaAberto, setDiaAberto] = useState<string | null>(null)
  const [painel, setPainel] = useState<'padrao' | 'necessidade' | 'diarista' | null>(null)
  /** Pessoas cadastradas agora há pouco (aparecem já, antes da lista recarregar). */
  const [recemCriados, setRecemCriados] = useState<Colaborador[]>([])
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red' | 'info'; texto: string } | null>(null)
  const [necessidade, setNecessidade] = useLocal<Necessidade>(demo ? 'gos-equipe-necessidade-demo' : 'gos-equipe-necessidade-v1', NECESSIDADE_PADRAO)

  const semana = useMemo(() => diasDaSemana(ref), [ref])
  const grade = useMemo(() => gradeMes(ref), [ref])
  const [ini, fim] = modo === 'semana' ? [addDays(semana[0], -7), semana[6]] : [grade[0][0].data, grade.at(-1)!.at(-1)!.data]

  const colabsCarregados = useAsync(listarColaboradores, [])
  const colabs = useMemo(() => {
    const d = colabsCarregados.data
    if (!d) return colabsCarregados
    const faltam = recemCriados.filter((n) => !d.some((c) => c.id === n.id))
    return { ...colabsCarregados, data: faltam.length ? [...d, ...faltam] : d }
  }, [colabsCarregados, recemCriados])
  const novaPessoa = (c: Colaborador) => { setRecemCriados((l) => [...l.filter((x) => x.id !== c.id), c]); colabsCarregados.reload() }
  const escala = useAsync(() => listarEscala(ini, fim), [ini, fim])
  const [otim, setOtim] = useState<Record<string, StatusEscala>>({})
  useEffect(() => setOtim({}), [escala.data])
  useEffect(() => assinarMudancas(['escala'], escala.reload), [ini, fim]) // eslint-disable-line react-hooks/exhaustive-deps

  const linhas = useMemo(() => (escala.data ?? []).map((e) => (otim[e.id] ? { ...e, status: otim[e.id] } : e)), [escala.data, otim])
  const idx = useMemo(() => indexarEscala(linhas), [linhas])
  const ativosIds = useMemo(() => new Set((colabs.data ?? []).filter((c) => c.ativo).map((c) => c.id)), [colabs.data])
  const visiveis = modo === 'semana' ? semana : grade.flat().map((d) => d.data)
  const faltas = useMemo(() => cobertura(linhas, visiveis, necessidade, ativosIds), [linhas, visiveis.join(), necessidade, ativosIds]) // eslint-disable-line react-hooks/exhaustive-deps
  const porId = useMemo(() => new Map((colabs.data ?? []).map((c) => [c.id, c])), [colabs.data])
  const pessoas = useMemo(() => {
    const comTurno = new Set(linhas.filter((e) => visiveis.includes(e.data)).map((e) => e.colaborador_id))
    return (colabs.data ?? []).filter((c) => c.ativo || comTurno.has(c.id))
  }, [colabs.data, linhas, visiveis.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  // No celular a semana rola de lado: começa mostrando o dia de hoje.
  const wrapRef = useRef<HTMLDivElement>(null)
  const prontos = !!(colabs.data && escala.data)
  useEffect(() => {
    const w = wrapRef.current
    if (!w || modo !== 'semana') return
    const th = w.querySelector<HTMLElement>('thead th.hoje')
    const fixa = w.querySelector<HTMLElement>('thead th.eq-fixa')
    w.scrollLeft = th && fixa ? th.offsetLeft - fixa.offsetWidth : 0
  }, [prontos, modo, semana[0]]) // eslint-disable-line react-hooks/exhaustive-deps

  const avisar = (tom: 'ok' | 'red' | 'info', texto: string) => { setMsg({ tom, texto }); setTimeout(() => setMsg((m) => (m?.texto === texto ? null : m)), 5000) }

  const tocar = async (e: Escala) => {
    const prox = proximoStatus(e.status)
    if (!prox || e.pagamento_id) return setEditando({ turno: e })
    setOtim((o) => ({ ...o, [e.id]: prox }))
    try { await mudarStatus(e.id, prox) } catch (err) {
      setOtim((o) => { const n = { ...o }; delete n[e.id]; return n })
      avisar('red', `Não foi possível mudar: ${(err as Error).message}`)
    }
  }

  const copiar = async () => {
    const novos = copiarSemanaAnterior(linhas, semana[0])
    if (!novos.length) return avisar('info', 'Nada para copiar: a semana anterior está vazia ou já foi copiada.')
    if (!confirm(`Copiar ${novos.length} turno(s) da semana anterior para ${dateBR(semana[0])} a ${dateBR(semana[6])}?`)) return
    try {
      const n = await inserirTurnos(novos)
      avisar('ok', `${n} turno(s) copiados.`)
      escala.reload()
    } catch (err) { avisar('red', `Não foi possível copiar: ${(err as Error).message}`) }
  }

  const mover = (n: number) => setRef(modo === 'semana' ? addDays(ref, 7 * n) : addMeses(ref, n))
  const titulo = modo === 'semana'
    ? `${dateBR(semana[0]).slice(0, 5)} a ${dateBR(semana[6])}`
    : `${MESES[parseYmd(ref).getMonth()].replace(/^./, (l) => l.toUpperCase())} de ${parseYmd(ref).getFullYear()}`

  const chip = (e: Escala, compacto = false) => {
    const c = porId.get(e.colaborador_id)
    return (
      <span key={e.id} className={`eq-chip st-${e.status}`} style={{ ['--c' as string]: c?.cor ?? '#888' }}>
        <button className="eq-chip-main" onClick={() => tocar(e)}
          title={proximoStatus(e.status) && !e.pagamento_id ? `Toque para marcar: ${STATUS[proximoStatus(e.status)!]}` : 'Abrir'}>
          {compacto && <b className="eq-chip-nome">{c?.nome.split(' ')[0]}</b>}
          <span className="eq-chip-t">{TURNO_CURTO[e.turno]}</span>
          {e.hora_inicio && <span className="eq-chip-h">{hora(e.hora_inicio)}{e.hora_fim ? `–${hora(e.hora_fim)}` : ''}</span>}
          <span className="eq-chip-s">{ICONE[e.status]} {STATUS[e.status]}{e.pagamento_id ? ' · pago' : ''}</span>
        </button>
        <button className="eq-chip-ed" onClick={() => setEditando({ turno: e })} aria-label={`Editar turno de ${c?.nome ?? ''} em ${dateBR(e.data)}`}>✎</button>
      </span>
    )
  }

  const faltaTxt = (f: FaltaGente[]) => f.map((x) => `${TURNOS[x.turno]}: ${x.tem}/${x.precisa}`).join(' · ')

  return (
    <div className="eq">
      <PageHead
        title="Calendário da equipe"
        sub="Quem trabalha em cada dia e turno. Toque no turno para marcar presença (previsto → presente → falta → folga); no lápis para editar."
        actions={<>
          <button className="btn" onClick={() => setPainel('diarista')} disabled={!colabs.data}>+ Diarista</button>
          <button className="btn ghost" onClick={() => setPainel('padrao')}>Escala padrão</button>
          <button className="btn ghost" onClick={() => setPainel('necessidade')}>Pessoas necessárias</button>
        </>}
      />
      {demo && <Notice tone="info">Dados de exemplo (nomes inventados). No modo demonstração nada é gravado.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}

      <div className="eq-barra">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={modo === 'semana'} onClick={() => setModo('semana')}>Semana</button>
          <button role="tab" aria-selected={modo === 'mes'} onClick={() => setModo('mes')}>Mês</button>
        </div>
        <div className="eq-nav">
          <button className="btn ghost" onClick={() => mover(-1)} aria-label={modo === 'semana' ? 'Semana anterior' : 'Mês anterior'}>‹</button>
          <button className="btn ghost" onClick={() => setRef(hoje)}>Hoje</button>
          <button className="btn ghost" onClick={() => mover(1)} aria-label={modo === 'semana' ? 'Próxima semana' : 'Próximo mês'}>›</button>
          <strong className="eq-titulo">{titulo}</strong>
        </div>
        {modo === 'semana' && <button className="btn ghost" onClick={copiar}>Copiar semana anterior</button>}
      </div>

      {(colabs.error || escala.error) && <ErrorBox error={(colabs.error || escala.error)!} />}
      {(!colabs.data || !escala.data) && !colabs.error && !escala.error && <Loading />}

      {colabs.data && escala.data && (
        <>
          {faltas.size > 0 && (
            <Notice tone="red">
              <b>Falta gente em {faltas.size} dia(s):</b>{' '}
              {[...faltas.entries()].slice(0, 6).map(([d, f]) => `${DIAS_SEMANA[diaDaSemana(d)]} ${dateBR(d).slice(0, 5)} (${faltaTxt(f)})`).join('; ')}
              {faltas.size > 6 ? '…' : ''}
            </Notice>
          )}
          {pessoas.length === 0 && <Notice>Nenhum colaborador ativo. Cadastre em Equipe › Colaboradores.</Notice>}

          {modo === 'semana' ? (
            <div className="eq-semana-wrap card" ref={wrapRef}>
              <table className="eq-semana">
                <thead>
                  <tr>
                    <th className="eq-fixa">Pessoa</th>
                    {semana.map((d, i) => (
                      <th key={d} className={`${d === hoje ? 'hoje' : ''} ${faltas.has(d) ? 'falta-gente' : ''}`}>
                        <span>{DIAS_SEMANA[i]}</span> <b>{dateBR(d).slice(0, 5)}</b>
                        {faltas.has(d) && <small className="eq-alerta" title={faltaTxt(faltas.get(d)!)}>Falta gente · {faltaTxt(faltas.get(d)!)}</small>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pessoas.map((c) => (
                    <tr key={c.id}>
                      <th className="eq-fixa" scope="row"><Pessoa c={c} sub={c.funcao} /></th>
                      {semana.map((d) => (
                        <td key={d} className={`${d === hoje ? 'hoje' : ''} ${faltas.has(d) ? 'falta-gente' : ''}`}>
                          <div className="eq-cel">
                            {(idx.get(`${c.id}|${d}`) ?? []).map((e) => chip(e))}
                            <button className="eq-add" onClick={() => setEditando({ turno: { colaborador_id: c.id, data: d } })} aria-label={`Adicionar turno de ${c.nome} em ${dateBR(d)}`}>+</button>
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th className="eq-fixa">Custo do dia</th>
                    {semana.map((d) => {
                      const tot = linhas.filter((e) => e.data === d && (e.status === 'previsto' || e.status === 'presente'))
                        .reduce((s, e) => { const c = porId.get(e.colaborador_id); return c && c.vinculo !== 'mensal' ? s + (e.valor ?? c.valor_diaria ?? 0) : s }, 0)
                      return <td key={d} className="num eq-custo">{tot ? money(tot) : '—'}</td>
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="eq-mes card">
              <div className="eq-mes-cab">{DIAS_SEMANA.map((d) => <span key={d}>{d}</span>)}</div>
              {grade.map((sem) => (
                <div className="eq-mes-sem" key={sem[0].data}>
                  {sem.map(({ data, doMes }) => {
                    const doDia = linhas.filter((e) => e.data === data).sort((a, b) => TURNOS_ORDEM.indexOf(a.turno) - TURNOS_ORDEM.indexOf(b.turno))
                    return (
                      <button key={data} className={`eq-mes-dia ${doMes ? '' : 'fora'} ${data === hoje ? 'hoje' : ''} ${faltas.has(data) ? 'falta-gente' : ''}`}
                        onClick={() => setDiaAberto(data)} aria-label={`${dateBR(data)}: ${doDia.length} turno(s)${faltas.has(data) ? ', falta gente' : ''}`}>
                        <span className="eq-mes-n">{Number(data.slice(8))}{faltas.has(data) && <i className="eq-ponto-alerta" title="Falta gente" />}</span>
                        <span className="eq-mes-lista">
                          {doDia.slice(0, 5).map((e) => {
                            const c = porId.get(e.colaborador_id)
                            return (
                              <span key={e.id} className={`eq-mini-chip st-${e.status}`} style={{ ['--c' as string]: c?.cor ?? '#888' }}>
                                <i aria-hidden /> <span>{c?.nome.split(' ')[0]}</span>
                              </span>
                            )
                          })}
                          {doDia.length > 5 && <small>+{doDia.length - 5}</small>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}

          <div className="eq-legenda" aria-label="Legenda">
            {STATUS_ORDEM.map((s) => <span key={s} className={`eq-chip st-${s}`} style={{ ['--c' as string]: 'var(--mute)' }}><span className="eq-chip-main"><span className="eq-chip-s">{ICONE[s]} {STATUS[s]}</span></span></span>)}
            <span className="eq-leg-falta">Dia com falta de gente</span>
          </div>
          <div className="source">Fonte: colaboradores, escala. Atualiza sozinho quando alguém muda a escala em outro aparelho.</div>
        </>
      )}

      {diaAberto && colabs.data && (
        <Modal titulo={`${DIAS_SEMANA_LONGO[diaDaSemana(diaAberto)]}, ${dateBR(diaAberto)}`} sub={faltas.has(diaAberto) ? `Falta gente: ${faltaTxt(faltas.get(diaAberto)!)}` : undefined} onClose={() => setDiaAberto(null)}>
          <div className="eq-dia-lista">
            {pessoas.map((c) => (
              <div key={c.id} className="eq-dia-item">
                <Pessoa c={c} sub={c.funcao} />
                <div className="eq-cel">
                  {(idx.get(`${c.id}|${diaAberto}`) ?? []).map((e) => chip(e))}
                  <button className="eq-add" onClick={() => setEditando({ turno: { colaborador_id: c.id, data: diaAberto } })} aria-label={`Adicionar turno de ${c.nome}`}>+</button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {editando && colabs.data && (
        <EditorTurno inicial={editando.turno} colabs={colabs.data} onNovaPessoa={novaPessoa} onClose={() => setEditando(null)}
          onSalvo={(t) => { setEditando(null); avisar('ok', t); escala.reload() }} />
      )}
      {painel === 'diarista' && colabs.data && (
        <DiaristaRapida colabs={colabs.data} onClose={() => setPainel(null)}
          onSalvo={(c, texto) => {
            novaPessoa(c)
            setPainel(null)
            avisar('ok', `${texto} Agora escolha o dia e o turno.`)
            // Já abre o turno da pessoa: hoje, se estiver na tela; senão o primeiro dia visível.
            setEditando({ turno: { colaborador_id: c.id, data: visiveis.includes(hoje) ? hoje : (modo === 'semana' ? semana[0] : ref) } })
          }} />
      )}
      {painel === 'padrao' && colabs.data && (
        <EscalaPadrao colabs={colabs.data.filter((c) => c.ativo)} semanaIni={semana[0]} onClose={() => setPainel(null)}
          onGerado={(t) => { setPainel(null); avisar('ok', t); escala.reload() }} />
      )}
      {painel === 'necessidade' && (
        <Modal titulo="Pessoas necessárias" sub="Quantas pessoas precisam trabalhar em cada turno. Dias com menos gente ficam destacados. Fica salvo neste aparelho." onClose={() => setPainel(null)} largo
          rodape={<>
            <button className="btn ghost" onClick={() => setNecessidade(NECESSIDADE_PADRAO)}>Voltar ao padrão</button>
            <button className="btn" onClick={() => setPainel(null)}>Pronto</button>
          </>}>
          <div className="scroll">
            <table className="eq-nec">
              <thead><tr><th>Dia</th>{TURNOS_COBERTURA.map((t) => <th key={t} className="r">{TURNOS[t]}</th>)}</tr></thead>
              <tbody>
                {DIAS_SEMANA_LONGO.map((nome, i) => (
                  <tr key={nome}>
                    <td>{nome}</td>
                    {TURNOS_COBERTURA.map((t) => (
                      <td key={t} className="r">
                        <input type="number" min={0} max={20} inputMode="numeric" aria-label={`${nome}, ${TURNOS[t]}`} value={necessidade[i]?.[t] ?? 0}
                          onChange={(ev) => setNecessidade({ ...necessidade, [i]: { ...necessidade[i], [t]: Math.max(0, Number(ev.target.value) || 0) } })} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="eq-mute">Quem está no turno "Integral" conta para almoço, tarde e noite. Faltas, folgas, férias e atestados não contam.</p>
        </Modal>
      )}
    </div>
  )
}

function EditorTurno({ inicial, colabs, onNovaPessoa, onClose, onSalvo }: {
  inicial: Partial<Escala> & { colaborador_id: string; data: string }; colabs: Colaborador[]
  onNovaPessoa: (c: Colaborador) => void; onClose: () => void; onSalvo: (msg: string) => void
}) {
  const [novaDiarista, setNovaDiarista] = useState(false)
  const novo = !inicial.id
  const turnoIni: Turno = inicial.turno ?? 'noite'
  const [f, setF] = useState({
    colaborador_id: inicial.colaborador_id, data: inicial.data, turno: turnoIni,
    hora_inicio: inicial.id ? hora(inicial.hora_inicio) : HORARIO_PADRAO[turnoIni][0],
    hora_fim: inicial.id ? hora(inicial.hora_fim) : HORARIO_PADRAO[turnoIni][1],
    status: (inicial.status ?? 'previsto') as StatusEscala, valor: mostrarNumero(inicial.valor), observacao: inicial.observacao ?? '',
  })
  const [erro, setErro] = useState<string>()
  const [salvando, setSalvando] = useState(false)
  const c = colabs.find((x) => x.id === f.colaborador_id)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }))
  const mudarTurno = (t: Turno) => setF((o) => {
    const eraPadrao = o.hora_inicio === HORARIO_PADRAO[o.turno][0] && o.hora_fim === HORARIO_PADRAO[o.turno][1]
    return eraPadrao || (!o.hora_inicio && !o.hora_fim) ? { ...o, turno: t, hora_inicio: HORARIO_PADRAO[t][0], hora_fim: HORARIO_PADRAO[t][1] } : { ...o, turno: t }
  })

  const salvar = async () => {
    const valor = lerNumero(f.valor)
    if (f.valor.trim() && valor == null) return setErro('Valor do dia inválido.')
    setSalvando(true)
    setErro(undefined)
    try {
      const t: TurnoForm = {
        id: inicial.id, colaborador_id: f.colaborador_id, data: f.data, turno: f.turno, hora_inicio: f.hora_inicio || null, hora_fim: f.hora_fim || null,
        status: f.status, valor, observacao: f.observacao.trim() || null,
      }
      await salvarTurno(t)
      onSalvo(novo ? 'Turno criado.' : 'Turno atualizado.')
    } catch (e) { setErro((e as Error).message) } finally { setSalvando(false) }
  }
  const excluir = async () => {
    if (!inicial.id || !confirm('Excluir este turno da escala?')) return
    try { await excluirTurno(inicial.id); onSalvo('Turno excluído.') } catch (e) { setErro((e as Error).message) }
  }

  return (
    <Modal titulo={novo ? 'Novo turno' : 'Editar turno'} sub={c ? `${c.nome} · ${dateBR(f.data)}` : undefined} onClose={onClose}
      rodape={<>
        {!novo && <button className="btn ghost eq-perigo" onClick={excluir}>Excluir</button>}
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
      </>}>
      {inicial.pagamento_id && <Notice>Este turno já entrou num pagamento gerado. Mudar aqui não altera o valor desse pagamento.</Notice>}
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="eq-form">
        <div className="eq-turno-pessoa">
          <label className="field">Pessoa
            <select value={f.colaborador_id} onChange={(e) => set('colaborador_id', e.target.value)}>
              {colabs.filter((x) => x.ativo || x.id === f.colaborador_id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </label>
          {novo && <button type="button" className="btn ghost" onClick={() => setNovaDiarista(true)}>+ Nova diarista</button>}
        </div>
        <label className="field">Data<input type="date" value={f.data} onChange={(e) => e.target.value && set('data', e.target.value)} /></label>
        <label className="field">Turno
          <select value={f.turno} onChange={(e) => mudarTurno(e.target.value as Turno)}>
            {TURNOS_ORDEM.map((t) => <option key={t} value={t}>{TURNOS[t]}</option>)}
          </select>
        </label>
        <label className="field">Situação
          <select value={f.status} onChange={(e) => set('status', e.target.value as StatusEscala)}>
            {STATUS_ORDEM.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        </label>
        <label className="field">Entrada<input type="time" value={f.hora_inicio} onChange={(e) => set('hora_inicio', e.target.value)} /></label>
        <label className="field">Saída<input type="time" value={f.hora_fim} onChange={(e) => set('hora_fim', e.target.value)} /></label>
        <label className="field">Valor do dia (R$)
          <input inputMode="decimal" value={f.valor} onChange={(e) => set('valor', e.target.value)}
            placeholder={c?.vinculo === 'mensal' ? 'Mensalista: não se aplica' : c?.valor_diaria != null ? `Diária: ${mostrarNumero(c.valor_diaria)}` : 'Diária não cadastrada'} />
        </label>
        <label className="field eq-span">Observação<input value={f.observacao} onChange={(e) => set('observacao', e.target.value)} placeholder="Ex.: troca com outra pessoa, chegou atrasado…" /></label>
      </div>
      {novaDiarista && (
        <DiaristaRapida colabs={colabs} onClose={() => setNovaDiarista(false)}
          onSalvo={(c) => { onNovaPessoa(c); set('colaborador_id', c.id); setNovaDiarista(false) }} />
      )}
    </Modal>
  )
}

type Padroes = Record<string, PadraoDia[]>

function EscalaPadrao({ colabs, semanaIni, onClose, onGerado }: { colabs: Colaborador[]; semanaIni: string; onClose: () => void; onGerado: (msg: string) => void }) {
  const demo = isDemo()
  const [padroes, setPadroes] = useLocal<Padroes>(demo ? 'gos-equipe-padrao-demo' : 'gos-equipe-padrao-v1', {})
  const [cid, setCid] = useState(colabs[0]?.id ?? '')
  const [semanas, setSemanas] = useState(4)
  const [erro, setErro] = useState<string>()
  const [gerando, setGerando] = useState(false)
  const padrao = padroes[cid] ?? []
  const hoje = today()
  const inicio = semanaIni < inicioSemana(hoje) ? inicioSemana(hoje) : semanaIni

  const setDia = (dia: number, p: PadraoDia | null) => {
    const resto = padrao.filter((x) => x.dia !== dia)
    setPadroes({ ...padroes, [cid]: p ? [...resto, p].sort((a, b) => a.dia - b.dia) : resto })
  }

  const gerar = async () => {
    if (!padrao.length) return setErro('Marque pelo menos um dia da semana.')
    setGerando(true)
    setErro(undefined)
    try {
      const existentes = await listarEscala(inicio, addDays(inicio, 7 * semanas - 1))
      const novos = gerarEscalaRepetida(cid, padrao, inicio, semanas, existentes, hoje)
      const n = await inserirTurnos(novos)
      onGerado(n ? `${n} turno(s) criados para ${colabs.find((c) => c.id === cid)?.nome}.` : 'Nada novo: esses turnos já estavam na escala.')
    } catch (e) { setErro((e as Error).message) } finally { setGerando(false) }
  }

  if (!colabs.length) return <Modal titulo="Escala padrão" onClose={onClose}><Notice>Nenhum colaborador ativo.</Notice></Modal>
  return (
    <Modal titulo="Escala padrão" sub="Dias fixos de cada pessoa. Gere várias semanas de uma vez; o que já existe não é duplicado." onClose={onClose} largo
      rodape={<>
        <label className="field eq-inline">Semanas
          <input type="number" min={1} max={26} value={semanas} onChange={(e) => setSemanas(Math.min(26, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={onClose}>Fechar</button>
        <button className="btn" onClick={gerar} disabled={gerando || !padrao.length}>{gerando ? 'Gerando…' : `Gerar ${semanas} semana(s)`}</button>
      </>}>
      {erro && <Notice tone="red">{erro}</Notice>}
      <label className="field">Pessoa
        <select value={cid} onChange={(e) => setCid(e.target.value)}>
          {colabs.map((c) => <option key={c.id} value={c.id}>{c.nome}{padroes[c.id]?.length ? ` · ${padroes[c.id].map((p) => DIAS_SEMANA[p.dia]).join(', ')}` : ''}</option>)}
        </select>
      </label>
      <div className="eq-padrao">
        {DIAS_SEMANA_LONGO.map((nome, dia) => {
          const p = padrao.find((x) => x.dia === dia)
          return (
            <div key={nome} className={`eq-padrao-dia ${p ? 'on' : ''}`}>
              <label className="eq-check">
                <input type="checkbox" checked={!!p} onChange={(e) => setDia(dia, e.target.checked ? { dia, turno: 'noite', inicio: HORARIO_PADRAO.noite[0], fim: HORARIO_PADRAO.noite[1] } : null)} />
                {nome}
              </label>
              {p && (
                <div className="eq-padrao-campos">
                  <select aria-label={`Turno de ${nome}`} value={p.turno} onChange={(e) => { const t = e.target.value as Turno; setDia(dia, { ...p, turno: t, inicio: HORARIO_PADRAO[t][0], fim: HORARIO_PADRAO[t][1] }) }}>
                    {TURNOS_ORDEM.map((t) => <option key={t} value={t}>{TURNOS[t]}</option>)}
                  </select>
                  <input type="time" aria-label={`Entrada de ${nome}`} value={p.inicio} onChange={(e) => setDia(dia, { ...p, inicio: e.target.value })} />
                  <input type="time" aria-label={`Saída de ${nome}`} value={p.fim} onChange={(e) => setDia(dia, { ...p, fim: e.target.value })} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="eq-mute">Gera a partir da semana de {dateBR(inicio)} até {dateBR(addDays(inicio, 7 * semanas - 1))}, pulando dias que já passaram. Os dias fixos ficam salvos neste aparelho.</p>
    </Modal>
  )
}
