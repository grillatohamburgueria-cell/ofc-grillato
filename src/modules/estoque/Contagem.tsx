import { useEffect, useMemo, useState } from 'react'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { money, number } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { focarCampo, LeitorCodigo, type Achado } from '../../lib/codigo/LeitorCodigo'
import {
  abrirContagem, cancelarContagem, finalizarContagem, itensDaContagem, listarContagens, registrarContagem, type ModoGravacao,
} from './api'
import { divergencia, resumoContagem } from './regras'
import type { Contagem as TContagem, ItemContagem, ItemEstoque } from './tipos'
import { dataHora, gravarResponsavel, lerNumero, lerResponsavel, qtdCompra, useBaseEstoque } from './ui'

const erroTxt = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function Contagem() {
  const st = useAsync(listarContagens, [])
  const base = useBaseEstoque()
  const [quem, setQuem] = useState(lerResponsavel)

  if ((st.loading && !st.data) || (base.loading && !base.data)) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (base.error) return <ErrorBox error={base.error} />
  if (!st.data || !base.data) return null

  const itens = new Map(base.data.itens.map((i) => [i.id, i]))
  const aberta = st.data.find((c) => c.status === 'aberta')
  const recarregar = () => { st.reload(); base.reload() }

  return (
    <div className="est">
      <PageHead title="Contagem de estoque" sub="Conte o que tem de verdade na cozinha. No fim, o sistema acerta o saldo e mostra a diferença em quantidade e em R$." />
      <label className="field est-quem"><span>Quem está contando</span>
        <input value={quem} maxLength={40} onChange={(e) => setQuem(e.target.value)} onBlur={() => quem.trim() && gravarResponsavel(quem)} placeholder="Seu nome" />
      </label>
      {aberta
        ? <Contando key={aberta.id} sessao={aberta} itens={itens} categorias={base.data.categorias} quem={quem} onFim={recarregar} />
        : <Nova categorias={base.data.categorias} itens={base.data.itens} quem={quem} onAberta={recarregar} />}
      <Historico contagens={st.data.filter((c) => c.status !== 'aberta')} itens={itens} />
    </div>
  )
}

// ───────────── Começar ─────────────

function Nova({ categorias, itens, quem, onAberta }: { categorias: { id: string; nome: string }[]; itens: ItemEstoque[]; quem: string; onAberta: () => void }) {
  const [escopo, setEscopo] = useState<'tudo' | 'categoria'>('tudo')
  const [cat, setCat] = useState('')
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const n = escopo === 'tudo' ? itens.length : itens.filter((i) => i.categoriaId === cat).length

  const comecar = async () => {
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem está contando”.')
    if (escopo === 'categoria' && !cat) return setErro('Escolha a categoria.')
    setErro(undefined); setOcupado(true)
    try {
      gravarResponsavel(quem)
      await abrirContagem({ escopo, categoriaId: cat || null, categoriaNome: categorias.find((c) => c.id === cat)?.nome ?? null, responsavel: quem })
      onAberta()
    } catch (e) { setErro(erroTxt(e)) } finally { setOcupado(false) }
  }

  return (
    <Card title="Começar uma contagem" sub="Melhor com a cozinha parada (antes de abrir ou depois de fechar).">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={escopo === 'tudo'} onClick={() => setEscopo('tudo')}>Tudo</button>
        <button role="tab" aria-selected={escopo === 'categoria'} onClick={() => setEscopo('categoria')}>Uma categoria</button>
      </div>
      {escopo === 'categoria' && (
        <label className="field"><span>Categoria</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Escolha…</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
      )}
      <p className="est-legenda">{n} insumo(s) para contar. Não há cadastro de local (geladeira, freezer, estoque seco) nos insumos; por enquanto dá para separar por categoria.</p>
      {erro && <Notice tone="red">{erro}</Notice>}
      <button className="btn est-grande" disabled={ocupado || !n} onClick={comecar}>{ocupado ? 'Abrindo…' : 'Começar contagem'}</button>
    </Card>
  )
}

// ───────────── Contando ─────────────

function Contando({ sessao, itens, categorias, quem, onFim }: { sessao: TContagem; itens: Map<string, ItemEstoque>; categorias: { id: string; nome: string }[]; quem: string; onFim: () => void }) {
  const st = useAsync(() => itensDaContagem(sessao.id), [sessao.id])
  const [rasc, setRasc] = useState<Record<string, string>>({})
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState('')
  const [soFaltam, setSoFaltam] = useState(false)
  const [etapa, setEtapa] = useState<'contar' | 'conferir'>('contar')
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const [modo, setModo] = useState<ModoGravacao | null>(null)
  const [somar, setSomar] = useState(() => { try { return localStorage.getItem('gos-contagem-somar') === '1' } catch { return false } })
  const pendentes = Object.keys(rasc).length
  const itensLeitor = useMemo(() => [...itens.values()].map((i) => ({ id: i.id, nome: i.nome, sub: i.categoria, unidade: i.unidadeCompra })), [itens])

  useEffect(() => {
    if (!pendentes) return
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', aviso)
    return () => window.removeEventListener('beforeunload', aviso)
  }, [pendentes])

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase()
    return (st.data ?? [])
      .map((ic) => ({ ic, it: itens.get(ic.insumoId) }))
      .filter(({ it }) => !b || (it?.nome ?? '').toLowerCase().includes(b))
      .filter(({ it }) => !cat || it?.categoriaId === cat)
      .filter(({ ic }) => !soFaltam || (ic.contado == null && rasc[ic.insumoId] == null))
      .sort((a, b) => (a.it?.categoria ?? '').localeCompare(b.it?.categoria ?? '') || (a.it?.nome ?? '').localeCompare(b.it?.nome ?? ''))
  }, [st.data, itens, busca, cat, soFaltam, rasc])

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  const todos = st.data ?? []
  const contados = todos.filter((i) => i.contado != null).length
  const invalidos = Object.entries(rasc).filter(([, v]) => { const n = lerNumero(v); return n != null && (Number.isNaN(n) || n < 0) })

  const salvar = async () => {
    if (!quem.trim()) { setErro('Escreva seu nome em “Quem está contando”.'); return false }
    if (invalidos.length) { setErro('Há quantidades inválidas (use só números, ex.: 2,5).'); return false }
    setErro(undefined); setOk(undefined); setOcupado(true)
    try {
      gravarResponsavel(quem)
      const m = await registrarContagem(sessao.id, Object.entries(rasc).map(([insumoId, v]) => ({ insumoId, quantidade: lerNumero(v) })), quem)
      setModo(m); setRasc({}); st.reload()
      setOk(`${pendentes} item(ns) salvos.`)
      return true
    } catch (e) { setErro(erroTxt(e)); return false } finally { setOcupado(false) }
  }

  const finalizar = async () => {
    if (pendentes) { setErro('Salve as quantidades antes de finalizar.'); return }
    if (!quem.trim()) { setErro('Escreva seu nome em “Quem está contando”.'); return }
    if (!confirm('Finalizar a contagem? O saldo dos itens contados será acertado e não dá para desfazer.')) return
    setErro(undefined); setOcupado(true)
    try {
      const r = await finalizarContagem(sessao.id, quem, obs)
      alert(Number.isNaN(r.itensContados) ? 'Contagem finalizada.' : `Contagem finalizada: ${r.itensContados} itens contados, ${r.itensDivergentes} com diferença.`)
      onFim()
    } catch (e) { setErro(erroTxt(e)) } finally { setOcupado(false) }
  }

  const cancelar = async () => {
    if (!confirm('Cancelar esta contagem? O que foi contado é descartado e o saldo não muda.')) return
    setOcupado(true)
    try { await cancelarContagem(sessao.id); onFim() } catch (e) { setErro(erroTxt(e)) } finally { setOcupado(false) }
  }

  // Leitor de código de barras: acha o item, mostra mesmo se um filtro escondia e põe o cursor na quantidade.
  const aoBipar = ({ insumoId, fator, nome }: Achado) => {
    const ic = todos.find((x) => x.insumoId === insumoId)
    if (!ic) return `${nome} não está nesta contagem.`
    if (!lista.some((x) => x.ic.insumoId === insumoId)) { setBusca(''); setCat(''); setSoFaltam(false) }
    focarCampo(`c-${insumoId}`)
    if (!somar) return
    // Atualização em função do valor mais novo (a bipada pode chegar no meio de uma digitação).
    setRasc((r) => {
      const n = lerNumero(r[insumoId] ?? (ic.contado == null ? '' : String(ic.contado)))
      const total = Math.round(((n == null || Number.isNaN(n) ? 0 : n) + fator) * 1000) / 1000
      return { ...r, [insumoId]: String(total).replace('.', ',') }
    })
    return { ok: `${nome}: +${number(fator)} ${itens.get(insumoId)?.unidadeCompra ?? ''}` }
  }
  const trocarSomar = (v: boolean) => { setSomar(v); try { localStorage.setItem('gos-contagem-somar', v ? '1' : '0') } catch { /* sem armazenamento */ } }

  const avisoAntigo = modo === 'antigo' && (
    <Notice>O banco ainda não tem a atualização do estoque. A contagem funciona, mas ao finalizar o saldo passa a ser exatamente o contado (vendas feitas entre a contagem e a finalização somem do saldo). Finalize logo depois de contar.</Notice>
  )

  if (etapa === 'conferir') {
    const r = resumoContagem(todos)
    const difs = todos.map((ic) => ({ ic, it: itens.get(ic.insumoId), d: divergencia(ic) }))
      .filter((x) => x.d && x.d.diferenca !== 0)
      .sort((a, b) => Math.abs(b.d!.valor ?? 0) - Math.abs(a.d!.valor ?? 0))
    return (
      <Card title="Conferir antes de finalizar" sub={`${sessao.descricao ?? 'Contagem'} · aberta em ${dataHora(sessao.abertaEm)}`}>
        <div className="grid g4">
          <Stat label="Itens contados" value={`${r.contados} de ${r.total}`} hint={r.contados < r.total ? 'os não contados ficam como estão' : 'todos contados'} />
          <Stat label="Sumiu (falta)" value={money(r.falta)} tone={r.falta ? 'bad' : undefined} hint="contado menor que o sistema" />
          <Stat label="Apareceu (sobra)" value={money(r.sobra)} hint="contado maior que o sistema" />
          <Stat label="Diferença líquida" value={money(r.liquido)} tone={r.liquido < 0 ? 'bad' : 'good'} hint={r.divergentesSemCusto ? `+ ${r.divergentesSemCusto} item(ns) com diferença sem custo` : `${r.divergentes} item(ns) com diferença`} />
        </div>
        {avisoAntigo}
        {!difs.length ? <Empty>Nenhuma diferença entre o contado e o sistema.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead><tr><th>Insumo</th><th className="r">Sistema</th><th className="r">Contado</th><th className="r">Diferença</th><th className="r">Em R$</th></tr></thead>
              <tbody>
                {difs.map(({ ic, it, d }) => (
                  <tr key={ic.insumoId}>
                    <td data-r="Insumo"><b>{it?.nome ?? 'Insumo removido'}</b></td>
                    <td className="r" data-r="Sistema">{it ? qtdCompra(ic.teorico, it) : number(ic.teorico)}</td>
                    <td className="r" data-r="Contado">{it ? qtdCompra(ic.contado, it) : number(ic.contado)}</td>
                    <td className={`r ${d!.diferenca < 0 ? 'est-neg' : ''}`} data-r="Diferença">{d!.diferenca > 0 ? '+' : ''}{number(d!.diferenca)}</td>
                    <td className={`r ${(d!.valor ?? 0) < 0 ? 'est-neg' : ''}`} data-r="Em R$">{d!.valor == null ? 'sem custo' : money(d!.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <label className="field"><span>Observação (opcional)</span><input value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: contagem do fechamento de sábado" /></label>
        {erro && <Notice tone="red">{erro}</Notice>}
        <div className="est-botoes">
          <button className="btn ghost" onClick={() => setEtapa('contar')} disabled={ocupado}>Voltar a contar</button>
          <button className="btn danger" onClick={finalizar} disabled={ocupado || !r.contados}>{ocupado ? 'Finalizando…' : 'Finalizar contagem'}</button>
        </div>
        <p className="est-legenda">Ao finalizar, cada diferença vira um ajuste de estoque com motivo “contagem”, com o nome de quem finalizou e a hora.</p>
      </Card>
    )
  }

  return (
    <Card title={sessao.descricao ?? 'Contagem aberta'} sub={`Aberta em ${dataHora(sessao.abertaEm)}${sessao.abertaPor ? ` por ${sessao.abertaPor}` : ''} · ${contados} de ${todos.length} contados`}>
      <div className="est-progresso" role="progressbar" aria-valuemin={0} aria-valuemax={todos.length} aria-valuenow={contados} aria-label="Itens contados">
        <span style={{ width: `${todos.length ? (100 * contados) / todos.length : 0}%` }} />
      </div>
      <LeitorCodigo itens={itensLeitor} aoAchar={aoBipar} dica={somar ? 'Somando: cada bipe soma 1 embalagem na quantidade.' : 'Bipe o produto para achar o item; digite a quantidade.'} />
      <label className="est-check"><input type="checkbox" checked={somar} onChange={(e) => trocarSomar(e.target.checked)} /> Somar a cada bipe (bipe cada embalagem em vez de digitar)</label>
      <div className="est-filtros">
        <label className="field"><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do insumo" /></label>
        <label className="field"><span>Categoria</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="est-check"><input type="checkbox" checked={soFaltam} onChange={(e) => setSoFaltam(e.target.checked)} /> Só os que faltam contar</label>
      </div>
      {avisoAntigo}
      <p className="est-legenda">Digite quanto tem, na unidade mostrada (ex.: 2,5 kg). Deixe em branco o que não contou. O saldo do sistema só aparece na conferência, para não influenciar a contagem.</p>
      {!lista.length ? <Empty>{soFaltam ? 'Tudo contado!' : 'Nenhum item com esse filtro.'}</Empty> : (
        <ul className="est-contar">
          {lista.map(({ ic, it }) => {
            const v = rasc[ic.insumoId] ?? (ic.contado == null ? '' : String(ic.contado).replace('.', ','))
            const n = lerNumero(v)
            const ruim = n != null && (Number.isNaN(n) || n < 0)
            return (
              <li key={ic.insumoId} className={ic.contado != null && rasc[ic.insumoId] == null ? 'feito' : ''}>
                <label htmlFor={`c-${ic.insumoId}`}>
                  <b>{it?.nome ?? 'Insumo'}</b>
                  <span className="est-sub">
                    {it?.categoria ?? 'Sem categoria'}
                    {ic.contado != null && rasc[ic.insumoId] == null && ` · contado${ic.contadoPor ? ` por ${ic.contadoPor}` : ''} ${dataHora(ic.contadoEm)}`}
                    {rasc[ic.insumoId] != null && ' · não salvo'}
                  </span>
                </label>
                <div className="est-num">
                  <input id={`c-${ic.insumoId}`} inputMode="decimal" autoComplete="off" value={v} aria-invalid={ruim}
                    onChange={(e) => setRasc((r) => ({ ...r, [ic.insumoId]: e.target.value }))} placeholder="—" />
                  <span>{it?.unidadeCompra ?? ''}</span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {erro && <Notice tone="red">{erro}</Notice>}
      {ok && !pendentes && <Notice tone="ok">{ok}</Notice>}
      <div className="est-rodape">
        <button className="btn" onClick={salvar} disabled={ocupado || !pendentes}>{ocupado ? 'Salvando…' : `Salvar${pendentes ? ` (${pendentes})` : ''}`}</button>
        <button className="btn ghost" disabled={ocupado} onClick={async () => { if (!pendentes || (await salvar())) setEtapa('conferir') }}>Conferir e finalizar</button>
        <button className="btn ghost est-cancelar" onClick={cancelar} disabled={ocupado}>Cancelar contagem</button>
      </div>
    </Card>
  )
}

// ───────────── Histórico ─────────────

function Historico({ contagens, itens }: { contagens: TContagem[]; itens: Map<string, ItemEstoque> }) {
  const [aberta, setAberta] = useState<string | null>(null)
  return (
    <div className="section">
      <h2>Contagens anteriores</h2>
      <Card>
        {!contagens.length ? <Empty>Nenhuma contagem registrada ainda. Sem contagem não dá para calcular o CMV real nem saber quanto some do estoque.</Empty> : (
          <ul className="est-hist">
            {contagens.map((c) => (
              <li key={c.id}>
                <button className="est-hist-linha" onClick={() => setAberta(aberta === c.id ? null : c.id)} aria-expanded={aberta === c.id}>
                  <span>
                    <b>{c.descricao?.split(' · ')[0] ?? (c.tipo === 'GERAL' ? 'Contagem geral' : c.tipo)}</b>
                    <span className="est-sub">
                      {c.status === 'confirmada'
                        ? `Finalizada ${dataHora(c.finalizadaEm)}${c.finalizadaPor ? ` por ${c.finalizadaPor}` : ''}`
                        : `Aberta ${dataHora(c.abertaEm)}${c.abertaPor ? ` por ${c.abertaPor}` : ''}`}
                    </span>
                  </span>
                  <span className="est-hist-dir">
                    {c.status === 'cancelada' ? <Badge tone="mute">Cancelada</Badge> : <Badge tone="ok">Finalizada</Badge>}
                    {c.status === 'confirmada' && <span className="est-sub">{c.itensContados} contados · {c.itensDivergentes ?? '—'} com diferença · {money(c.valorDivergencia)} em diferenças</span>}
                  </span>
                </button>
                {aberta === c.id && <DetalheContagem id={c.id} itens={itens} />}
              </li>
            ))}
          </ul>
        )}
        <Source>inventario_sessoes, inventario_itens</Source>
      </Card>
    </div>
  )
}

function DetalheContagem({ id, itens }: { id: string; itens: Map<string, ItemEstoque> }) {
  const st = useAsync(() => itensDaContagem(id), [id])
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  const lista: ItemContagem[] = st.data ?? []
  const r = resumoContagem(lista)
  const difs = lista.map((ic) => ({ ic, d: divergencia(ic), it: itens.get(ic.insumoId) })).filter((x) => x.d && x.d.diferenca !== 0)
    .sort((a, b) => Math.abs(b.d!.valor ?? 0) - Math.abs(a.d!.valor ?? 0))
  return (
    <div className="est-detalhe">
      <p className="est-legenda">Sumiu {money(r.falta)} · apareceu {money(r.sobra)} · líquido {money(r.liquido)}{r.divergentesSemCusto ? ` · ${r.divergentesSemCusto} diferença(s) sem custo` : ''}</p>
      {!difs.length ? <Empty>Sem diferenças.</Empty> : (
        <div className="scroll">
          <table className="est-tabela">
            <thead><tr><th>Insumo</th><th className="r">Sistema</th><th className="r">Contado</th><th className="r">Em R$</th><th>Quem</th></tr></thead>
            <tbody>
              {difs.map(({ ic, d, it }) => (
                <tr key={ic.insumoId}>
                  <td data-r="Insumo">{it?.nome ?? 'Insumo inativo'}</td>
                  <td className="r" data-r="Sistema">{it ? qtdCompra(ic.teorico, it) : number(ic.teorico)}</td>
                  <td className="r" data-r="Contado">{it ? qtdCompra(ic.contado, it) : number(ic.contado)}</td>
                  <td className={`r ${(d!.valor ?? 0) < 0 ? 'est-neg' : ''}`} data-r="Em R$">{d!.valor == null ? 'sem custo' : money(d!.valor)}</td>
                  <td data-r="Quem">{ic.contadoPor ?? '—'} <span className="est-sub">{dataHora(ic.contadoEm)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
