// Estoque → Entrada rápida: mercadoria que chegou SEM nota fiscal importada (cupom de mercado/atacado).
// Bipa as embalagens (cada bipe soma a quantidade do código), põe o valor pago e dá entrada de uma vez.
// Regras de conta em entrada.ts; gravação em api.ts (fn_entrada_rapida, migração 20261222060000).
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { money, number, percent } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { filtrarPorNome } from '../../lib/codigo/busca'
import { focarCampo, LeitorCodigo, type Achado } from '../../lib/codigo/LeitorCodigo'
import { carregarEntradaRapida, darEntradaRapida, EntradaIndisponivel, incluirInsumoDemo, type EntradaFeita, type FornecedorSimples } from './api'
import InsumoForm from '../cmv/InsumoForm'
import type { CadastroInsumo } from '../cmv/api'
import {
  adicionarInsumo, analisarLinha, desvioAlto, fmtQtd, novoLote, paraEnvio, qtdDaLinha, resumir, somarBipe,
  type Analise, type LinhaEntrada, type ModoPreco,
} from './entrada'
import type { ItemEstoque } from './tipos'
import { dataHora, gravarResponsavel, lerResponsavel, useBaseEstoque } from './ui'
import { useAuth } from '../../lib/auth'

const erroTxt = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Custo por unidade de uso com casas suficientes para centavos de grama (R$ 0,0460/g). */
const custoUso = (v: number | null | undefined, unidade: string) =>
  v == null ? '—' : `${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: v < 1 ? 4 : 2, maximumFractionDigits: v < 1 ? 4 : 2 })}/${unidade}`

// Rascunho: se a página recarregar no meio (celular), a lista volta. Leva o lote junto: reenviar não duplica.
const CHAVE = 'gos-entrada-rapida-rascunho'
type Rascunho = { lote: string; linhas: LinhaEntrada[]; fornecedor: string; obs: string }
function lerRascunho(): Rascunho | null {
  try { const v = sessionStorage.getItem(CHAVE); return v ? (JSON.parse(v) as Rascunho) : null } catch { return null }
}
function gravarRascunho(r: Rascunho | null) {
  try { if (r && r.linhas.length) sessionStorage.setItem(CHAVE, JSON.stringify(r)); else sessionStorage.removeItem(CHAVE) } catch { /* sem armazenamento */ }
}

export default function EntradaRapida() {
  const base = useBaseEstoque()
  const st = useAsync(carregarEntradaRapida, [])

  if ((st.loading && !st.data) || (base.loading && !base.data)) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (base.error) return <ErrorBox error={base.error} />
  if (!st.data || !base.data) return null

  return (
    <div className="est">
      <PageHead title="Entrada rápida" sub="Chegou mercadoria sem nota (mercado, atacado)? Bipe as embalagens, ponha o valor do cupom e dê entrada no estoque." />
      {!st.data.disponivel ? (
        <Notice>
          A entrada rápida ainda não está ligada no banco: falta aplicar a atualização 20261222060000 (entrada rápida). Peça ao responsável pelo sistema.
          Até lá, nada é gravado por esta tela. Compra com nota fiscal: use Compras → Importar nota.
        </Notice>
      ) : (
        <>
          <Formulario itens={base.data.itens} fornecedores={st.data.fornecedores} onFeito={() => { st.reload(); base.reload() }} recarregarItens={base.reload} />
          <Recentes lista={st.data.recentes} demo={base.data.demo} />
        </>
      )}
    </div>
  )
}

function Formulario({ itens, fornecedores, onFeito, recarregarItens }: { itens: ItemEstoque[]; fornecedores: FornecedorSimples[]; onFeito: () => void; recarregarItens: () => void }) {
  const inicial = useMemo(lerRascunho, [])
  const [lote, setLote] = useState(() => inicial?.lote ?? novoLote())
  const [linhas, setLinhasEstado] = useState<LinhaEntrada[]>(() => inicial?.linhas ?? [])
  const [fornecedor, setFornecedor] = useState(inicial?.fornecedor ?? '')
  const [obs, setObs] = useState(inicial?.obs ?? '')
  const { session, role } = useAuth()
  const podeCadastrar = role !== 'operador'
  const [cadastrando, setCadastrando] = useState(false)
  // Sem nome digitado antes, usa o nome (ou o início do e-mail) de quem está logado.
  const nomeLogin = String(session?.user?.user_metadata?.full_name ?? session?.user?.user_metadata?.name ?? session?.user?.email?.split('@')[0] ?? '')
  const [quem, setQuem] = useState(() => lerResponsavel() || nomeLogin)
  const [busca, setBusca] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  // Bipes seguidos chegam antes do React redesenhar: a lista "de verdade" fica aqui.
  const atual = useRef(linhas)
  const setLinhas = (f: (l: LinhaEntrada[]) => LinhaEntrada[]) => { atual.current = f(atual.current); setLinhasEstado(atual.current) }

  useEffect(() => { gravarRascunho({ lote, linhas, fornecedor, obs }) }, [lote, linhas, fornecedor, obs])

  const porId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens])
  const itensLeitor = useMemo(() => itens.map((i) => ({ id: i.id, nome: i.nome, sub: i.categoria, unidade: i.unidadeCompra })), [itens])
  const opcoes = useMemo(() => (busca.trim() ? filtrarPorNome([...itens].sort((a, b) => a.nome.localeCompare(b.nome)), busca, 8) : []), [itens, busca])
  const analises = useMemo(() => linhas.map((l) => analisarLinha(l, porId.get(l.insumoId))), [linhas, porId])
  const resumo = resumir(analises)
  // Insumo cadastrado aqui mesmo (só gestor): entra na lista quando a lista de itens recarregar.
  const criados = useRef(new Set<string>())
  const pendentes = useRef<{ insumoId: string; fator: number | null }[]>([])
  useEffect(() => {
    const prontos = pendentes.current.filter((p) => porId.has(p.insumoId))
    if (!prontos.length) return
    pendentes.current = pendentes.current.filter((p) => !porId.has(p.insumoId))
    setLinhas((l) => prontos.reduce((acc, p) => (p.fator == null ? adicionarInsumo(acc, p.insumoId) : somarBipe(acc, p.insumoId, p.fator)), l))
    const busca = prontos.find((p) => p.fator == null)
    if (busca) focarCampo(`er-qtd-${busca.insumoId}`)
  }, [porId]) // eslint-disable-line react-hooks/exhaustive-deps
  const insumoCriado = (id: string, c: CadastroInsumo) => {
    criados.current.add(id)
    incluirInsumoDemo({ id, nome: c.nome, categoriaId: c.categoriaId, categoria: null, unidadeUso: c.unidadeUso, unidadeCompra: c.unidadeCompra, fator: c.fator, custoUso: c.custo, saldo: 0, minimo: c.estoqueMinimo })
    recarregarItens()
  }
  const formNovo = (nome: string, fim: (id: string | null, c?: CadastroInsumo) => void) => (
    <InsumoForm insumoId={null} nomeInicial={nome} insumos={itens} onFim={fim} />
  )

  const fornecedorId = fornecedores.find((f) => f.nome.trim().toLowerCase() === fornecedor.trim().toLowerCase())?.id ?? null

  const aoBipar = ({ insumoId, fator }: Achado) => {
    const it = porId.get(insumoId)
    if (!it && criados.current.has(insumoId)) {
      pendentes.current.push({ insumoId, fator })
      return { ok: 'Insumo novo cadastrado: entra na lista em instantes.' }
    }
    if (!it) return 'Este insumo não está ativo no estoque.'
    if (confirmar) return 'A confirmação está aberta: este bipe não entrou. Volte para a lista e bipe de novo.'
    setErro(undefined); setOk(undefined)
    setLinhas((l) => somarBipe(l, insumoId, fator))
    const q = qtdDaLinha(atual.current.find((l) => l.insumoId === insumoId)!) ?? 0
    return { ok: `${it.nome}: ${fmtQtd(q)} ${it.unidadeCompra}${fator !== 1 ? ` (+${fmtQtd(fator)} por bipe)` : ''}` }
  }

  const escolher = (id: string) => {
    setLinhas((l) => adicionarInsumo(l, id)); setBusca(''); setErro(undefined); setOk(undefined)
    focarCampo(`er-qtd-${id}`)
  }
  const mudar = (id: string, p: Partial<LinhaEntrada>) => setLinhas((l) => l.map((x) => (x.insumoId === id ? { ...x, ...p } : x)))
  const tirar = (id: string) => setLinhas((l) => l.filter((x) => x.insumoId !== id))
  const limpar = () => { if (confirm('Apagar a lista inteira? Nada foi lançado ainda.')) { setLinhas(() => []); setLote(novoLote()); setErro(undefined) } }

  const pedirConfirmacao = () => {
    setOk(undefined)
    if (!linhas.length) return setErro('Bipe ou busque pelo menos um item.')
    if (resumo.comErro) return setErro(`${resumo.comErro} item(ns) com problema (marcados em vermelho). Corrija antes de dar entrada.`)
    if (!quem.trim()) {
      document.getElementById('entrada-quem')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      document.getElementById('entrada-quem')?.focus()
      return setErro('Escreva seu nome em “Quem está registrando”, lá em cima.')
    }
    setErro(undefined); setConfirmar(true)
  }

  const enviar = async () => {
    setOcupado(true); setErro(undefined)
    try {
      gravarResponsavel(quem)
      const r = await darEntradaRapida({ lote, itens: paraEnvio(analises), fornecedorId, fornecedor, observacao: obs, responsavel: quem })
      setOk(r.repetida
        ? 'Esta entrada já tinha sido lançada (o envio chegou duas vezes). Nada foi lançado de novo.'
        : `Entrada feita: ${r.itens} item(ns)${r.valor ? `, ${money(r.valor)}` : ''}${r.itensSemValor ? ` · ${r.itensSemValor} sem valor (custo não mudou)` : ''}.`)
      setLinhas(() => []); setLote(novoLote()); setObs(''); setFornecedor(''); setConfirmar(false)
      onFeito()
    } catch (e) {
      setErro(erroTxt(e))
      if (e instanceof EntradaIndisponivel) setConfirmar(false)
    } finally { setOcupado(false) }
  }

  return (
    <>
      <Card title="De onde veio">
        <div className="est-form">
          <label className="field"><span>Fornecedor (opcional)</span>
            <input value={fornecedor} list="er-fornecedores" maxLength={120} onChange={(e) => setFornecedor(e.target.value)} placeholder="Escolha ou digite" autoComplete="off" />
            <datalist id="er-fornecedores">{fornecedores.map((f) => <option key={f.id} value={f.nome} />)}</datalist>
          </label>
          <label className="field"><span>Recibo / cupom nº (opcional)</span>
            <input value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: cupom 4521" />
          </label>
          <label className="field"><span>Quem está registrando</span>
            <input id="entrada-quem" value={quem} maxLength={40} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" />
          </label>
        </div>
        {fornecedor.trim() && !fornecedorId && <p className="est-legenda">Fornecedor fora da lista: fica gravado só o nome.</p>}
      </Card>

      <Card title="O que chegou" right={linhas.length ? <button className="btn ghost est-mini" onClick={limpar}>Limpar lista</button> : undefined}>
        <LeitorCodigo itens={itensLeitor} aoAchar={aoBipar} repeticaoTecladoMs={250} dica="Bipe cada embalagem: cada bipe soma 1 embalagem. Leitor USB ou Bluetooth: é só bipar."
          cadastrarInsumo={podeCadastrar ? ({ nome, pronto, cancelar }) => formNovo(nome, (id, c) => {
            if (!id || !c) return cancelar()
            insumoCriado(id, c) // o bipe que vem depois de ligar o código entra pela fila (aoBipar)
            pronto({ id, nome: c.nome, unidade: c.unidadeCompra })
          }) : undefined} />
        <label className="field"><span>Sem código? Busque o insumo</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" autoComplete="off" />
        </label>
        {cadastrando ? formNovo(busca, (id, c) => { setCadastrando(false); if (id && c) { pendentes.current.push({ insumoId: id, fator: null }); insumoCriado(id, c); setBusca('') } }) : busca.trim() && (
          !opcoes.length ? (podeCadastrar
            ? <p className="est-legenda">Nenhum insumo com esse nome. <button type="button" className="btn ghost est-mini" onClick={() => setCadastrando(true)}>Cadastrar insumo novo</button></p>
            : <p className="est-legenda">Nenhum insumo com esse nome. Produto novo: peça ao gestor para cadastrar.</p>) : (
            <ul className="er-opcoes">
              {opcoes.map((i) => (
                <li key={i.id}><button type="button" onClick={() => escolher(i.id)}><b>{i.nome}</b><small>{i.categoria ?? ''} · em {i.unidadeCompra}</small></button></li>
              ))}
            </ul>
          )
        )}

        {!linhas.length ? <Empty>Nada na lista ainda. Bipe a primeira embalagem.</Empty> : (
          <ul className="er-linhas">
            {linhas.map((l, k) => {
              const it = porId.get(l.insumoId)
              return <Linha key={l.insumoId} l={l} a={analises[k]} it={it} mudar={(p) => mudar(l.insumoId, p)} tirar={() => tirar(l.insumoId)} />
            })}
          </ul>
        )}

        {erro && !confirmar && <Notice tone="red">{erro}</Notice>}
        {ok && <Notice tone="ok">{ok}</Notice>}

        <div className="est-rodape er-rodape">
          <div className="er-totais">
            <b>{resumo.itens} item(ns) · {money(resumo.total)}</b>
            {resumo.semValor > 0 && <span>{resumo.semValor} sem valor</span>}
            {resumo.comAviso > 0 && <span className="er-aviso-txt">{resumo.comAviso} com preço fora do normal</span>}
          </div>
          <button className="btn" disabled={ocupado || !linhas.length} onClick={pedirConfirmacao}>Dar entrada</button>
        </div>
      </Card>

      {confirmar && createPortal(
        <Confirmacao
          analises={analises} porId={porId} fornecedor={fornecedor} obs={obs} total={resumo.total} ocupado={ocupado} erro={erro}
          voltar={() => { setConfirmar(false); setErro(undefined) }} confirmar={enviar}
        />, document.body,
      )}
    </>
  )
}

function Linha({ l, a, it, mudar, tirar }: { l: LinhaEntrada; a: Analise; it: ItemEstoque | undefined; mudar: (p: Partial<LinhaEntrada>) => void; tirar: () => void }) {
  const uc = it?.unidadeCompra ?? 'un'
  const uu = it?.unidadeUso ?? 'un'
  const alto = desvioAlto(a.desvio)
  return (
    <li className={a.erro ? 'er-erro' : alto ? 'er-alerta' : ''}>
      <div className="er-topo">
        <div>
          <b>{it?.nome ?? 'Insumo removido'}</b>
          <span className="est-sub">{l.bipes > 0 ? `${l.bipes} bipe(s) · ` : ''}em {uc}{it?.fator && uc !== uu ? ` (1 ${uc} = ${number(it.fator)} ${uu})` : ''}</span>
        </div>
        <button className="btn ghost est-mini" onClick={tirar} aria-label={`Tirar ${it?.nome ?? 'item'} da lista`}>Tirar</button>
      </div>
      <div className="er-campos">
        <label className="field"><span>Quantidade ({uc})</span>
          <span className="est-num">
            <input id={`er-qtd-${l.insumoId}`} inputMode="decimal" value={l.qtdTxt ?? fmtQtd(l.qtd)} onChange={(e) => mudar({ qtdTxt: e.target.value })} aria-invalid={a.qtd == null || a.qtd <= 0} />
            <span>{uc}</span>
          </span>
        </label>
        <div className="field">
          <select className="er-modo" value={l.modo} onChange={(e) => mudar({ modo: e.target.value as ModoPreco })} aria-label="Tipo de valor">
            <option value="total">Total pago (R$)</option>
            <option value="unitario">Preço por {uc} (R$)</option>
          </select>
          <span className="est-num">
            <input inputMode="decimal" value={l.valorTxt} onChange={(e) => mudar({ valorTxt: e.target.value })} placeholder="0,00" aria-invalid={!!a.erro && a.erro.startsWith('Valor')} aria-label={l.modo === 'total' ? 'Total pago' : `Preço por ${uc}`} />
            <span>R$</span>
          </span>
        </div>
      </div>
      {a.erro ? <p className="er-msg red">{a.erro}</p>
        : a.semValor ? <p className="er-msg"><Badge tone="warn">sem valor</Badge> Entra a quantidade, mas não atualiza o custo.</p>
        : (
          <p className="er-msg">
            {l.modo === 'unitario' && a.total != null && <>Total {money(a.total)} · </>}
            Sai a {custoUso(a.custoUsoNovo, uu)}
            {it?.custoUso ? <> (hoje {custoUso(it.custoUso, uu)})</> : <> (primeiro custo deste insumo)</>}
            {a.custoMedio != null && it?.custoUso && <> · custo médio fica {custoUso(a.custoMedio, uu)}</>}
            {alto && <span className="er-aviso-txt"> Preço {percent(Math.abs(a.desvio!))} {a.desvio! > 0 ? 'acima' : 'abaixo'} do custo atual: confira a quantidade e o valor.</span>}
          </p>
        )}
    </li>
  )
}

function Confirmacao({ analises, porId, fornecedor, obs, total, ocupado, erro, voltar, confirmar }: {
  analises: Analise[]; porId: Map<string, ItemEstoque>; fornecedor: string; obs: string; total: number; ocupado: boolean; erro?: string
  voltar: () => void; confirmar: () => void
}) {
  const avisos = analises.filter((a) => desvioAlto(a.desvio)).length
  return (
    <div className="cod-overlay" role="dialog" aria-modal="true" aria-labelledby="er-conf-t" onKeyDown={(e) => { if (e.key === 'Escape' && !ocupado) voltar() }}>
      <div className="cod-modal">
        <header>
          <div>
            <h3 id="er-conf-t">Confirmar entrada no estoque</h3>
            <p>{fornecedor.trim() || 'Sem fornecedor'}{obs.trim() ? ` · ${obs.trim()}` : ''} · {money(total)}</p>
          </div>
        </header>
        <div className="cod-modal-corpo">
          <ul className="er-conf">
            {analises.map((a) => {
              const it = porId.get(a.insumoId)
              return (
                <li key={a.insumoId}>
                  <span><b>+{fmtQtd(a.qtd ?? 0)} {it?.unidadeCompra}</b> {it?.nome}</span>
                  <span className="est-sub">{a.semValor ? 'sem valor: custo não muda' : `${money(a.total)} · custo ${custoUso(a.custoMedio, it?.unidadeUso ?? 'un')}`}{desvioAlto(a.desvio) ? ' · preço fora do normal' : ''}</span>
                </li>
              )
            })}
          </ul>
          {avisos > 0 && <Notice>{avisos} item(ns) com preço mais de 30% diferente do custo atual. Se o preço mudou mesmo, pode confirmar; senão, volte e corrija.</Notice>}
          {erro && <Notice tone="red">{erro}</Notice>}
        </div>
        <footer>
          <button className="btn" disabled={ocupado} onClick={confirmar} autoFocus>{ocupado ? 'Lançando…' : 'Confirmar entrada'}</button>
          <button className="btn ghost" disabled={ocupado} onClick={voltar}>Voltar e corrigir</button>
        </footer>
      </div>
    </div>
  )
}

function Recentes({ lista, demo }: { lista: EntradaFeita[]; demo: boolean }) {
  return (
    <Card title="Últimas entradas rápidas">
      {!lista.length ? <Empty>Nenhuma entrada rápida ainda.</Empty> : (
        <div className="scroll">
          <table className="est-tabela">
            <thead><tr><th>Quando</th><th>Fornecedor</th><th className="r">Itens</th><th className="r">Valor</th><th>Quem</th></tr></thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id}>
                  <td data-r="Quando">{dataHora(e.em)}</td>
                  <td data-r="Fornecedor"><b>{e.fornecedor ?? '—'}</b>{e.observacao && <span className="est-sub">{e.observacao}</span>}</td>
                  <td className="r" data-r="Itens">{e.itens}{e.itensSemValor ? ` (${e.itensSemValor} sem valor)` : ''}</td>
                  <td className="r" data-r="Valor">{money(e.valor)}</td>
                  <td data-r="Quem">{e.responsavel ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="est-legenda">Lançou errado? Faça uma contagem do item para acertar o saldo (ou peça ao gestor).</p>
      <Source>{demo ? 'dados de exemplo' : 'entradas_rapidas, movimentacoes_estoque'}</Source>
    </Card>
  )
}
