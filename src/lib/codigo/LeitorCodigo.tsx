// Barra de leitura de código de barras usada no Recebimento, na Contagem e nas Perdas.
// - Leitor USB/Bluetooth: é só bipar, em qualquer lugar da tela.
// - Celular: botão "Ler com a câmera".
// - Digitar o código à mão também funciona.
// Código desconhecido: pergunta qual insumo é, grava a ligação e segue.
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAsync } from '../useAsync'
import { carregarCodigos, CodigoJaUsado, salvarCodigo } from './api'
import { criarFiltroRepeticao } from './bipe'
import { avaliarLeitura, filtrarPorNome, lerFator, type CodigoInsumo, type IndiceCodigos } from './busca'
import { avisarLeitura } from './camera'
import { useLeitorTeclado } from './useLeitorTeclado'
import './codigo.css'

const Camera = lazy(() => import('./Camera'))

export type ItemLeitor = { id: string; nome: string; sub?: string | null; unidade?: string | null }
export type Achado = { insumoId: string; fator: number; codigo: string; nome: string }

type Props = {
  /** Insumos para a busca de "qual insumo é?" e para mostrar o nome do que foi lido. */
  itens: ItemLeitor[]
  /**
   * Chamado ao achar o insumo. Devolva um texto para avisar um problema (ex.: "não está nesta contagem")
   * ou { ok: texto } para trocar a mensagem de sucesso.
   */
  aoAchar: (a: Achado) => string | { ok: string } | void
  ativo?: boolean
  dica?: string
  /**
   * Janela (ms) em que o MESMO código lido pelo leitor USB/Bluetooth é ignorado (padrão 1500).
   * Telas que contam por bipe (Entrada rápida) usam um valor baixo: bipar 3 vezes = 3 embalagens.
   */
  repeticaoTecladoMs?: number
  /**
   * Só para gestor: no "Código novo", oferece cadastrar um insumo que ainda não existe.
   * Desenha o formulário; chame pronto() com o insumo criado (o código é ligado a ele em seguida).
   */
  cadastrarInsumo?: (p: { nome: string; pronto: (it: ItemLeitor) => void; cancelar: () => void }) => ReactNode
}

type Aviso = { tom: 'ok' | 'warn' | 'red'; texto: string }

const fmtFator = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

export function LeitorCodigo({ itens, aoAchar, ativo = true, dica, repeticaoTecladoMs = 1500, cadastrarInsumo }: Props) {
  const st = useAsync(carregarCodigos, [])
  const [extra, setExtra] = useState<CodigoInsumo[]>([])
  const [camera, setCamera] = useState(false)
  const [novo, setNovo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso>()
  const [manual, setManual] = useState('')
  const filtro = useRef(criarFiltroRepeticao(1500))
  const filtroTeclado = useRef(criarFiltroRepeticao(repeticaoTecladoMs))
  const timerAviso = useRef(0)

  const indice: IndiceCodigos | null = useMemo(() => {
    if (!st.data) return null
    if (!extra.length) return st.data
    const m = new Map(st.data)
    for (const c of extra) m.set(c.codigo, c)
    return m
  }, [st.data, extra])
  const porId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens])

  const avisar = useCallback((a: Aviso) => {
    setAviso(a)
    window.clearTimeout(timerAviso.current)
    timerAviso.current = window.setTimeout(() => setAviso(undefined), 7000)
  }, [])

  const achar = (reg: CodigoInsumo, codigo: string) => {
    const nome = porId.get(reg.insumoId)?.nome ?? 'Insumo'
    const msg = aoAchar({ insumoId: reg.insumoId, fator: reg.fator, codigo, nome })
    if (typeof msg === 'string') { avisar({ tom: 'warn', texto: msg }); return }
    if (msg) { avisar({ tom: 'ok', texto: msg.ok }); return }
    avisar({ tom: 'ok', texto: `${nome}${reg.fator !== 1 ? ` (este código = ${fmtFator(reg.fator)} ${porId.get(reg.insumoId)?.unidade ?? 'un.'})` : ''}${reg.descricao ? ` · ${reg.descricao}` : ''}` })
  }

  const ler = (bruto: string, fonte: 'teclado' | 'camera' | 'manual') => {
    const t = performance.now()
    if (fonte !== 'manual' && !(fonte === 'teclado' ? filtroTeclado : filtro).current(bruto.trim(), t)) return
    if (!indice) { avisar({ tom: 'warn', texto: st.error ? 'Não deu para carregar os códigos. Atualize a página.' : 'Ainda carregando os códigos… bipe de novo em instantes.' }); return }
    const r = avaliarLeitura(indice, bruto)
    if (r.tipo === 'erro') { if (fonte !== 'teclado') avisarLeitura(false); avisar({ tom: 'red', texto: `${r.motivo} (${r.codigo})` }); return }
    if (r.tipo === 'novo') { setNovo(r.codigo); return }
    achar(r.reg, r.codigo)
  }

  useLeitorTeclado(ativo && !camera && !novo, (c) => ler(c, 'teclado'))

  const enviarManual = (e: FormEvent) => {
    e.preventDefault()
    if (!manual.trim()) return
    ler(manual, 'manual')
    setManual('')
  }

  if (!ativo) return null
  return (
    <div className="cod-barra">
      <div className="cod-linha">
        <button type="button" className="btn cod-camera-btn" onClick={() => setCamera(true)}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 5h2v14H3zm3 0h1v14H6zm2 0h2v14H8zm3 0h1v14h-1zm3 0h2v14h-2zm3 0h1v14h-1zm2 0h2v14h-2z" /></svg>
          Ler com a câmera
        </button>
        <form className="cod-manual" onSubmit={enviarManual}>
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="ou digite o código" inputMode="numeric" autoComplete="off" aria-label="Código de barras" maxLength={120} />
          <button type="submit" className="btn ghost" disabled={!manual.trim()}>Buscar</button>
        </form>
      </div>
      <p className="cod-dica">
        <span className={`cod-ponto ${st.data ? 'ok' : ''}`} aria-hidden="true" />
        {st.loading && !st.data ? 'Carregando códigos…' : st.error ? 'Códigos não carregaram: o leitor não vai achar os itens.' : (dica ?? 'Leitor USB ou Bluetooth: é só bipar.')}
      </p>
      <div aria-live="polite">{aviso && <p className={`cod-aviso ${aviso.tom}`}>{aviso.texto}</p>}</div>
      {/* Janelas no <body>: assim ficam por cima de tudo (menu, botão de suporte). */}
      {camera && createPortal(
        <Suspense fallback={<div className="cod-camera"><div className="cod-camera-topo"><span>Abrindo a câmera…</span></div></div>}>
          <Camera fechar={() => setCamera(false)} aoLer={(c) => { setCamera(false); ler(c, 'camera') }} />
        </Suspense>, document.body,
      )}
      {novo && createPortal(
        <NovoCodigo
          codigo={novo} itens={itens} cadastrarInsumo={cadastrarInsumo}
          fechar={() => setNovo(null)}
          jaUsado={() => { setNovo(null); st.reload(); avisar({ tom: 'warn', texto: 'Este código já tinha sido ligado a um insumo. Bipe de novo.' }) }}
          salvo={(reg) => { setExtra((x) => [...x, reg]); setNovo(null); achar(reg, reg.codigo) }}
        />, document.body,
      )}
    </div>
  )
}

function NovoCodigo({ codigo, itens, fechar, salvo, jaUsado, cadastrarInsumo }: {
  codigo: string; itens: ItemLeitor[]; fechar: () => void; salvo: (r: CodigoInsumo) => void; jaUsado: () => void; cadastrarInsumo?: Props['cadastrarInsumo']
}) {
  const [busca, setBusca] = useState('')
  const [criando, setCriando] = useState(false)
  const [escolhido, setEscolhido] = useState<ItemLeitor | null>(null)
  const [fatorTxt, setFatorTxt] = useState('1')
  const [desc, setDesc] = useState('')
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const lista = useMemo(() => filtrarPorNome([...itens].sort((a, b) => a.nome.localeCompare(b.nome)), busca), [itens, busca])
  const fator = lerFator(fatorTxt)

  const salvar = async () => {
    if (!escolhido) return setErro('Escolha o insumo.')
    if (fator == null) return setErro('Quantidade inválida. Use um número maior que zero (ex.: 1, 12 ou 0,5).')
    setErro(undefined); setOcupado(true)
    try {
      salvo(await salvarCodigo({ codigo, insumoId: escolhido.id, fator, descricao: desc }))
    } catch (e) {
      if (e instanceof CodigoJaUsado) jaUsado()
      else setErro(e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  return (
    <div className="cod-overlay" role="dialog" aria-modal="true" aria-labelledby="cod-novo-t" onKeyDown={(e) => { if (e.key === 'Escape') fechar() }}>
      <div className="cod-modal">
        <header>
          <div>
            <h3 id="cod-novo-t">Código novo: qual insumo é?</h3>
            <p>Código <b className="num">{codigo}</b>. Escolha o insumo uma vez; nas próximas, é só bipar.</p>
          </div>
          <button className="btn ghost" onClick={fechar} aria-label="Fechar">Fechar</button>
        </header>
        <div className="cod-modal-corpo">
          {criando && cadastrarInsumo ? (
            cadastrarInsumo({ nome: busca, pronto: (it) => { setEscolhido(it); setCriando(false); setErro(undefined) }, cancelar: () => setCriando(false) })
          ) : !escolhido ? (
            <>
              <label className="field"><span>Buscar insumo</span>
                <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" />
              </label>
              {!lista.length ? <p className="cod-dica">Nenhum insumo com esse nome.{cadastrarInsumo ? '' : ' Se é um produto novo, peça ao gestor para cadastrar o insumo.'}</p> : (
                <ul className="cod-opcoes">
                  {lista.map((i) => (
                    <li key={i.id}><button type="button" onClick={() => { setEscolhido(i); setErro(undefined) }}>
                      <b>{i.nome}</b>{i.sub && <small>{i.sub}</small>}
                    </button></li>
                  ))}
                </ul>
              )}
              {cadastrarInsumo && <button type="button" className="btn ghost" onClick={() => setCriando(true)}>Não está na lista? Cadastrar novo</button>}
            </>
          ) : (
            <>
              <p className="cod-escolhido"><span>Insumo: <b>{escolhido.nome}</b></span> <button type="button" className="btn ghost" onClick={() => setEscolhido(null)}>Trocar</button></p>
              <label className="field"><span>Quantos {escolhido.unidade ? `“${escolhido.unidade}”` : 'unidades de compra'} vêm em cada embalagem com este código?</span>
                <input inputMode="decimal" value={fatorTxt} onChange={(e) => setFatorTxt(e.target.value)} aria-invalid={fator == null} />
              </label>
              <p className="cod-dica">Normalmente 1. Exemplo: se o insumo é contado em “lata” e este código é do fardo com 12, ponha 12. Se o insumo é em “fardo” e este é de uma lata, ponha 0,0833 (1/12).</p>
              <label className="field"><span>Embalagem / marca (opcional)</span>
                <input value={desc} maxLength={80} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: fardo 12 latas, marca X" />
              </label>
            </>
          )}
          {erro && <p className="cod-aviso red" role="alert">{erro}</p>}
        </div>
        {!criando && <footer>
          <button className="btn" disabled={!escolhido || ocupado} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar e continuar'}</button>
          <button className="btn ghost" onClick={fechar} disabled={ocupado}>Agora não</button>
        </footer>}
      </div>
    </div>
  )
}

/** Rola até o campo, põe o cursor nele e pisca a linha (classe cod-destaque). */
export function focarCampo(inputId: string, linha?: HTMLElement | null) {
  // Espera o React desenhar (o item pode ter acabado de aparecer por causa de um filtro).
  window.setTimeout(() => {
    const el = document.getElementById(inputId) as HTMLInputElement | null
    if (!el) return
    const caixa = linha ?? el.closest('li') ?? el
    caixa.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.focus({ preventScroll: true })
    // Cursor no fim, sem selecionar: a próxima bipada não apaga o que já está no campo.
    try { el.setSelectionRange(el.value.length, el.value.length) } catch { /* campo sem seleção */ }
    caixa.classList.remove('cod-destaque')
    void caixa.offsetWidth
    caixa.classList.add('cod-destaque')
    window.setTimeout(() => caixa.classList.remove('cod-destaque'), 2200)
  }, 30)
}
