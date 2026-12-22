import { useMemo, useState } from 'react'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { addDays, money, today } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import { listarColaboradores, listarEscala, salvarColaborador, type ColaboradorForm } from './api'
import { semTurnoRecente } from './diarista'
import { DiaristaRapida } from './DiaristaRapida'
import { CORES, DOW_ORDEM, FREQUENCIAS, NOME_DOW, VINCULOS, recebePorDia, textoPagamento, todoDia, type Colaborador, type Frequencia, type Vinculo } from './tipos'
import { CopiarPix, Modal, Pessoa, lerNumero, mostrarNumero } from './ui'
import './equipe.css'

const DIAS_SEM_TURNO = 30

export default function Colaboradores() {
  const demo = isDemo()
  const lista = useAsync(listarColaboradores, [])
  const hoje = today()
  const recentes = useAsync(() => listarEscala(addDays(hoje, -DIAS_SEM_TURNO), hoje), [hoje])
  const [editando, setEditando] = useState<ColaboradorForm | null>(null)
  const [rapida, setRapida] = useState(false)
  const [verInativos, setVerInativos] = useState(false)
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red'; texto: string } | null>(null)
  const parados = useMemo(() => (lista.data && recentes.data ? semTurnoRecente(lista.data, recentes.data) : new Set<string>()), [lista.data, recentes.data])
  const inativos = lista.data?.filter((c) => !c.ativo).length ?? 0
  const visiveis = lista.data?.filter((c) => c.ativo || verInativos) ?? []

  const alternar = async (c: Colaborador) => {
    if (c.ativo && !confirm(`Desativar ${c.nome}? A pessoa sai do calendário e da lista, mas os turnos e pagamentos antigos ficam guardados. Dá para reativar depois.`)) return
    try {
      await salvarColaborador({ ...c, ativo: !c.ativo })
      setMsg({ tom: 'ok', texto: `${c.nome} ${c.ativo ? 'desativado(a)' : 'ativado(a)'}.` })
      lista.reload()
    } catch (e) { setMsg({ tom: 'red', texto: (e as Error).message }) }
  }

  const novo = (): ColaboradorForm => ({
    nome: '', funcao: null, vinculo: 'diarista', valor_diaria: null, salario_mensal: null, dia_pagamento: null, dia_semana_pagamento: null, pagamento_frequencia: 'semanal',
    chave_pix: null, telefone: null, cor: CORES[(lista.data?.length ?? 0) % CORES.length], ativo: true, observacoes: null,
  })

  return (
    <div className="eq">
      <PageHead title="Colaboradores" sub="Quem trabalha na Grillato, como recebe e a chave Pix." actions={<>
        <button className="btn" onClick={() => setRapida(true)} disabled={!lista.data}>+ Diarista rápida</button>
        <button className="btn ghost" onClick={() => setEditando(novo())}>Novo colaborador</button>
      </>} />
      {demo && <Notice tone="info">Dados de exemplo (nomes inventados). No modo demonstração nada é gravado.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}
      {lista.error && <ErrorBox error={lista.error} />}
      {!lista.data && !lista.error && <Loading />}
      {lista.data && (
        lista.data.length === 0 ? <Empty>Nenhum colaborador cadastrado. Use “Diarista rápida” ou “Novo colaborador”.</Empty> : (
          <Card>
            {parados.size > 0 && (
              <p className="eq-mute eq-aviso-parados">
                {parados.size} pessoa(s) sem turno nos últimos {DIAS_SEM_TURNO} dias. Se pararam de vir, toque em “Desativar”: o histórico fica guardado.
              </p>
            )}
            <div className="scroll">
              <table className="eq-colabs">
                <thead><tr><th>Pessoa</th><th>Vínculo</th><th className="r">Valor</th><th>Pagamento</th><th>Pix</th><th>Telefone</th><th></th></tr></thead>
                <tbody>
                  {visiveis.map((c) => (
                    <tr key={c.id} className={c.ativo ? '' : 'inativo'}>
                      <td><Pessoa c={c} sub={c.funcao} /></td>
                      <td>{VINCULOS[c.vinculo]}{!c.ativo && <> <Badge>Inativo</Badge></>}{parados.has(c.id) && <> <Badge tone="warn">sem turno há {DIAS_SEM_TURNO}+ dias</Badge></>}</td>
                      <td className="r">{recebePorDia(c.vinculo)
                        ? (c.valor_diaria != null ? `${money(c.valor_diaria)}/dia` : <Badge tone="warn">diária não cadastrada</Badge>)
                        : (c.salario_mensal != null ? `${money(c.salario_mensal)}/mês` : <Badge tone="warn">salário não cadastrado</Badge>)}</td>
                      <td>{textoPagamento(c)}</td>
                      <td><CopiarPix chave={c.chave_pix} /></td>
                      <td>{c.telefone ?? '—'}</td>
                      <td className="eq-nowrap">
                        <span className="eq-acoes">
                          <button className="btn ghost eq-mini" onClick={() => setEditando({ ...c })}>Editar</button>
                          <button className="btn ghost eq-mini" onClick={() => alternar(c)}>{c.ativo ? 'Desativar' : 'Ativar'}</button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {inativos > 0 && (
              <button className="btn ghost eq-mini eq-ver-inativos" onClick={() => setVerInativos(!verInativos)} aria-expanded={verInativos}>
                {verInativos ? 'Esconder quem saiu' : `Mostrar quem saiu (${inativos})`}
              </button>
            )}
            <Source>colaboradores</Source>
          </Card>
        )
      )}
      {editando && (
        <FormColaborador inicial={editando} onClose={() => setEditando(null)}
          onSalvo={(nome) => { setEditando(null); setMsg({ tom: 'ok', texto: `${nome} salvo(a).` }); lista.reload() }} />
      )}
      {rapida && lista.data && (
        <DiaristaRapida colabs={lista.data} onClose={() => setRapida(false)}
          onSalvo={(_, texto) => { setRapida(false); setMsg({ tom: 'ok', texto }); lista.reload() }} />
      )}
    </div>
  )
}

function FormColaborador({ inicial, onClose, onSalvo }: { inicial: ColaboradorForm; onClose: () => void; onSalvo: (nome: string) => void }) {
  const [f, setF] = useState({
    ...inicial,
    valor_diaria: mostrarNumero(inicial.valor_diaria),
    salario_mensal: mostrarNumero(inicial.salario_mensal),
    dia_pagamento: inicial.dia_pagamento ? String(inicial.dia_pagamento) : '',
    dia_semana_pagamento: inicial.dia_semana_pagamento == null ? '' : String(inicial.dia_semana_pagamento),
  })
  const [erro, setErro] = useState<string>()
  const [salvando, setSalvando] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }))
  const txt = (s: string | null) => (s?.trim() ? s.trim() : null)
  const mensal = f.vinculo === 'mensal'
  const semanal = f.pagamento_frequencia === 'semanal'

  const salvar = async () => {
    if (!f.nome.trim()) return setErro('Informe o nome.')
    const diaria = lerNumero(f.valor_diaria)
    const salario = lerNumero(f.salario_mensal)
    if (f.valor_diaria.trim() && diaria == null) return setErro('Valor da diária inválido.')
    if (f.salario_mensal.trim() && salario == null) return setErro('Salário inválido.')
    const dia = f.dia_pagamento.trim() ? Number(f.dia_pagamento) : null
    if (dia != null && (!Number.isInteger(dia) || dia < 1 || dia > 31)) return setErro('Dia de pagamento deve ser de 1 a 31.')
    // O dia da semana só vale para quem recebe por semana; o dia do mês antigo fica guardado como estava.
    const dow = semanal && f.dia_semana_pagamento !== '' ? Number(f.dia_semana_pagamento) : null
    setSalvando(true)
    setErro(undefined)
    try {
      await salvarColaborador({
        id: f.id, nome: f.nome.trim(), funcao: txt(f.funcao), vinculo: f.vinculo, valor_diaria: diaria, salario_mensal: salario, dia_pagamento: dia, dia_semana_pagamento: dow,
        pagamento_frequencia: f.pagamento_frequencia, chave_pix: txt(f.chave_pix), telefone: txt(f.telefone), cor: f.cor, ativo: f.ativo, observacoes: txt(f.observacoes),
      })
      onSalvo(f.nome.trim())
    } catch (e) { setErro((e as Error).message) } finally { setSalvando(false) }
  }

  return (
    <Modal titulo={f.id ? 'Editar colaborador' : 'Novo colaborador'} onClose={onClose} largo
      rodape={<>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
      </>}>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="eq-form">
        <label className="field">Nome<input value={f.nome} onChange={(e) => set('nome', e.target.value)} autoComplete="off" /></label>
        <label className="field">Função<input value={f.funcao ?? ''} onChange={(e) => set('funcao', e.target.value)} placeholder="Chapeiro, atendente, motoboy…" /></label>
        <label className="field">Vínculo
          <select value={f.vinculo} onChange={(e) => set('vinculo', e.target.value as Vinculo)}>
            {(Object.keys(VINCULOS) as Vinculo[]).map((v) => <option key={v} value={v}>{VINCULOS[v]}</option>)}
          </select>
        </label>
        <label className="field">Frequência de pagamento
          <select value={f.pagamento_frequencia} onChange={(e) => set('pagamento_frequencia', e.target.value as Frequencia)}>
            {(Object.keys(FREQUENCIAS) as Frequencia[]).map((v) => <option key={v} value={v}>{FREQUENCIAS[v]}</option>)}
          </select>
        </label>
        <label className="field">{mensal ? 'Diária (opcional)' : 'Valor da diária (R$)'}<input inputMode="decimal" value={f.valor_diaria} onChange={(e) => set('valor_diaria', e.target.value)} placeholder="Ex.: 65" /></label>
        <label className="field">{mensal ? 'Salário mensal (R$)' : 'Salário mensal (opcional)'}<input inputMode="decimal" value={f.salario_mensal} onChange={(e) => set('salario_mensal', e.target.value)} placeholder="Ex.: 1500" /></label>
        {semanal ? (
          <label className="field">Dia da semana do pagamento
            <select value={f.dia_semana_pagamento} onChange={(e) => set('dia_semana_pagamento', e.target.value)}>
              <option value="">Sem dia fixo</option>
              {DOW_ORDEM.map((d) => <option key={d} value={d}>{NOME_DOW[d]}</option>)}
            </select>
            <small className="eq-ajuda">{f.dia_semana_pagamento !== ''
              ? `Recebe ${todoDia(Number(f.dia_semana_pagamento))}, pela semana que terminou antes.`
              : 'Sem dia fixo: recebe no dia seguinte ao fim do período.'}</small>
          </label>
        ) : (
          <label className="field">Dia do mês do pagamento<input type="number" min={1} max={31} inputMode="numeric" value={f.dia_pagamento} onChange={(e) => set('dia_pagamento', e.target.value)} placeholder={mensal ? 'Ex.: 5' : 'Vazio = dia seguinte ao período'} /></label>
        )}
        <label className="field">Chave Pix<input value={f.chave_pix ?? ''} onChange={(e) => set('chave_pix', e.target.value)} autoComplete="off" /></label>
        <label className="field">Telefone<input type="tel" value={f.telefone ?? ''} onChange={(e) => set('telefone', e.target.value)} autoComplete="off" /></label>
        <div className="field">Cor no calendário
          <div className="eq-cores">
            {CORES.map((c) => <button key={c} type="button" className={f.cor === c ? 'on' : ''} style={{ background: c }} onClick={() => set('cor', c)} aria-label={`Cor ${c}`} aria-pressed={f.cor === c} />)}
            <input type="color" value={f.cor ?? '#5c6670'} onChange={(e) => set('cor', e.target.value)} aria-label="Outra cor" />
          </div>
        </div>
        <label className="field eq-span">Observações<textarea rows={2} value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} /></label>
        <label className="eq-check eq-span"><input type="checkbox" checked={f.ativo} onChange={(e) => set('ativo', e.target.checked)} /> Ativo (aparece no calendário e nos pagamentos)</label>
      </div>
      <p className="eq-mute">{mensal
        ? 'Mensalista: recebe o salário proporcional ao período, na data do dia de pagamento.'
        : 'Diarista, freelancer e motoboy: recebem por turno marcado como presente na escala.'}</p>
    </Modal>
  )
}
