import { useEffect, useMemo, useState } from 'react'
import { money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { assinarEntregas, carregarDia, desmarcarEntrega, marcarEntrega, marcarVarios, type PedidoEntrega } from './api'
import type { Entrega } from './regras'
import { curto, DiaNav, erroMsg, gravarQuem, hora, lerQuem, NOME_CANAL, OrigemAviso } from './ui'

const PLATAFORMA = '__plataforma'

/** Tela da cozinha/balcão: quem entregou cada pedido do dia. */
export default function EntregasDia() {
  const [data, setData] = useState(today())
  const [quem, setQuem] = useState(lerQuem)
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [lote, setLote] = useState('')
  const [avulsa, setAvulsa] = useState<{ aberta: boolean; colab: string; bairro: string; taxa: string }>({ aberta: false, colab: '', bairro: '', taxa: '' })
  const st = useAsync(() => carregarDia(data), [data])
  const { reload } = st
  useEffect(() => assinarEntregas(reload), [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const porPedido = useMemo(() => new Map((st.data?.entregas ?? []).filter((e) => e.numeroPedido).map((e) => [e.numeroPedido!, e])), [st.data])

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, entregadores, pedidos, entregas } = st.data
  const nome = (id: string | null) => entregadores.find((e) => e.id === id)?.nome ?? 'Entregador'
  const semMarca = pedidos.filter((p) => !porPedido.has(p.numeroPedido))
  const avulsas = entregas.filter((e) => !e.numeroPedido)

  const exigirNome = () => {
    if (!quem.trim()) { setErro('Escreva seu nome em “Quem está registrando” antes de marcar.'); return false }
    gravarQuem(quem.trim()); return true
  }

  const escolher = async (p: PedidoEntrega, valor: string) => {
    if (!exigirNome()) return
    setErro(undefined); setOcupado(p.numeroPedido)
    try {
      const atual = porPedido.get(p.numeroPedido) ?? null
      if (!valor) { if (atual) await desmarcarEntrega(atual) }
      else await marcarEntrega({ data, pedido: p, quemEntregou: valor === PLATAFORMA ? 'plataforma' : 'loja', colaboradorId: valor === PLATAFORMA ? null : valor, registradoPor: quem }, atual)
      reload()
    } catch (e) { setErro(erroMsg(e)) } finally { setOcupado(null) }
  }

  const marcarLote = async () => {
    if (!lote || !exigirNome()) return
    setErro(undefined); setOcupado('lote')
    try {
      await marcarVarios(data, semMarca, lote === PLATAFORMA ? 'plataforma' : 'loja', lote === PLATAFORMA ? null : lote, quem)
      setLote(''); reload()
    } catch (e) { setErro(erroMsg(e)) } finally { setOcupado(null) }
  }

  const salvarAvulsa = async () => {
    if (!exigirNome()) return
    if (!avulsa.colab) return setErro('Escolha o entregador da entrega avulsa.')
    const taxa = avulsa.taxa.trim() ? Number(avulsa.taxa.replace(',', '.')) : null
    if (taxa != null && !(taxa >= 0)) return setErro('Taxa inválida.')
    setErro(undefined); setOcupado('avulsa')
    try {
      await marcarEntrega({ data, pedido: null, quemEntregou: 'loja', colaboradorId: avulsa.colab, registradoPor: quem, bairro: avulsa.bairro.trim() || null, taxa }, null)
      setAvulsa({ aberta: false, colab: '', bairro: '', taxa: '' }); reload()
    } catch (e) { setErro(erroMsg(e)) } finally { setOcupado(null) }
  }

  // Resumo do dia por entregador (só contagem; valores ficam com o gestor).
  const contagem = new Map<string, number>()
  for (const e of entregas) {
    const k = e.quemEntregou === 'plataforma' ? 'Entregador do iFood' : nome(e.colaboradorId)
    contagem.set(k, (contagem.get(k) ?? 0) + 1)
  }

  const doFoody = entregas.filter((e) => e.origem === 'foody').length

  const opcoes = (
    <>
      <option value="">— quem entregou? —</option>
      {entregadores.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
      <option value={PLATAFORMA}>Entregador do iFood (não é nosso)</option>
    </>
  )

  return (
    <div className="ent">
      <PageHead title="Entregas do dia" sub="Marque quem levou cada pedido. É com isso que o sistema calcula quanto pagar a cada motoboy." />
      <OrigemAviso origem={origem} />
      {origem !== 'sem_migracao' && (
        <>
          <Card>
            <div className="ent-topo">
              <DiaNav data={data} setData={setData} />
              <label className="field ent-quem">Quem está registrando<input value={quem} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" maxLength={60} /></label>
            </div>
            {erro && <Notice tone="red">{erro}</Notice>}
            {!entregadores.length && (
              <Notice>Nenhum entregador cadastrado. O gestor cadastra em <a href="#/entregas/entregadores">Entregadores e regras</a> (ou na Equipe, com vínculo “Motoboy”).</Notice>
            )}
            <div className="ent-resumo">
              <span><b>{pedidos.length}</b> pedido(s) com entrega</span>
              <span><b>{pedidos.length - semMarca.length}</b> marcado(s)</span>
              {semMarca.length > 0 && <Badge tone="warn">{semMarca.length} sem marcação</Badge>}
              {[...contagem].map(([k, n]) => <Badge key={k} tone="blue">{k}: {n}</Badge>)}
              {doFoody > 0 && <Badge tone="ok">{doFoody} marcada(s) pelo Foody</Badge>}
            </div>
          </Card>

          {semMarca.length > 1 && entregadores.length > 0 && (
            <Card title="Marcar todos os que faltam">
              <div className="ent-linha">
                <select value={lote} onChange={(e) => setLote(e.target.value)} aria-label="Entregador para todos">{opcoes}</select>
                <button className="btn" disabled={!lote || ocupado === 'lote'} onClick={marcarLote}>Marcar {semMarca.length} pedidos</button>
              </div>
            </Card>
          )}

          <Card title="Pedidos com entrega" sub="Pedidos do iFood e do Anota Aí. Aparecem só número, hora, bairro e taxa (nada de nome ou endereço do cliente).">
            {!pedidos.length ? (
              <Empty>Nenhum pedido com entrega neste dia (ou os pedidos ainda não chegaram do Anota Aí).</Empty>
            ) : (
              <ul className="ent-lista">
                {pedidos.map((p) => {
                  const e = porPedido.get(p.numeroPedido)
                  const valor = e ? (e.quemEntregou === 'plataforma' ? PLATAFORMA : e.colaboradorId ?? '') : ''
                  return (
                    <li key={p.numeroPedido} className={e ? 'feito' : ''}>
                      <div className="ent-ped">
                        <b>{hora(p.criadoEm)} · {NOME_CANAL[p.canal] ?? p.canal}</b>
                        <span>{p.bairro ?? 'bairro não informado'}{p.distanciaKm != null ? ` · ${String(p.distanciaKm).replace('.', ',')} km` : ''} · taxa {money(p.taxaEntrega)}</span>
                        <small>pedido {curto(p.numeroPedido)}{e?.pagamentoId ? ' · já pago' : ''}</small>
                        {e?.origem === 'foody' && <small className="ent-foody">Marcado pelo Foody{e.entregadorFoody ? ` (${e.entregadorFoody})` : ''}{e.entregueEm ? ` · entregue às ${hora(e.entregueEm)}` : ''}</small>}
                      </div>
                      <select value={valor} disabled={ocupado === p.numeroPedido || !!e?.pagamentoId} onChange={(ev) => escolher(p, ev.target.value)} aria-label={`Quem entregou o pedido das ${hora(p.criadoEm)}`}>
                        {opcoes}
                      </select>
                    </li>
                  )
                })}
              </ul>
            )}
            <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'anotaai_eventos (via fn_entregas_pedidos_do_dia), entregas e avisos do Foody'}</Source>
          </Card>

          <Card title="Entrega avulsa" sub="Entrega que não está nos pedidos (ex.: pedido por telefone ou WhatsApp). Entregas do Foody sem pedido achado também aparecem aqui." right={!avulsa.aberta && <button className="btn ghost" onClick={() => setAvulsa({ ...avulsa, aberta: true })}>+ Registrar</button>}>
            {avulsa.aberta && (
              <div className="ent-form">
                <label className="field">Entregador
                  <select value={avulsa.colab} onChange={(e) => setAvulsa({ ...avulsa, colab: e.target.value })}>
                    <option value="">— escolher —</option>
                    {entregadores.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                  </select>
                </label>
                <label className="field">Bairro<input value={avulsa.bairro} onChange={(e) => setAvulsa({ ...avulsa, bairro: e.target.value })} maxLength={80} /></label>
                <label className="field">Taxa cobrada do cliente (R$)<input inputMode="decimal" value={avulsa.taxa} onChange={(e) => setAvulsa({ ...avulsa, taxa: e.target.value })} placeholder="em branco = não sei" /></label>
                <div className="ent-linha">
                  <button className="btn" disabled={ocupado === 'avulsa'} onClick={salvarAvulsa}>Salvar</button>
                  <button className="btn ghost" onClick={() => setAvulsa({ aberta: false, colab: '', bairro: '', taxa: '' })}>Cancelar</button>
                </div>
              </div>
            )}
            {avulsas.length > 0 && (
              <ul className="ent-lista">
                {avulsas.map((e: Entrega) => (
                  <li key={e.id} className="feito">
                    <div className="ent-ped">
                      <b>{nome(e.colaboradorId)}</b><span>{e.bairro ?? 'bairro não informado'} · taxa {money(e.taxaCobrada)}</span>
                      {e.origem === 'foody' && <small className="ent-foody">Veio do Foody{e.observacao ? ` · ${e.observacao.replace(/^Foody: /, '')}` : ''}{e.entregueEm ? ` · entregue às ${hora(e.entregueEm)}` : ''}</small>}
                    </div>
                    {!e.pagamentoId && <button className="btn ghost" onClick={async () => { try { await desmarcarEntrega(e); reload() } catch (x) { setErro(erroMsg(x)) } }}>Apagar</button>}
                  </li>
                ))}
              </ul>
            )}
            {!avulsa.aberta && !avulsas.length && <p className="ent-mute">Nenhuma entrega avulsa neste dia.</p>}
          </Card>
        </>
      )}
    </div>
  )
}
