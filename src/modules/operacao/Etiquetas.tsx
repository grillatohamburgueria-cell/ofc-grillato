import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { excluirPreset, gravarResponsavel, lerResponsavel, listarPresets, salvarPreset, usarPresetsSugeridos, type Origem } from './api'
import {
  calcularValidade, copiasValidas, dataHoraCurta, deInputDataHora, NOME_CONSERVACAO, paraHoras, paraInputDataHora, TAMANHOS, textoValidade,
  type Conservacao, type PresetEtiqueta, type TamanhoId,
} from './regras'

type Dados = {
  nome: string
  conservacao: Conservacao
  temperatura: string
  tipo: 'preparo' | 'abertura'
  inicio: string // datetime-local
  validade: string
  unidade: 'horas' | 'dias'
  responsavel: string
  lote: string
  observacao: string
}

const CHAVE_TAM = 'gos-operacao-tamanho'
const lerTam = (): TamanhoId => { try { const t = localStorage.getItem(CHAVE_TAM); return t && t in TAMANHOS ? (t as TamanhoId) : '60x40' } catch { return '60x40' } }

function dadosDoPreset(p: PresetEtiqueta | null, responsavel: string): Dados {
  const dias = p && p.validadeHoras >= 24 && p.validadeHoras % 24 === 0
  return {
    nome: p?.nome ?? '', conservacao: p?.conservacao ?? 'refrigerado', temperatura: p?.temperatura ?? '', tipo: 'preparo',
    inicio: paraInputDataHora(new Date()), validade: p ? String(dias ? p.validadeHoras / 24 : p.validadeHoras) : '', unidade: dias || !p ? 'dias' : 'horas',
    responsavel, lote: '', observacao: p?.observacao ?? '',
  }
}

export function OrigemAviso({ origem, o_que }: { origem: Origem; o_que: string }) {
  if (origem === 'local') return <Notice>{o_que} ficam guardadas só neste aparelho por enquanto: o banco ainda não tem a tabela da Operação (o gestor precisa aplicar a atualização). Em outro tablet ou celular elas não aparecem.</Notice>
  return null
}

export default function Etiquetas() {
  const { data, error, loading, reload } = useAsync(listarPresets, [])
  const [sel, setSel] = useState<string | null>(null)
  const [d, setD] = useState<Dados>(() => dadosDoPreset(null, lerResponsavel()))
  const [copias, setCopias] = useState(1)
  const [tam, setTam] = useState<TamanhoId>(lerTam)
  const [editando, setEditando] = useState(false)
  const [msg, setMsg] = useState<string>()

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!data) return null

  const escolher = (p: PresetEtiqueta | null) => { setSel(p?.id ?? 'livre'); setD(dadosDoPreset(p, d.responsavel)); setMsg(undefined) }
  const inicio = deInputDataHora(d.inicio)
  const valNum = Number(d.validade.replace(',', '.'))
  const horas = valNum > 0 ? paraHoras(valNum, d.unidade) : null
  const validade = inicio && horas ? calcularValidade(inicio, horas) : null
  const faltando = [!d.nome.trim() && 'nome do produto', !inicio && 'data de preparo/abertura', !validade && 'validade', !d.responsavel.trim() && 'responsável'].filter(Boolean) as string[]

  const imprimir = () => {
    if (faltando.length) return setMsg(`Falta preencher: ${faltando.join(', ')}.`)
    gravarResponsavel(d.responsavel.trim())
    try { localStorage.setItem(CHAVE_TAM, tam) } catch { /* sem armazenamento */ }
    imprimirEtiquetas(tam)
  }
  const etq = validade && inicio ? { ...d, inicioD: inicio, validadeD: validade } : null

  return (
    <div className="op">
      <PageHead title="Etiquetas" sub="Etiqueta de validade para o que foi preparado ou aberto. Escolha o item, confira os dados e imprima quantas precisar." />
      <OrigemAviso origem={data.origem} o_que="As validades" />

      <Card title="1. Qual item?" right={<button className="btn ghost op-mini" onClick={() => setEditando(!editando)}>{editando ? 'Fechar edição' : 'Editar validades'}</button>}>
        {editando ? (
          <EditorPresets itens={data.itens} onMudou={reload} />
        ) : (
          <>
            {!data.itens.length && (
              <Empty>
                Nenhum item com validade cadastrada.{' '}
                <button className="btn op-mini" onClick={async () => { await usarPresetsSugeridos(); reload() }}>Começar com a lista sugerida</button>
              </Empty>
            )}
            <div className="op-presets">
              {data.itens.map((p) => (
                <button key={p.id} className={`op-preset ${sel === p.id ? 'ativo' : ''}`} onClick={() => escolher(p)} aria-pressed={sel === p.id}>
                  <b>{p.nome}</b>
                  <span className={`op-cons ${p.conservacao}`}>{NOME_CONSERVACAO[p.conservacao]}</span>
                  <small>Validade: {textoValidade(p.validadeHoras)}</small>
                </button>
              ))}
              <button className={`op-preset livre ${sel === 'livre' ? 'ativo' : ''}`} onClick={() => escolher(null)} aria-pressed={sel === 'livre'}>
                <b>Outro item</b><small>digitar os dados</small>
              </button>
            </div>
            <p className="op-legenda">As validades são do cadastro da loja. A lista sugerida é só um ponto de partida conservador: confira com o responsável técnico ou a vigilância sanitária e ajuste em “Editar validades”.</p>
          </>
        )}
      </Card>

      {sel && !editando && (
        <div className="grid g2">
          <Card title="2. Dados da etiqueta">
            <div className="op-form">
              <label className="field op-largo"><span>Produto</span><input value={d.nome} maxLength={60} onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
              <label className="field"><span>Etiqueta de</span>
                <select value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value as Dados['tipo'] })}>
                  <option value="preparo">Preparo (manipulado)</option>
                  <option value="abertura">Abertura de embalagem</option>
                </select>
              </label>
              <label className="field"><span>{d.tipo === 'preparo' ? 'Preparado em' : 'Aberto em'}</span><input type="datetime-local" value={d.inicio} onChange={(e) => setD({ ...d, inicio: e.target.value })} /></label>
              <label className="field"><span>Conservação</span>
                <select value={d.conservacao} onChange={(e) => setD({ ...d, conservacao: e.target.value as Conservacao })}>
                  {(Object.keys(NOME_CONSERVACAO) as Conservacao[]).map((c) => <option key={c} value={c}>{NOME_CONSERVACAO[c]}</option>)}
                </select>
              </label>
              <label className="field"><span>Temperatura (opcional)</span><input value={d.temperatura} maxLength={30} onChange={(e) => setD({ ...d, temperatura: e.target.value })} placeholder="ex.: 0 a 4 °C" /></label>
              <div className="op-dupla">
                <label className="field"><span>Validade</span><input inputMode="decimal" value={d.validade} onChange={(e) => setD({ ...d, validade: e.target.value })} /></label>
                <label className="field"><span>&nbsp;</span>
                  <select value={d.unidade} onChange={(e) => setD({ ...d, unidade: e.target.value as Dados['unidade'] })} aria-label="Unidade da validade">
                    <option value="horas">horas</option><option value="dias">dias</option>
                  </select>
                </label>
              </div>
              <label className="field"><span>Responsável</span><input value={d.responsavel} maxLength={40} onChange={(e) => setD({ ...d, responsavel: e.target.value })} placeholder="Nome de quem preparou" /></label>
              <label className="field"><span>Lote (opcional)</span><input value={d.lote} maxLength={20} onChange={(e) => setD({ ...d, lote: e.target.value })} /></label>
            </div>
          </Card>
          <Card title="3. Imprimir">
            <div className="op-form">
              <label className="field"><span>Tamanho da etiqueta</span>
                <select value={tam} onChange={(e) => setTam(e.target.value as TamanhoId)}>
                  {(Object.keys(TAMANHOS) as TamanhoId[]).map((t) => <option key={t} value={t}>{TAMANHOS[t].nome}</option>)}
                </select>
              </label>
              <label className="field"><span>Cópias</span>
                <span className="op-copias">
                  <button className="btn ghost" onClick={() => setCopias(copiasValidas(copias - 1))} aria-label="Menos uma cópia">−</button>
                  <input inputMode="numeric" value={copias} onChange={(e) => setCopias(copiasValidas(Number(e.target.value)))} aria-label="Número de cópias" />
                  <button className="btn ghost" onClick={() => setCopias(copiasValidas(copias + 1))} aria-label="Mais uma cópia">+</button>
                </span>
              </label>
            </div>
            <div className="op-previa" aria-label="Prévia da etiqueta">
              {etq ? <Etiqueta tam={tam} e={etq} /> : <Empty>Preencha a data e a validade para ver a prévia.</Empty>}
            </div>
            {msg && <Notice tone="red">{msg}</Notice>}
            <button className="btn op-grande" onClick={imprimir}>Imprimir {copias} etiqueta{copias > 1 ? 's' : ''}</button>
            <p className="op-legenda">Na janela de impressão, escolha a impressora de etiquetas, margens “Nenhuma” e escala 100%. O tamanho do papel deve ser o mesmo da etiqueta.</p>
          </Card>
        </div>
      )}
      {etq && <AreaImpressao tam={tam} copias={copias} e={etq} />}
    </div>
  )
}

type EtqDados = Dados & { inicioD: Date; validadeD: Date }

function Etiqueta({ tam, e }: { tam: TamanhoId; e: EtqDados }) {
  const t = TAMANHOS[tam]
  const pequena = t.h <= 30
  return (
    <div className={`op-etq ${pequena ? 'pequena' : ''}`} style={{ ['--w' as string]: `${t.w}mm`, ['--h' as string]: `${t.h}mm` }}>
      <div className="op-etq-nome">{e.nome.trim().toUpperCase()}</div>
      <div className="op-etq-cons">{NOME_CONSERVACAO[e.conservacao].toUpperCase()}{e.temperatura.trim() && ` · ${e.temperatura.trim()}`}</div>
      <div className="op-etq-linha"><span>{e.tipo === 'preparo' ? 'MANIPULADO' : 'ABERTO'}:</span> {dataHoraCurta(e.inicioD)}</div>
      <div className="op-etq-val"><span>VALIDADE:</span> {dataHoraCurta(e.validadeD)}</div>
      <div className="op-etq-pe"><span>Resp.: {e.responsavel.trim() || '—'}</span>{e.lote.trim() && <span>Lote: {e.lote.trim()}</span>}</div>
      {!pequena && e.observacao.trim() && <div className="op-etq-obs">{e.observacao.trim()}</div>}
    </div>
  )
}

/** Fica escondida na tela; na impressão, é a única coisa que aparece. */
function AreaImpressao({ tam, copias, e }: { tam: TamanhoId; copias: number; e: EtqDados }) {
  return createPortal(
    <div className="op-impressao" aria-hidden="true">
      {Array.from({ length: copiasValidas(copias) }, (_, i) => <Etiqueta key={i} tam={tam} e={e} />)}
    </div>,
    document.body,
  )
}

function imprimirEtiquetas(tam: TamanhoId) {
  const t = TAMANHOS[tam]
  const estilo = document.createElement('style')
  estilo.textContent = `@page { size: ${t.w}mm ${t.h}mm; margin: 0; }`
  document.head.appendChild(estilo)
  document.body.classList.add('op-imprimindo')
  let feito = false
  const fim = () => {
    if (feito) return
    feito = true
    estilo.remove()
    document.body.classList.remove('op-imprimindo')
    window.removeEventListener('afterprint', fim)
  }
  window.addEventListener('afterprint', fim)
  window.print()
  setTimeout(fim, 1000) // navegadores que não disparam afterprint
}

function EditorPresets({ itens, onMudou }: { itens: PresetEtiqueta[]; onMudou: () => void }) {
  const vazio = { nome: '', conservacao: 'refrigerado' as Conservacao, validade: '', unidade: 'dias' as 'horas' | 'dias', temperatura: '', observacao: '' }
  const [f, setF] = useState(vazio)
  const [id, setId] = useState<string | null>(null)
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { setErro(undefined) }, [id])

  const editar = (p: PresetEtiqueta) => {
    const dias = p.validadeHoras >= 24 && p.validadeHoras % 24 === 0
    setId(p.id)
    setF({ nome: p.nome, conservacao: p.conservacao, validade: String(dias ? p.validadeHoras / 24 : p.validadeHoras), unidade: dias ? 'dias' : 'horas', temperatura: p.temperatura ?? '', observacao: p.observacao ?? '' })
  }
  const salvar = async () => {
    const v = Number(f.validade.replace(',', '.'))
    if (!f.nome.trim() || !(v > 0)) return setErro('Preencha o nome e uma validade maior que zero.')
    setOcupado(true)
    try {
      await salvarPreset({ id: id ?? undefined, nome: f.nome, conservacao: f.conservacao, validadeHoras: paraHoras(v, f.unidade), temperatura: f.temperatura, observacao: f.observacao, ordem: id ? itens.find((x) => x.id === id)?.ordem ?? 0 : itens.length })
      setF(vazio); setId(null); onMudou()
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const remover = async (p: PresetEtiqueta) => {
    if (!confirm(`Remover "${p.nome}" da lista?`)) return
    try { await excluirPreset(p.id); onMudou() } catch (e) { setErro(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div>
      {itens.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Item</th><th>Conservação</th><th>Validade</th><th></th></tr></thead>
            <tbody>
              {itens.map((p) => (
                <tr key={p.id}>
                  <td>{p.nome}{p.temperatura && <small className="op-sub">{p.temperatura}</small>}</td>
                  <td>{NOME_CONSERVACAO[p.conservacao]}</td>
                  <td>{textoValidade(p.validadeHoras)}</td>
                  <td className="r"><span className="op-acoes"><button className="btn ghost op-mini" onClick={() => editar(p)}>Editar</button><button className="btn ghost op-mini" onClick={() => remover(p)}>Remover</button></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="op-h3">{id ? 'Editar item' : 'Novo item'}</h3>
      <div className="op-form">
        <label className="field op-largo"><span>Nome</span><input value={f.nome} maxLength={60} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="ex.: Molho especial" /></label>
        <label className="field"><span>Conservação</span>
          <select value={f.conservacao} onChange={(e) => setF({ ...f, conservacao: e.target.value as Conservacao })}>
            {(Object.keys(NOME_CONSERVACAO) as Conservacao[]).map((c) => <option key={c} value={c}>{NOME_CONSERVACAO[c]}</option>)}
          </select>
        </label>
        <div className="op-dupla">
          <label className="field"><span>Validade</span><input inputMode="decimal" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} /></label>
          <label className="field"><span>&nbsp;</span>
            <select value={f.unidade} onChange={(e) => setF({ ...f, unidade: e.target.value as 'horas' | 'dias' })} aria-label="Unidade"><option value="horas">horas</option><option value="dias">dias</option></select>
          </label>
        </div>
        <label className="field"><span>Temperatura (opcional)</span><input value={f.temperatura} maxLength={30} onChange={(e) => setF({ ...f, temperatura: e.target.value })} placeholder="ex.: 0 a 4 °C" /></label>
        <label className="field op-largo"><span>Observação (opcional, sai nas etiquetas grandes)</span><input value={f.observacao} maxLength={120} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></label>
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="op-botoes">
        <button className="btn" onClick={salvar} disabled={ocupado}>{id ? 'Salvar alteração' : 'Adicionar item'}</button>
        {id && <button className="btn ghost" onClick={() => { setId(null); setF(vazio) }}>Cancelar</button>}
        {!itens.length && <button className="btn ghost" onClick={async () => { await usarPresetsSugeridos(); onMudou() }}>Usar lista sugerida</button>}
      </div>
    </div>
  )
}
