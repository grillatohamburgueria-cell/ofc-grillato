import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { money, number, today } from '../../lib/format'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { criarPedido, MigracaoPendente } from './api'
import { fornecedorUsual, linkWhatsApp, sugerirCompra, textoPedido, type LinhaLista, type Sugestao } from './regras'
import type { InsumoC } from './tipos'
import { erroTexto, MigracaoAviso, nomeForn, SoGestor, useBase, type Indice } from './ui'

export default function ListaCompras() {
  return <SoGestor><Tela /></SoGestor>
}

type Linha = { insumo: InsumoC; sug: Sugestao | null; fornecedorId: string | null; origemForn: 'cadastro' | 'historico' | null }

function Tela() {
  const { idx, error, loading } = useBase()
  const [dias, setDias] = useState(7)
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  return (
    <div className="cp">
      <PageHead title="Lista de compras" sub="Sugestão do que comprar: repõe até o estoque mínimo e mais alguns dias de consumo. Ajuste as quantidades, mande para o fornecedor e salve como pedido." />
      <Card>
        <div className="cp-filtros">
          <label className="field"><span>Comprar para quantos dias de consumo?</span>
            <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
              {[2, 3, 5, 7, 10, 14, 21, 30].map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>
        </div>
        <p className="cp-legenda">Consumo médio por dia de venda nos últimos 30 dias, calculado pelas fichas técnicas dos itens vendidos. A produção planejada ainda não entra na conta.</p>
      </Card>
      <Lista idx={idx} dias={dias} key={dias} />
    </div>
  )
}

function Lista({ idx, dias }: { idx: Indice; dias: number }) {
  const ativos = idx.insumos.filter((i) => i.ativo)
  const inicial = useMemo(() => {
    const out: Linha[] = []
    for (const i of ativos) {
      const sug = sugerirCompra(i, dias)
      if (!sug) continue
      const u = fornecedorUsual(i, idx.compras)
      out.push({ insumo: i, sug, fornecedorId: u.id, origemForn: u.origem })
    }
    return out
  }, [idx, dias]) // eslint-disable-line react-hooks/exhaustive-deps
  const [linhas, setLinhas] = useState<Linha[]>(inicial)
  const [qtd, setQtd] = useState<Record<string, string>>(() => Object.fromEntries(inicial.map((l) => [l.insumo.id, String(l.sug?.quantidadeCompra ?? Math.ceil(l.sug?.faltaUso ?? 0))])))
  const semCriterio = ativos.filter((i) => !(i.estoqueMinimo && i.estoqueMinimo > 0) && !(i.consumoDiario && i.consumoDiario > 0))
  const negativos = ativos.filter((i) => (i.estoqueAtual ?? 0) < 0).length
  const semConsumo = !ativos.some((i) => i.consumoDiario != null)

  const grupos = new Map<string, Linha[]>()
  for (const l of linhas) grupos.set(l.fornecedorId ?? '', [...(grupos.get(l.fornecedorId ?? '') ?? []), l])
  const ordem = [...grupos.keys()].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || nomeForn(idx, a).localeCompare(nomeForn(idx, b)))

  const adicionar = (insumoId: string, fornecedorId: string | null) => {
    const i = idx.ins.get(insumoId)
    if (!i || linhas.some((l) => l.insumo.id === insumoId)) return
    setLinhas([...linhas, { insumo: i, sug: null, fornecedorId, origemForn: null }])
    setQtd({ ...qtd, [insumoId]: '1' })
  }

  return (
    <>
      {(negativos > 0 || semConsumo) && (
        <Card>
          {negativos > 0 && <Notice>{negativos} insumo(s) estão com saldo negativo no sistema (a contagem está desatualizada). Nesses, o saldo foi considerado zero: confira o que tem na prateleira antes de pedir.</Notice>}
          {semConsumo && <Notice tone="info">Sem dado de consumo médio: a sugestão usa só o estoque mínimo.</Notice>}
        </Card>
      )}

      {!linhas.length ? <Empty>Nada para comprar agora: nenhum insumo abaixo do mínimo nem acabando em {dias} dias.</Empty> : ordem.map((fid) => (
        <Grupo key={fid || 'sem'} idx={idx} fornecedorId={fid || null} linhas={grupos.get(fid)!} qtd={qtd} setQtd={setQtd}
          remover={(id) => setLinhas(linhas.filter((l) => l.insumo.id !== id))} adicionar={(id) => adicionar(id, fid || null)} />
      ))}

      {semCriterio.length > 0 && (
        <Card title="Sem critério para sugerir" sub="Estes insumos não têm estoque mínimo cadastrado nem consumo conhecido, então não aparecem na lista.">
          <p className="cp-legenda">{semCriterio.slice(0, 40).map((i) => i.nome).join(' · ')}{semCriterio.length > 40 ? ` e mais ${semCriterio.length - 40}` : ''}</p>
          <p className="cp-legenda">Cadastre o estoque mínimo em <Link to="/cmv/insumos">Insumos</Link> (ou na tela de estoque) para eles entrarem.</p>
        </Card>
      )}
      <Source>insumos (estoque_atual, estoque_minimo, fator_conversao), v_estoque_alerta (consumo), nf_entrada (fornecedor da última compra)</Source>
    </>
  )
}

function Grupo({ idx, fornecedorId, linhas, qtd, setQtd, remover, adicionar }: {
  idx: Indice; fornecedorId: string | null; linhas: Linha[]; qtd: Record<string, string>; setQtd: (q: Record<string, string>) => void
  remover: (id: string) => void; adicionar: (id: string) => void
}) {
  const nav = useNavigate()
  const f = fornecedorId ? idx.forn.get(fornecedorId) ?? null : null
  const [obs, setObs] = useState('')
  const [msg, setMsg] = useState<{ tone: 'ok' | 'red' | 'info'; texto: string }>()
  const [migracao, setMigracao] = useState(false)
  const [novo, setNovo] = useState('')
  const lista: LinhaLista[] = linhas.map(({ insumo: i }) => {
    const q = Number((qtd[i.id] ?? '').replace(',', '.')) || 0
    const emCompra = !!(i.unidadeCompra && i.fator && i.fator > 0)
    const ultimo = [...idx.compras].reverse().find((c) => c.insumoId === i.id && (!fornecedorId || c.fornecedorId === fornecedorId))
    const precoUso = ultimo?.precoUso ?? null
    return { insumoId: i.id, nome: i.nome, quantidade: q, unidade: emCompra ? i.unidadeCompra! : i.unidadeUso, preco: precoUso != null ? precoUso * (emCompra ? i.fator! : 1) : null }
  })
  const texto = textoPedido(lista, today(), f?.nome ?? null, obs)
  const estimado = lista.every((l) => l.quantidade === 0 || l.preco != null) ? lista.reduce((s, l) => s + l.quantidade * (l.preco ?? 0), 0) : null

  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setMsg({ tone: 'ok', texto: 'Texto copiado. Cole na conversa com o fornecedor.' }) } catch { setMsg({ tone: 'red', texto: 'Não foi possível copiar. Use o botão do WhatsApp.' }) }
  }
  const salvar = async () => {
    setMsg(undefined)
    try {
      const id = await criarPedido({
        fornecedorId, observacoes: obs || null, previsaoEntrega: null,
        itens: lista.map((l) => {
          const i = idx.ins.get(l.insumoId)!
          const emCompra = l.unidade === i.unidadeCompra && i.fator
          return { insumoId: l.insumoId, descricao: l.nome, quantidade: l.quantidade, unidade: l.unidade, quantidadeUso: emCompra ? l.quantidade * i.fator! : l.quantidade, precoEstimado: l.preco }
        }),
      })
      nav(`/compras/pedidos/${id}`)
    } catch (e) {
      if (e instanceof MigracaoPendente) setMigracao(true)
      else setMsg({ tone: 'red', texto: erroTexto(e) })
    }
  }

  return (
    <Card title={f?.nome ?? 'Sem fornecedor definido'} sub={f ? undefined : 'Insumos sem compra registrada nas notas. Escolha onde comprar.'}
      right={f && <Link to={`/compras/fornecedores/${f.id}`} className="cp-sub">ver fornecedor</Link>}>
      <ul className="cp-itens">
        {linhas.map(({ insumo: i, sug, origemForn }, k) => (
          <li key={i.id}>
            <div className="cp-item-topo">
              <span><b>{i.nome}</b>{sug && <small className="cp-sub">{sug.motivo}</small>}</span>
              <span className="cp-qtd">
                <input aria-label={`Quantidade de ${i.nome}`} inputMode="decimal" value={qtd[i.id] ?? ''} onChange={(e) => setQtd({ ...qtd, [i.id]: e.target.value })} />
                <span>{lista[k].unidade}</span>
                <button className="btn ghost cp-mini" onClick={() => remover(i.id)} aria-label={`Tirar ${i.nome}`}>×</button>
              </span>
            </div>
            <small className="cp-sub">
              {sug?.saldoDuvidoso && <><Badge tone="warn">conferir saldo</Badge> </>}
              {lista[k].preco != null ? `último preço ${money(lista[k].preco)}/${lista[k].unidade}` : 'sem preço de compra registrado'}
              {origemForn === 'historico' && ' · fornecedor da última compra'}
              {sug && sug.quantidadeCompra == null && ` · sem fator de compra no cadastro: quantidade em ${i.unidadeUso}`}
              {sug && sug.quantidadeCompra != null && ` · faltam ${number(sug.faltaUso)} ${i.unidadeUso}`}
            </small>
          </li>
        ))}
      </ul>
      <div className="cp-add">
        <label className="field"><span>Acrescentar insumo</span>
          <select value={novo} onChange={(e) => { adicionar(e.target.value); setNovo('') }}>
            <option value="">— escolha —</option>
            {idx.insumos.filter((i) => i.ativo && !linhas.some((l) => l.insumo.id === i.id)).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
          </select>
        </label>
        <label className="field"><span>Observação para o fornecedor</span><input value={obs} maxLength={300} onChange={(e) => setObs(e.target.value)} placeholder="ex.: entregar até 10h" /></label>
      </div>
      <p className="cp-legenda">Estimativa pelo último preço pago: <b>{estimado == null ? '— (falta preço de algum item)' : money(estimado)}</b>. O valor de verdade vem na nota.</p>
      <details className="cp-previa"><summary>Ver o texto do pedido</summary><pre>{texto}</pre></details>
      <div className="cp-botoes">
        <button className="btn ghost" onClick={copiar}>Copiar texto</button>
        <a className="btn ghost" href={linkWhatsApp(texto, f?.telefone)} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>
        <button className="btn" onClick={salvar} disabled={!lista.some((l) => l.quantidade > 0)}>Salvar como pedido</button>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.texto}</Notice>}
      {migracao && <MigracaoAviso o_que="Os pedidos de compra" />}
    </Card>
  )
}
