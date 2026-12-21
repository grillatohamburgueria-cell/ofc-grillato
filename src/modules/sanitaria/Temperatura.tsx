import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { dateBR } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { gravarResponsavel, lerResponsavel, listarEquipamentos, listarLeituras, salvar, type Equipamento, type Leitura } from './api'
import { BadgeLeitura, CampoQuem, erroTexto, horaCurta, OrigemAviso, useAgora } from './comum'
import {
  dentroDaFaixa, diaOperacao, FAIXA_PADRAO, lerTemperatura, modoPadrao, NOME_MODO, NOME_TIPO, PRAZO_PADRAO, situacaoLeitura, textoFaixa, textoTemp,
  turnoAtual, TURNOS, ultimaLeitura, validarLeitura, type Modo, type TipoEquipamento, type Turno,
} from './regras'

const NOME_TURNO: Record<Turno, string> = { abertura: 'Abertura', fechamento: 'Fechamento' }

async function carregar(dia: string) {
  const [eq, le] = await Promise.all([listarEquipamentos(), listarLeituras(dia, dia)])
  return { equipamentos: eq.itens, leituras: le.itens, origem: eq.origem, bloqueado: eq.bloqueado || le.bloqueado }
}

export default function Temperatura() {
  const agora = useAgora()
  const dia = diaOperacao(agora)
  const st = useAsync(() => carregar(dia), [dia])
  const [turno, setTurno] = useState<Turno>(() => turnoAtual(diaOperacao(new Date()), new Date()))
  const [quem, setQuem] = useState(lerResponsavel)
  const [editando, setEditando] = useState(false)

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { equipamentos, leituras, origem, bloqueado } = st.data

  return (
    <div className="op san">
      <PageHead
        title="Temperaturas"
        sub={<>Meça cada geladeira e freezer duas vezes por dia: na abertura (até {PRAZO_PADRAO.abertura}) e no fechamento (até {PRAZO_PADRAO.fechamento}). Fora da faixa, escreva o que foi feito.</>}
        actions={<Link className="btn ghost" to="/sanitaria/planilha">Planilha do mês</Link>}
      />
      <OrigemAviso origem={origem} bloqueado={bloqueado} o_que="As leituras" />
      <Card>
        <div className="op-barra">
          <div className="tabs" role="tablist" aria-label="Turno">
            {TURNOS.map((t) => <button key={t} role="tab" aria-selected={turno === t} onClick={() => setTurno(t)}>{NOME_TURNO[t]}</button>)}
          </div>
          <span className="op-data">Dia {dateBR(dia)}</span>
        </div>
        <CampoQuem valor={quem} onChange={setQuem} rotulo="Quem está medindo" />
        {editando ? <EditorEquipamentos itens={equipamentos} onMudou={st.reload} /> : (
          <>
            {!equipamentos.length && <Empty>Nenhum equipamento cadastrado. Toque em “Editar equipamentos” para cadastrar geladeiras e freezers.</Empty>}
            <div className="san-equips">
              {equipamentos.map((e) => (
                <CartaoEquip key={e.id} e={e} dia={dia} turno={turno} agora={agora} quem={quem} leituras={leituras} onSalvou={st.reload} />
              ))}
            </div>
          </>
        )}
        <div className="op-botoes">
          <button className="btn ghost op-mini" onClick={() => setEditando(!editando)}>{editando ? 'Fechar edição' : 'Editar equipamentos'}</button>
        </div>
      </Card>
      <Card title="Leituras de hoje" sub="A mais nova de cada turno é a que vale (ex.: mediu de novo depois de corrigir).">
        {!leituras.length ? <Empty>Nenhuma leitura registrada hoje.</Empty> : (
          <div className="scroll">
            <table>
              <thead><tr><th>Hora</th><th>Equipamento</th><th>Turno</th><th className="r">Temperatura</th><th>Quem</th><th>Ação corretiva</th></tr></thead>
              <tbody>
                {[...leituras].sort((a, b) => b.registrado_em.localeCompare(a.registrado_em)).map((l) => (
                  <tr key={l.id}>
                    <td>{horaCurta(l.registrado_em)}</td>
                    <td>{equipamentos.find((e) => e.id === l.equipamento_id)?.nome ?? 'Equipamento removido'}</td>
                    <td>{NOME_TURNO[l.turno]}</td>
                    <td className={`r ${l.fora_faixa ? 'san-ruim' : ''}`}>{textoTemp(l.valor)}</td>
                    <td>{l.feito_por}</td>
                    <td>{l.acao_corretiva ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Source>leituras_temperatura e equipamentos_frio. Leitura feita depois da meia-noite (até as 5h) conta para o dia anterior.</Source>
      </Card>
    </div>
  )
}

function CartaoEquip({ e, dia, turno, agora, quem, leituras, onSalvou }: { e: Equipamento; dia: string; turno: Turno; agora: Date; quem: string; leituras: Leitura[]; onSalvou: () => void }) {
  const faixa = { min: e.temp_min, max: e.temp_max }
  const ultima = ultimaLeitura(leituras, e.id, dia, turno)
  const sit = situacaoLeitura(ultima, dia, turno, agora)
  const [txt, setTxt] = useState('')
  const [negativo, setNegativo] = useState(e.modo === 'congelamento')
  const [acao, setAcao] = useState('')
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const bruto = lerTemperatura(txt)
  const valor = bruto == null ? null : negativo ? -Math.abs(bruto) : bruto
  const fora = valor != null && !dentroDaFaixa(valor, faixa)

  const registrar = async () => {
    const msg = validarLeitura(valor, faixa, acao, quem)
    if (msg) return setErro(msg)
    setErro(undefined); setOcupado(true)
    try {
      gravarResponsavel(quem)
      await salvar('leituras_temperatura', {
        equipamento_id: e.id, data: dia, turno, valor: valor!, faixa_min: e.temp_min, faixa_max: e.temp_max, fora_faixa: fora,
        acao_corretiva: fora ? acao.trim() : null, feito_por: quem.trim(), registrado_em: new Date().toISOString(),
      })
      setOk(`Registrado: ${textoTemp(valor)} às ${horaCurta(new Date().toISOString())}`)
      setTxt(''); setAcao('')
      onSalvou()
    } catch (err) { setErro(erroTexto(err)) } finally { setOcupado(false) }
  }

  return (
    <section className={`san-equip ${sit}`} aria-label={e.nome}>
      <header>
        <div><b>{e.nome}</b><small className="op-sub">{NOME_TIPO[e.tipo]} · faixa {textoFaixa(faixa)}</small></div>
        <BadgeLeitura s={sit} />
      </header>
      {ultima && <p className="san-ultima">Última: <b className={ultima.fora_faixa ? 'san-ruim' : ''}>{textoTemp(ultima.valor)}</b> às {horaCurta(ultima.registrado_em)} por {ultima.feito_por}</p>}
      <div className="san-valor">
        <button type="button" className={`btn ${negativo ? '' : 'ghost'} san-sinal`} aria-pressed={negativo} onClick={() => setNegativo(!negativo)} aria-label={negativo ? 'Negativo (abaixo de zero). Tocar para positivo' : 'Positivo. Tocar para negativo'}>{negativo ? '−' : '+'}</button>
        <input inputMode="decimal" aria-label={`Temperatura de ${e.nome} em graus`} placeholder={e.modo === 'congelamento' ? '18' : '3'} value={txt} maxLength={6}
          onChange={(ev) => { const v = ev.target.value; if (/^\s*[-−]/.test(v)) { setNegativo(true); setTxt(v.replace(/^\s*[-−]/, '')) } else setTxt(v); setOk(undefined) }} />
        <span className="san-unid">°C</span>
      </div>
      {fora && (
        <label className="field san-acao"><span><b className="san-ruim">Fora da faixa ({textoFaixa(faixa)}).</b> O que foi feito? (obrigatório)</span>
          <textarea rows={2} maxLength={300} value={acao} onChange={(ev) => setAcao(ev.target.value)} placeholder="ex.: Porta estava aberta. Fechei, tirei os itens sensíveis e medi de novo em 30 min." />
        </label>
      )}
      <button className={`btn op-grande ${fora ? 'danger' : ''}`} disabled={ocupado || bruto == null} onClick={registrar}>{ocupado ? 'Gravando…' : `Registrar ${turno}`}</button>
      {erro && <Notice tone="red">{erro}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}
    </section>
  )
}

function EditorEquipamentos({ itens, onMudou }: { itens: Equipamento[]; onMudou: () => void }) {
  const vazio = { id: undefined as string | undefined, nome: '', tipo: 'geladeira' as TipoEquipamento, modo: 'refrigeracao' as Modo, min: '0', max: '5' }
  const [f, setF] = useState(vazio)
  const [erro, setErro] = useState<string>()
  const faixaDe = (m: Modo) => ({ min: FAIXA_PADRAO[m].min == null ? '' : String(FAIXA_PADRAO[m].min), max: FAIXA_PADRAO[m].max == null ? '' : String(FAIXA_PADRAO[m].max) })
  const num = (s: string) => (s.trim() === '' ? null : lerTemperatura(s))

  const gravar = async () => {
    const min = num(f.min), max = num(f.max)
    if (!f.nome.trim()) return setErro('Dê um nome (ex.: Geladeira 1).')
    if ((f.min.trim() && min == null) || (f.max.trim() && max == null)) return setErro('Faixa inválida: use números como 0, 5 ou -18.')
    if (min == null && max == null) return setErro('Informe pelo menos um limite da faixa.')
    if (min != null && max != null && min > max) return setErro('A mínima não pode ser maior que a máxima.')
    setErro(undefined)
    try {
      await salvar('equipamentos_frio', { ...(f.id ? { id: f.id } : { ordem: itens.length, ativo: true }), nome: f.nome.trim(), tipo: f.tipo, modo: f.modo, temp_min: min, temp_max: max })
      setF(vazio); onMudou()
    } catch (e) { setErro(erroTexto(e)) }
  }
  const remover = async (e: Equipamento) => {
    if (!confirm(`Tirar “${e.nome}” da lista? As leituras antigas continuam na planilha.`)) return
    try { await salvar('equipamentos_frio', { id: e.id, ativo: false }); onMudou() } catch (err) { setErro(erroTexto(err)) }
  }

  return (
    <div>
      <ul className="op-lista">
        {itens.map((e) => (
          <li key={e.id}>
            <span><b>{e.nome}</b><small className="op-sub">{NOME_TIPO[e.tipo]} · {NOME_MODO[e.modo]} · {textoFaixa({ min: e.temp_min, max: e.temp_max })}</small></span>
            <span className="op-acoes">
              <button className="btn ghost op-mini" onClick={() => setF({ id: e.id, nome: e.nome, tipo: e.tipo, modo: e.modo, min: e.temp_min == null ? '' : String(e.temp_min), max: e.temp_max == null ? '' : String(e.temp_max) })}>Editar</button>
              <button className="btn ghost op-mini" onClick={() => remover(e)}>Remover</button>
            </span>
          </li>
        ))}
      </ul>
      <h3 className="op-h3">{f.id ? 'Editar equipamento' : 'Novo equipamento'}</h3>
      <div className="op-form">
        <label className="field"><span>Nome</span><input value={f.nome} maxLength={60} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="ex.: Geladeira 1 (carnes)" /></label>
        <label className="field"><span>Tipo</span>
          <select value={f.tipo} onChange={(e) => { const tipo = e.target.value as TipoEquipamento; const modo = modoPadrao(tipo); setF({ ...f, tipo, modo, ...faixaDe(modo) }) }}>
            {Object.entries(NOME_TIPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field"><span>Uso</span>
          <select value={f.modo} onChange={(e) => { const modo = e.target.value as Modo; setF({ ...f, modo, ...faixaDe(modo) }) }}>
            {Object.entries(NOME_MODO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <div className="op-dupla">
          <label className="field"><span>Mínima °C</span><input inputMode="text" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} placeholder="sem" /></label>
          <label className="field"><span>Máxima °C</span><input inputMode="text" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} placeholder="sem" /></label>
        </div>
      </div>
      <div className="op-botoes">
        <button className="btn" onClick={gravar}>{f.id ? 'Salvar' : 'Adicionar'}</button>
        {f.id && <button className="btn ghost" onClick={() => setF(vazio)}>Cancelar</button>}
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
      <p className="op-legenda">Padrão: refrigeração de 0 a 5 °C; congelamento −18 °C ou menos. Deixe um limite em branco para “sem limite”. Mudar a faixa não altera as leituras já feitas (cada uma guarda a faixa da hora).</p>
    </div>
  )
}
