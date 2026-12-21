import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dateBR, money, number, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { alterarQuantidade, listarPedidos, listarRecebimentos, MigracaoPendente, mudarStatusPedido } from './api'
import { linkWhatsApp, textoPedido } from './regras'
import type { Pedido, StatusPedido } from './tipos'
import { erroTexto, MigracaoAviso, nomeForn, SoGestor, StatusPedidoBadge, useBase, type Indice } from './ui'

const ABERTOS: StatusPedido[] = ['rascunho', 'enviado', 'recebido_parcial']

function usePedidos() {
  return useAsync(async () => {
    try { return { pedidos: await listarPedidos(), falta: false } } catch (e) {
      if (e instanceof MigracaoPendente) return { pedidos: [] as Pedido[], falta: true }
      throw e
    }
  }, [])
}

export default function Pedidos() {
  return <SoGestor><Lista /></SoGestor>
}

function Lista() {
  const base = useBase()
  const st = usePedidos()
  const [aba, setAba] = useState<'abertos' | 'todos'>('abertos')
  if ((base.loading && !base.idx) || (st.loading && !st.data)) return <Loading />
  if (base.error || st.error) return <ErrorBox error={(base.error ?? st.error)!} />
  if (!base.idx || !st.data) return null
  const idx = base.idx
  const lista = st.data.pedidos.filter((p) => aba === 'todos' || ABERTOS.includes(p.status))
  return (
    <div className="cp">
      <PageHead title="Pedidos de compra" sub="O que foi pedido a cada fornecedor e em que pé está: rascunho, enviado, recebido em parte ou recebido."
        actions={<Link className="btn" to="/compras/lista">Nova lista de compras</Link>} />
      {st.data.falta ? <MigracaoAviso o_que="Os pedidos de compra" /> : (
        <Card>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={aba === 'abertos'} onClick={() => setAba('abertos')}>Em andamento</button>
            <button role="tab" aria-selected={aba === 'todos'} onClick={() => setAba('todos')}>Todos</button>
          </div>
          {!lista.length ? <Empty>Nenhum pedido {aba === 'abertos' ? 'em andamento' : 'registrado'}. Monte um na <Link to="/compras/lista">lista de compras</Link>.</Empty> : (
            <ul className="cp-cards">
              {lista.map((p) => (
                <li key={p.id}>
                  <Link to={`/compras/pedidos/${p.id}`} className="cp-card-link">
                    <b>{nomeForn(idx, p.fornecedorId)}</b>
                    <small>Pedido de {dateBR(p.dataPedido)} · {p.itens.length} {p.itens.length === 1 ? 'item' : 'itens'}{p.previsaoEntrega ? ` · entrega prevista ${dateBR(p.previsaoEntrega)}` : ''}</small>
                    <span className="cp-tags"><StatusPedidoBadge status={p.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Source>pedidos_compra, itens_pedido_compra</Source>
        </Card>
      )}
    </div>
  )
}

export function PedidoDetalhe() {
  return <SoGestor><Detalhe /></SoGestor>
}

function Detalhe() {
  const { id = '' } = useParams()
  const base = useBase()
  const st = usePedidos()
  const recs = useAsync(async () => { try { return await listarRecebimentos() } catch { return [] } }, [])
  if ((base.loading && !base.idx) || (st.loading && !st.data)) return <Loading />
  if (base.error || st.error) return <ErrorBox error={(base.error ?? st.error)!} />
  if (!base.idx || !st.data) return null
  if (st.data.falta) return <MigracaoAviso o_que="Os pedidos de compra" />
  const p = st.data.pedidos.find((x) => x.id === id)
  if (!p) return <Empty>Pedido não encontrado. <Link to="/compras/pedidos">Voltar aos pedidos</Link></Empty>
  return <Pagina idx={base.idx} p={p} recebimentos={(recs.data ?? []).filter((r) => r.pedidoId === p.id)} reload={st.reload} />
}

function Pagina({ idx, p, recebimentos, reload }: { idx: Indice; p: Pedido; recebimentos: Awaited<ReturnType<typeof listarRecebimentos>>; reload: () => void }) {
  const f = p.fornecedorId ? idx.forn.get(p.fornecedorId) ?? null : null
  const [msg, setMsg] = useState<{ tone: 'ok' | 'red'; texto: string }>()
  const texto = textoPedido(p.itens.map((i) => ({ insumoId: i.insumoId ?? i.id, nome: i.descricao, quantidade: i.quantidade, unidade: i.unidade ?? '', preco: i.precoEstimado })), today(), f?.nome ?? null, p.observacoes)
  const estimado = p.itens.every((i) => i.precoEstimado != null) ? p.itens.reduce((s, i) => s + i.quantidade * (i.precoEstimado ?? 0), 0) : null
  const rodar = async (fn: () => Promise<void>, ok: string) => {
    setMsg(undefined)
    try { await fn(); setMsg({ tone: 'ok', texto: ok }); reload() } catch (e) { setMsg({ tone: 'red', texto: erroTexto(e) }) }
  }
  const enviar = async () => {
    try { await navigator.clipboard.writeText(texto) } catch { /* segue mesmo sem copiar */ }
    await rodar(() => mudarStatusPedido(p.id, 'enviado', texto), 'Pedido marcado como enviado. O texto foi copiado (se o navegador permitiu).')
  }
  const editavel = p.status === 'rascunho'
  return (
    <div className="cp">
      <PageHead title={`Pedido — ${f?.nome ?? 'sem fornecedor'}`} sub={<>Criado em {dateBR(p.dataPedido)} · <Link to="/compras/pedidos">todos os pedidos</Link></>} />
      <div className="cp-resumo">
        <StatusPedidoBadge status={p.status} />
        {p.enviadoEm && <span>Enviado em <b>{dateBR(p.enviadoEm)}</b></span>}
        <span>Estimativa <b className="num">{money(estimado)}</b></span>
        {p.nfEntradaId && <Link to={`/compras/notas/${p.nfEntradaId}`}>ver a nota</Link>}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.texto}</Notice>}
      <Card title="Itens" sub={editavel ? 'Ainda é rascunho: dá para ajustar as quantidades.' : undefined}>
        <ul className="cp-itens">
          {p.itens.map((i) => (
            <li key={i.id}>
              <div className="cp-item-topo">
                <span><b>{i.descricao}</b>{i.precoEstimado != null && <small className="cp-sub">último preço {money(i.precoEstimado)}/{i.unidade}</small>}</span>
                {editavel ? (
                  <span className="cp-qtd">
                    <input aria-label={`Quantidade de ${i.descricao}`} inputMode="decimal" defaultValue={String(i.quantidade)} onBlur={(e) => {
                      const q = Number(e.target.value.replace(',', '.'))
                      if (q > 0 && q !== i.quantidade) void rodar(() => alterarQuantidade(i.id, q, i.quantidadeUso != null ? (i.quantidadeUso / i.quantidade) * q : null), 'Quantidade alterada.')
                    }} />
                    <span>{i.unidade}</span>
                  </span>
                ) : <b className="num">{number(i.quantidade)} {i.unidade}</b>}
              </div>
              {i.quantidadeRecebida != null && (
                <small className="cp-sub">Recebido: {number(i.quantidadeRecebida)} {i.unidade} {i.quantidadeRecebida < i.quantidade && <Badge tone="warn">faltou {number(i.quantidade - i.quantidadeRecebida)}</Badge>}</small>
              )}
            </li>
          ))}
        </ul>
        {p.observacoes && <p className="cp-legenda">Observação: {p.observacoes}</p>}
        <details className="cp-previa"><summary>Ver o texto do pedido</summary><pre>{texto}</pre></details>
        <div className="cp-botoes">
          {editavel && <a className="btn ghost" href={linkWhatsApp(texto, f?.telefone)} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>}
          {editavel && <button className="btn" onClick={enviar}>Marcar como enviado</button>}
          {(p.status === 'enviado' || p.status === 'recebido_parcial') && <Link className="btn" to={`/compras/recebimento?pedido=${p.id}`}>Conferir entrega</Link>}
          {p.status === 'recebido_parcial' && <button className="btn ghost" onClick={() => rodar(() => mudarStatusPedido(p.id, 'recebido'), 'Pedido encerrado como recebido.')}>Encerrar (não vem o resto)</button>}
          {ABERTOS.includes(p.status) && <button className="btn ghost" onClick={() => { if (confirm('Cancelar este pedido?')) void rodar(() => mudarStatusPedido(p.id, 'cancelado'), 'Pedido cancelado.') }}>Cancelar pedido</button>}
        </div>
      </Card>
      <Card title="Entregas conferidas">
        {!recebimentos.length ? <Empty>Nenhuma entrega conferida para este pedido.</Empty> : (
          <ul className="cp-lista">
            {recebimentos.map((r) => (
              <li key={r.id}>
                <span>{dateBR(r.recebidoEm)} por {r.recebidoPor}{r.observacoes && <small className="cp-sub">{r.observacoes}</small>}</span>
                <Badge tone={r.status === 'ok' ? 'ok' : r.status === 'recusado' ? 'red' : 'warn'}>{r.status === 'ok' ? 'Tudo certo' : r.status === 'recusado' ? 'Recusada' : 'Com divergência'}</Badge>
              </li>
            ))}
          </ul>
        )}
        <Source>recebimentos_compra</Source>
      </Card>
    </div>
  )
}
