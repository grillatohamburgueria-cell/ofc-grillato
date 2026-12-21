import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { addDays, dateBR, number, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { focarCampo, LeitorCodigo, type Achado } from '../../lib/codigo/LeitorCodigo'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { gravarRecebedor, lerRecebedor, listarPedidos, listarRecebimentos, MigracaoPendente, registrarRecebimento } from './api'
import { conservacaoPorCategoria, LIMITE_PADRAO, problemasDoItem, temperaturaOk, type ProblemaItem } from './regras'
import type { Conservacao, ItemRecebido, Pedido, Recebimento as Rec } from './tipos'
import { erroTexto, MigracaoAviso, nomeForn, useBase, useGestor, type Indice } from './ui'

type Alvo = { tipo: 'pedido'; pedido: Pedido } | { tipo: 'nota'; nfId: string }

const PROBLEMA: Record<ProblemaItem, string> = { quantidade: 'quantidade diferente', temperatura: 'temperatura fora', validade: 'vencido', embalagem: 'embalagem ruim' }

export default function Recebimento() {
  const base = useBase()
  const dados = useAsync(async () => {
    try { return { pedidos: await listarPedidos(), recebimentos: await listarRecebimentos(), falta: false } } catch (e) {
      if (e instanceof MigracaoPendente) return { pedidos: [] as Pedido[], recebimentos: [] as Rec[], falta: true }
      throw e
    }
  }, [])
  const [params, setParams] = useSearchParams()
  const [msg, setMsg] = useState<string>()
  if ((base.loading && !base.idx) || (dados.loading && !dados.data)) return <Loading />
  if (base.error || dados.error) return <ErrorBox error={(base.error ?? dados.error)!} />
  if (!base.idx || !dados.data) return null
  const idx = base.idx
  const { pedidos, recebimentos, falta } = dados.data

  const pedidoId = params.get('pedido')
  const nfId = params.get('nota')
  const pedido = pedidoId ? pedidos.find((p) => p.id === pedidoId) : null
  const alvo: Alvo | null = pedido ? { tipo: 'pedido', pedido } : nfId && idx.nf.get(nfId) ? { tipo: 'nota', nfId } : null
  const escolher = (k: 'pedido' | 'nota', id: string) => { setMsg(undefined); setParams({ [k]: id }) }

  return (
    <div className="cp">
      <PageHead title="Recebimento" sub="Chegou mercadoria? Confira item por item antes de guardar: quantidade, temperatura, validade e embalagem." />
      {falta && <MigracaoAviso o_que="O registro de recebimento e os pedidos" />}
      {msg && <Notice tone="ok">{msg}</Notice>}
      {!falta && (alvo
        ? <Conferir key={pedidoId ?? nfId} idx={idx} alvo={alvo} voltar={() => setParams({})} aoSalvar={(t) => { setMsg(t); setParams({}); dados.reload() }} />
        : <Escolher idx={idx} pedidos={pedidos} escolher={escolher} />)}
      {!falta && !alvo && <Historico idx={idx} recebimentos={recebimentos} pedidos={pedidos} />}
    </div>
  )
}

function Escolher({ idx, pedidos, escolher }: { idx: Indice; pedidos: Pedido[]; escolher: (k: 'pedido' | 'nota', id: string) => void }) {
  const abertos = pedidos.filter((p) => p.status === 'enviado' || p.status === 'recebido_parcial')
  const notas = idx.notas.filter((n) => n.status !== 'descartada' && (n.dataEmissao ?? n.criadaEm ?? '') >= addDays(today(), -7))
  return (
    <>
      <Card title="Qual entrega chegou?" sub="Escolha o pedido. Se não houver pedido, escolha a nota que veio com a mercadoria.">
        {!abertos.length ? <Empty>Nenhum pedido esperando entrega.</Empty> : (
          <ul className="cp-escolha">
            {abertos.map((p) => (
              <li key={p.id}><button className="cp-opcao" onClick={() => escolher('pedido', p.id)}>
                <b>{nomeForn(idx, p.fornecedorId)}</b>
                <small>Pedido de {dateBR(p.dataPedido)} · {p.itens.length} {p.itens.length === 1 ? 'item' : 'itens'}{p.status === 'recebido_parcial' ? ' · já chegou uma parte' : ''}</small>
              </button></li>
            ))}
          </ul>
        )}
        {notas.length > 0 && (
          <>
            <h4 className="cp-h4">Notas dos últimos 7 dias</h4>
            <ul className="cp-escolha">
              {notas.map((n) => (
                <li key={n.id}><button className="cp-opcao" onClick={() => escolher('nota', n.id)}>
                  <b>{nomeForn(idx, n.fornecedorId)}</b>
                  <small>{n.numero ? `NF ${n.numero}` : 'Nota'} · {dateBR(n.dataEmissao)} · {(idx.itensPorNota.get(n.id) ?? []).length} itens</small>
                </button></li>
              ))}
            </ul>
          </>
        )}
        <p className="cp-legenda">A nota ainda não importada? Peça ao gestor para importar (foto ou XML) e depois confira aqui.</p>
      </Card>
    </>
  )
}

type Linha = ItemRecebido & { qtdTxt: string; tempTxt: string }

function linhasIniciais(idx: Indice, alvo: Alvo): Linha[] {
  const base = (p: Partial<ItemRecebido> & { descricao: string; insumoId: string | null }): Linha => {
    const ins = p.insumoId ? idx.ins.get(p.insumoId) : null
    const conservacao = conservacaoPorCategoria(ins?.categoria ?? null, `${ins?.nome ?? ''} ${p.descricao}`)
    const esperada = p.quantidadeEsperada ?? null
    return {
      itemPedidoId: null, nfItemId: null, conservacao, quantidadeEsperada: esperada, quantidadeRecebida: esperada, unidade: null,
      temperatura: null, validade: null, embalagemOk: true, divergencia: null, ...p, qtdTxt: esperada != null ? String(esperada) : '', tempTxt: '',
    }
  }
  if (alvo.tipo === 'pedido') {
    return alvo.pedido.itens.map((i) => base({
      itemPedidoId: i.id, insumoId: i.insumoId, descricao: i.descricao, unidade: i.unidade,
      quantidadeEsperada: Math.max(0, i.quantidade - (i.quantidadeRecebida ?? 0)),
    }))
  }
  return (idx.itensPorNota.get(alvo.nfId) ?? []).filter((i) => i.statusMatch !== 'ignorado').map((i) => base({
    nfItemId: i.id, insumoId: i.insumoId, descricao: i.insumoId ? idx.ins.get(i.insumoId)?.nome ?? i.descricao : i.descricao, unidade: i.unidade, quantidadeEsperada: i.quantidade,
  }))
}

const numOuNull = (s: string) => { const v = Number(s.replace(',', '.')); return s.trim() === '' || Number.isNaN(v) ? null : v }

function Conferir({ idx, alvo, voltar, aoSalvar }: { idx: Indice; alvo: Alvo; voltar: () => void; aoSalvar: (t: string) => void }) {
  const hoje = today()
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasIniciais(idx, alvo))
  const [quem, setQuem] = useState(lerRecebedor)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string>()
  const [salvando, setSalvando] = useState(false)
  const fornecedorId = alvo.tipo === 'pedido' ? alvo.pedido.fornecedorId : idx.nf.get(alvo.nfId)?.fornecedorId ?? null
  const mudar = (k: number, p: Partial<Linha>) => setLinhas(linhas.map((l, j) => {
    if (j !== k) return l
    const n = { ...l, ...p }
    return { ...n, quantidadeRecebida: numOuNull(n.qtdTxt), temperatura: numOuNull(n.tempTxt) }
  }))
  const problemas = linhas.map((l) => problemasDoItem(l, hoje))
  const faltaTemp = linhas.filter((l) => l.conservacao !== 'ambiente' && l.temperatura == null).length
  const comProblema = problemas.filter((p) => p.length).length
  const itensLeitor = useMemo(() => idx.insumos.filter((i) => i.ativo).map((i) => ({ id: i.id, nome: i.nome, sub: i.categoria, unidade: i.unidadeCompra })), [idx])
  // Bipou um produto da entrega: vai até a linha dele e põe o cursor em "Chegou".
  const aoBipar = ({ insumoId, nome }: Achado) => {
    const k = linhas.findIndex((l) => l.insumoId === insumoId)
    if (k < 0) return `${nome} não está nesta entrega. Confira se veio a mais ou se é de outro pedido.`
    focarCampo(`rq-${k}`)
  }

  const salvar = async (recusar: boolean) => {
    setErro(undefined)
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem recebeu”.')
    if (!recusar && faltaTemp) return setErro(`Meça a temperatura de ${faltaTemp} item(ns) refrigerado(s)/congelado(s), ou troque para “ambiente” se não precisa.`)
    if (!recusar && linhas.some((l) => l.quantidadeRecebida == null)) return setErro('Preencha a quantidade recebida de todos os itens (0 se não veio).')
    if (recusar && !obs.trim()) return setErro('Escreva o motivo da recusa em “Observações”.')
    setSalvando(true)
    try {
      gravarRecebedor(quem.trim())
      await registrarRecebimento({
        pedidoId: alvo.tipo === 'pedido' ? alvo.pedido.id : null,
        nfEntradaId: alvo.tipo === 'nota' ? alvo.nfId : null,
        recebidoPor: quem.trim(),
        status: recusar ? 'recusado' : comProblema ? 'com_divergencia' : 'ok',
        observacoes: obs.trim() || null,
        itens: linhas.map(({ qtdTxt: _q, tempTxt: _t, ...l }, k) => ({
          ...l, divergencia: l.divergencia?.trim() || (problemas[k].length ? problemas[k].map((p) => PROBLEMA[p]).join(', ') : null),
        })),
      })
      aoSalvar(recusar ? 'Recusa registrada. Avise o gestor.' : comProblema ? `Recebimento salvo com ${comProblema} divergência(s). O gestor vai ver no pedido.` : 'Recebimento salvo. Tudo certo!')
    } catch (e) { setErro(erroTexto(e)) } finally { setSalvando(false) }
  }

  return (
    <Card title={`Conferindo: ${nomeForn(idx, fornecedorId)}`} right={<button className="btn ghost cp-mini" onClick={voltar}>Trocar</button>}>
      <label className="field cp-quem"><span>Quem recebeu</span><input value={quem} maxLength={60} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" /></label>
      <LeitorCodigo itens={itensLeitor} aoAchar={aoBipar} dica="Bipe cada produto que chegou para achar a linha dele." />
      <p className="cp-legenda">Temperatura de referência na chegada: refrigerado até {LIMITE_PADRAO.refrigerado} °C, congelado {LIMITE_PADRAO.congelado} °C ou menos. Se o rótulo pedir outra, vale o rótulo.</p>
      <ul className="cp-receb">
        {linhas.map((l, k) => {
          const tOk = temperaturaOk(l.conservacao, l.temperatura)
          return (
            <li key={k} className={problemas[k].length ? 'problema' : ''}>
              <div className="cp-item-topo">
                <b>{l.descricao}</b>
                {problemas[k].length ? <Badge tone="red">{problemas[k].map((p) => PROBLEMA[p]).join(', ')}</Badge> : <Badge tone="ok">ok</Badge>}
              </div>
              <div className="cp-receb-grade">
                <label className="field"><span>Chegou{l.quantidadeEsperada != null ? ` (esperado ${number(l.quantidadeEsperada)} ${l.unidade ?? ''})` : ''}</span>
                  <input id={`rq-${k}`} inputMode="decimal" value={l.qtdTxt} onChange={(e) => mudar(k, { qtdTxt: e.target.value })} />
                </label>
                <label className="field"><span>Conservação</span>
                  <select value={l.conservacao} onChange={(e) => mudar(k, { conservacao: e.target.value as Conservacao })}>
                    <option value="ambiente">Seco / ambiente</option><option value="refrigerado">Refrigerado</option><option value="congelado">Congelado</option>
                  </select>
                </label>
                {l.conservacao !== 'ambiente' && (
                  <label className="field"><span>Temperatura medida (°C)</span>
                    <input inputMode="decimal" value={l.tempTxt} onChange={(e) => mudar(k, { tempTxt: e.target.value })} aria-invalid={tOk === false} className={tOk === false ? 'cp-ruim' : ''} placeholder={l.conservacao === 'congelado' ? 'ex.: -18' : 'ex.: 4'} />
                  </label>
                )}
                <label className="field"><span>Validade</span><input type="date" value={l.validade ?? ''} onChange={(e) => mudar(k, { validade: e.target.value || null })} /></label>
              </div>
              <label className="cp-check-in"><input type="checkbox" checked={l.embalagemOk} onChange={(e) => mudar(k, { embalagemOk: e.target.checked })} /> Embalagem íntegra (sem furo, amassado ou vazamento)</label>
              {problemas[k].length > 0 && <label className="field"><span>O que aconteceu? (opcional)</span><input value={l.divergencia ?? ''} maxLength={300} onChange={(e) => mudar(k, { divergencia: e.target.value })} placeholder="ex.: veio 1 caixa a menos" /></label>}
            </li>
          )
        })}
      </ul>
      <label className="field"><span>Observações</span><textarea value={obs} maxLength={500} onChange={(e) => setObs(e.target.value)} placeholder="ex.: entregador chegou às 9h; motivo da recusa" /></label>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="cp-botoes">
        <button className="btn cp-grande" disabled={salvando} onClick={() => salvar(false)}>{comProblema ? `Salvar com ${comProblema} divergência(s)` : 'Salvar: tudo certo'}</button>
        <button className="btn danger" disabled={salvando} onClick={() => { if (confirm('Recusar esta entrega inteira?')) void salvar(true) }}>Recusar entrega</button>
      </div>
      <p className="cp-legenda">Conferir aqui não muda o estoque: a entrada no estoque é feita pela nota.</p>
    </Card>
  )
}

function Historico({ idx, recebimentos, pedidos }: { idx: Indice; recebimentos: Rec[]; pedidos: Pedido[] }) {
  const gestor = useGestor()
  const forn = (r: Rec) => r.pedidoId ? pedidos.find((p) => p.id === r.pedidoId)?.fornecedorId : r.nfEntradaId ? idx.nf.get(r.nfEntradaId)?.fornecedorId : null
  return (
    <Card title="Últimas entregas conferidas">
      {!recebimentos.length ? <Empty>Nenhuma entrega conferida ainda.</Empty> : (
        <ul className="cp-lista">
          {recebimentos.slice(0, 15).map((r) => (
            <li key={r.id}>
              <span>
                {nomeForn(idx, forn(r))} · {dateBR(r.recebidoEm)} por {r.recebidoPor}
                {r.itens.some((i) => i.divergencia) && <small className="cp-sub">{r.itens.filter((i) => i.divergencia).map((i) => `${i.descricao}: ${i.divergencia}`).join(' · ')}</small>}
              </span>
              <span className="cp-dir">
                <Badge tone={r.status === 'ok' ? 'ok' : r.status === 'recusado' ? 'red' : 'warn'}>{r.status === 'ok' ? 'Tudo certo' : r.status === 'recusado' ? 'Recusada' : 'Com divergência'}</Badge>
                {gestor && r.pedidoId && <Link to={`/compras/pedidos/${r.pedidoId}`} className="cp-sub">pedido</Link>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Source>recebimentos_compra, recebimentos_compra_itens</Source>
    </Card>
  )
}
