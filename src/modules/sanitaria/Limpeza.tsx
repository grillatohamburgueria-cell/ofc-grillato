import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { addDays, dateBR } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { excluir, gravarResponsavel, lerResponsavel, listarRegistrosLimpeza, listarTarefas, salvar, ultimasLimpezas, type TarefaLimpeza } from './api'
import { AreaImpressao, BadgePrazo, CampoQuem, erroTexto, horaCurta, imprimir, OrigemAviso, textoMes, ultimosMeses, useAgora } from './comum'
import { TAREFAS_SUGERIDAS } from './demo'
import { diaOperacao, diasDoMes, iniciais, NOME_FREQ, situacaoLimpeza, type Frequencia } from './regras'

async function carregar(dia: string) {
  const [t, u] = await Promise.all([listarTarefas(), ultimasLimpezas(dia, addDays(dia, -62))])
  return { tarefas: t.itens, ultima: u.ultima, origem: t.origem, bloqueado: t.bloqueado || u.bloqueado }
}
const PESO = { atrasada: 0, nunca: 1, hoje: 2, em_dia: 3 } as const

export default function Limpeza() {
  const dia = diaOperacao(useAgora())
  const st = useAsync(() => carregar(dia), [dia])
  const [quem, setQuem] = useState(lerResponsavel)
  const [editando, setEditando] = useState(false)
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState<string | null>(null)

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { tarefas, ultima, origem, bloqueado } = st.data
  const linhas = tarefas.map((t) => {
    const u = ultima.get(t.id) ?? null
    return { t, u, s: situacaoLimpeza(u?.data ?? null, t.frequencia, dia) }
  }).sort((a, b) => PESO[a.s.situacao] - PESO[b.s.situacao] || a.t.ordem - b.t.ordem)

  const marcar = async (t: TarefaLimpeza) => {
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem está fazendo” antes de marcar.')
    setErro(undefined); setOcupado(t.id)
    try {
      gravarResponsavel(quem)
      await salvar('limpeza_registros', { tarefa_id: t.id, data: dia, feito_por: quem.trim(), feito_em: new Date().toISOString(), observacao: null })
      st.reload()
    } catch (e) { setErro(erroTexto(e)) } finally { setOcupado(null) }
  }
  const desfazer = async (id: string) => {
    setErro(undefined)
    try { await excluir('limpeza_registros', id); st.reload() } catch (e) { setErro(`${erroTexto(e)} (só o gestor apaga um registro de limpeza)`) }
  }

  return (
    <div className="op san">
      <PageHead title="Limpeza programada" sub="O que limpar e quando. Cada limpeza fica com o nome de quem fez e a hora, para mostrar à fiscalização." />
      <OrigemAviso origem={origem} bloqueado={bloqueado} o_que="Os registros de limpeza" />
      <Card>
        <CampoQuem valor={quem} onChange={setQuem} />
        {editando ? <EditorTarefas itens={tarefas} onMudou={st.reload} /> : (
          <>
            {!tarefas.length && (
              <Empty>
                Nenhuma tarefa cadastrada.{' '}
                <button className="btn op-mini" onClick={async () => { try { for (const [i, x] of TAREFAS_SUGERIDAS.entries()) await salvar('limpeza_tarefas', { ...x, instrucao: null, ordem: i, ativo: true }); st.reload() } catch (e) { setErro(erroTexto(e)) } }}>Começar com a lista sugerida</button>
              </Empty>
            )}
            <ul className="san-tarefas">
              {linhas.map(({ t, u, s }) => (
                <li key={t.id} className={s.situacao}>
                  <div>
                    <b>{t.nome}</b>
                    <small className="op-sub">{t.area} · {NOME_FREQ[t.frequencia]}{u ? ` · última: ${dateBR(u.data)} ${horaCurta(u.feito_em)} por ${u.feito_por}` : ''}{s.proxima && !s.feitaHoje ? ` · prazo ${dateBR(s.proxima)}` : ''}</small>
                    {t.instrucao && <small className="op-sub">Como: {t.instrucao}</small>}
                  </div>
                  <div className="san-tarefa-acoes">
                    <BadgePrazo s={s.situacao} />
                    {s.feitaHoje && u
                      ? <button className="btn ghost op-mini" onClick={() => desfazer(u.id)}>Desfazer</button>
                      : <button className="btn" disabled={ocupado === t.id} onClick={() => marcar(t)}>{ocupado === t.id ? 'Gravando…' : 'Feito'}</button>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {erro && <Notice tone="red">{erro}</Notice>}
        <div className="op-botoes"><button className="btn ghost op-mini" onClick={() => setEditando(!editando)}>{editando ? 'Fechar edição' : 'Editar tarefas'}</button></div>
        <Source>limpeza_tarefas e limpeza_registros. Mensal = mesmo dia do mês seguinte; quinzenal = 15 dias.</Source>
      </Card>
      <RegistroMes hoje={dia} tarefas={tarefas} />
    </div>
  )
}

function RegistroMes({ hoje, tarefas }: { hoje: string; tarefas: TarefaLimpeza[] }) {
  const [mes, setMes] = useState(hoje.slice(0, 7))
  const dias = diasDoMes(mes)
  const st = useAsync(() => listarRegistrosLimpeza(dias[0], dias.at(-1)!), [mes])
  const marca = new Map<string, string>()
  for (const r of st.data?.itens ?? []) marca.set(`${r.tarefa_id}|${r.data}`, iniciais(r.feito_por))
  const grade = (
    <table className="san-tabela san-grade">
      <thead><tr><th>Tarefa</th><th>Freq.</th>{dias.map((d) => <th key={d} className="r">{Number(d.slice(8))}</th>)}</tr></thead>
      <tbody>
        {tarefas.map((t) => (
          <tr key={t.id}><td>{t.nome}<small className="op-sub">{t.area}</small></td><td>{NOME_FREQ[t.frequencia]}</td>{dias.map((d) => <td key={d} className="r">{marca.get(`${t.id}|${d}`) ?? ''}</td>)}</tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <Card title="Registro do mês" sub="Iniciais de quem fez, em cada dia. Use para imprimir e arquivar." right={<button className="btn ghost op-mini" onClick={() => imprimir('landscape')}>Imprimir</button>}>
      <label className="field" style={{ maxWidth: 280, marginBottom: 10 }}><span>Mês</span>
        <select value={mes} onChange={(e) => setMes(e.target.value)}>{ultimosMeses(hoje).map((m) => <option key={m} value={m}>{textoMes(m)}</option>)}</select>
      </label>
      {st.error ? <ErrorBox error={st.error} /> : !tarefas.length ? <Empty>Sem tarefas cadastradas.</Empty> : <div className="scroll">{grade}</div>}
      <AreaImpressao>
        <section className="san-folha">
          <h1>Registro de limpeza e higienização — {textoMes(mes)}</h1>
          <p>Estabelecimento: Grillato Hamburgueria · Cada célula traz as iniciais de quem fez a limpeza naquele dia.</p>
          {grade}
          <p className="san-assina">Responsável técnico: ____________________________ &nbsp; Visto: __________ &nbsp; Data: ___/___/______</p>
        </section>
      </AreaImpressao>
    </Card>
  )
}

function EditorTarefas({ itens, onMudou }: { itens: TarefaLimpeza[]; onMudou: () => void }) {
  const vazio = { id: undefined as string | undefined, nome: '', area: 'Cozinha', frequencia: 'diaria' as Frequencia, instrucao: '' }
  const [f, setF] = useState(vazio)
  const [erro, setErro] = useState<string>()
  const gravar = async () => {
    if (!f.nome.trim() || !f.area.trim()) return setErro('Preencha a tarefa e a área.')
    setErro(undefined)
    try {
      await salvar('limpeza_tarefas', { ...(f.id ? { id: f.id } : { ordem: itens.length, ativo: true }), nome: f.nome.trim(), area: f.area.trim(), frequencia: f.frequencia, instrucao: f.instrucao.trim() || null })
      setF(vazio); onMudou()
    } catch (e) { setErro(erroTexto(e)) }
  }
  return (
    <div>
      <ul className="op-lista">
        {itens.map((t) => (
          <li key={t.id}>
            <span><b>{t.nome}</b><small className="op-sub">{t.area} · {NOME_FREQ[t.frequencia]}</small></span>
            <span className="op-acoes">
              <button className="btn ghost op-mini" onClick={() => setF({ id: t.id, nome: t.nome, area: t.area, frequencia: t.frequencia, instrucao: t.instrucao ?? '' })}>Editar</button>
              <button className="btn ghost op-mini" onClick={async () => { if (confirm('Tirar esta tarefa da lista? O que já foi registrado continua.')) { try { await salvar('limpeza_tarefas', { id: t.id, ativo: false }); onMudou() } catch (e) { setErro(erroTexto(e)) } } }}>Remover</button>
            </span>
          </li>
        ))}
      </ul>
      <h3 className="op-h3">{f.id ? 'Editar tarefa' : 'Nova tarefa'}</h3>
      <div className="op-form">
        <label className="field"><span>Tarefa</span><input value={f.nome} maxLength={100} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="ex.: Limpar coifa por fora" /></label>
        <label className="field"><span>Área</span><input value={f.area} maxLength={40} onChange={(e) => setF({ ...f, area: e.target.value })} /></label>
        <label className="field"><span>Frequência</span>
          <select value={f.frequencia} onChange={(e) => setF({ ...f, frequencia: e.target.value as Frequencia })}>{Object.entries(NOME_FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field op-largo"><span>Como fazer (opcional)</span><input value={f.instrucao} maxLength={200} onChange={(e) => setF({ ...f, instrucao: e.target.value })} placeholder="Produto, diluição, cuidados" /></label>
      </div>
      <div className="op-botoes">
        <button className="btn" onClick={gravar}>{f.id ? 'Salvar' : 'Adicionar'}</button>
        {f.id && <button className="btn ghost" onClick={() => setF(vazio)}>Cancelar</button>}
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
    </div>
  )
}
