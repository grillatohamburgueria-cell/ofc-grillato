import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dateBR, money, number } from '../../lib/format'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { darEntrada, ignorarItem, ligarBoleto, ligarItem } from './api'
import { converter, fatorSugerido, sugerirBoletos } from './regras'
import type { InsumoC, ItemNota } from './tipos'
import { erroTexto, nomeForn, notaPronta, origemNota, precoLegivel, SoGestor, StatusNota, useBase, type Indice } from './ui'

export default function NotaDetalhe() {
  return <SoGestor><Detalhe /></SoGestor>
}

function Detalhe() {
  const { id = '' } = useParams()
  const { idx, error, loading, reload } = useBase()
  const [msg, setMsg] = useState<{ tone: 'ok' | 'red'; texto: string }>()
  const [ocupado, setOcupado] = useState(false)
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  const n = idx.nf.get(id)
  if (!n) return <Empty>Nota não encontrada. <Link to="/compras/notas">Voltar às notas</Link></Empty>
  const itens = idx.itensPorNota.get(n.id) ?? []
  const pronta = notaPronta(itens)
  const pend = itens.filter((i) => i.statusMatch === 'pendente').length

  const rodar = async (f: () => Promise<string | void>) => {
    setMsg(undefined); setOcupado(true)
    try { const t = await f(); if (t) setMsg({ tone: 'ok', texto: t }); reload() } catch (e) { setMsg({ tone: 'red', texto: erroTexto(e) }) } finally { setOcupado(false) }
  }
  const entrada = () => {
    if (!confirm('Dar entrada desta nota no estoque?\n\nO saldo dos insumos aumenta e o custo médio é recalculado.\nConfira antes se esta compra já não foi lançada por outro caminho (recibo, foto), para não contar duas vezes.')) return
    void rodar(async () => { await darEntrada(n.id); return 'Pronto: a nota entrou no estoque e os custos foram atualizados.' })
  }

  return (
    <div className="cp">
      <PageHead
        title={n.numero ? `NF ${n.numero}` : 'Nota sem número'}
        sub={<>{nomeForn(idx, n.fornecedorId)}{n.fornecedorId && <> · <Link to={`/compras/fornecedores/${n.fornecedorId}`}>ver fornecedor</Link></>} · <Link to="/compras/notas">todas as notas</Link></>}
      />
      <div className="cp-resumo">
        <span>Emissão <b>{dateBR(n.dataEmissao)}</b></span>
        <span>Valor <b className="num">{money(n.valorTotal)}</b></span>
        <span>Veio por <b>{origemNota(n.origem)}</b></span>
        <StatusNota status={n.status} pronta={pronta} />
      </div>
      {n.origem === 'foto' && n.confianca != null && n.confianca < 0.9 && <Notice>Nota lida de uma foto: confira quantidades e valores com o papel antes de dar entrada.</Notice>}
      {!n.fornecedorId && <Notice>Esta nota está sem fornecedor identificado: as ligações feitas aqui não serão lembradas para as próximas notas.</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.texto}</Notice>}

      <Card title="Itens da nota" sub={pend ? `${pend} item(ns) sem insumo. Ligue ao insumo do cadastro ou marque “não é insumo” (frete, brinde, equipamento).` : 'Todos os itens resolvidos.'}>
        <ul className="cp-itens">
          {itens.map((i) => <LinhaItem key={i.id} idx={idx} item={i} ocupado={ocupado} rodar={rodar} />)}
        </ul>
        {n.status === 'pendente' && (
          <div className="cp-botoes">
            <button className="btn" disabled={!pronta || ocupado} onClick={entrada}>Dar entrada no estoque</button>
            {!pronta && <span className="cp-legenda">Disponível quando todos os itens estiverem ligados ou ignorados.</span>}
          </div>
        )}
        <Source>nf_entrada_item, depara_nf_insumo · entrada: commit_nf_entrada</Source>
      </Card>

      <BoletosDaNota idx={idx} nfId={n.id} rodar={rodar} ocupado={ocupado} />
    </div>
  )
}

function LinhaItem({ idx, item, ocupado, rodar }: { idx: Indice; item: ItemNota; ocupado: boolean; rodar: (f: () => Promise<string | void>) => void }) {
  const [abrir, setAbrir] = useState(false)
  const ins = item.insumoId ? idx.ins.get(item.insumoId) : null
  const resolvido = item.statusMatch !== 'pendente'
  const ROT: Record<string, string> = { auto: 'ligado sozinho', auto_desc: 'ligado sozinho', ok: 'conferido', manual: 'ligado à mão', ignorado: 'não é insumo' }
  return (
    <li className={resolvido ? '' : 'pendente'}>
      <div className="cp-item-topo">
        <span><b>{item.descricao}</b><small className="cp-sub">{number(item.quantidade)} {item.unidade ?? ''} × {money(item.valorUnitario)} = {money(item.valorTotal)}</small></span>
        {item.statusMatch === 'pendente' ? <Badge tone="warn">sem insumo</Badge> : <Badge tone={item.statusMatch === 'ignorado' ? 'mute' : 'ok'}>{ROT[item.statusMatch] ?? item.statusMatch}</Badge>}
      </div>
      {ins && item.statusMatch !== 'ignorado' && (
        <p className="cp-sub">
          → {ins.nome}: 1 {item.unidade ?? 'un'} = {number(item.fator)} {ins.unidadeUso} · entra {number(item.qtdConvertida)} {ins.unidadeUso} ·{' '}
          {precoLegivel(item.qtdConvertida && item.valorTotal ? item.valorTotal / item.qtdConvertida : null, ins.unidadeUso)}
          {item.qtdConvertida == null && <b className="cp-alerta"> sem quantidade convertida: corrija o fator</b>}
        </p>
      )}
      <div className="cp-botoes">
        {!abrir && <button className="btn ghost cp-mini" disabled={ocupado} onClick={() => setAbrir(true)}>{item.insumoId ? 'Trocar insumo' : 'Ligar a um insumo'}</button>}
        {item.statusMatch !== 'ignorado' && !item.insumoId && <button className="btn ghost cp-mini" disabled={ocupado} onClick={() => rodar(() => ignorarItem(item.id, true))}>Não é insumo</button>}
        {item.statusMatch === 'ignorado' && <button className="btn ghost cp-mini" disabled={ocupado} onClick={() => rodar(() => ignorarItem(item.id, false))}>Desfazer</button>}
      </div>
      {abrir && <Ligar idx={idx} item={item} onFechar={() => setAbrir(false)} rodar={rodar} />}
    </li>
  )
}

function Ligar({ idx, item, onFechar, rodar }: { idx: Indice; item: ItemNota; onFechar: () => void; rodar: (f: () => Promise<string | void>) => void }) {
  const [busca, setBusca] = useState('')
  const [insumoId, setInsumoId] = useState(item.insumoId ?? '')
  const ins: InsumoC | undefined = idx.ins.get(insumoId)
  const sugerido = ins ? fatorSugerido(item.unidade, ins) : null
  const [fatorTxt, setFatorTxt] = useState(item.fator && item.insumoId ? String(item.fator) : '')
  const fator = Number(fatorTxt.replace(',', '.'))
  const opcoes = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return idx.insumos.filter((i) => i.ativo && (!t || i.nome.toLowerCase().includes(t))).slice(0, 60)
  }, [busca, idx.insumos])
  const escolher = (id: string) => {
    setInsumoId(id)
    const i = idx.ins.get(id)
    const s = i ? fatorSugerido(item.unidade, i) : null
    setFatorTxt(s != null ? String(s) : '')
  }
  const salvar = () => rodar(async () => {
    const outros = await ligarItem(idx, item, insumoId, fator)
    onFechar()
    return `Item ligado a ${ins?.nome}.${outros ? ` O mesmo item em ${outros} outra(s) nota(s) pendente(s) também foi ligado.` : ''} As próximas notas deste fornecedor já virão ligadas.`
  })
  return (
    <div className="cp-ligar">
      <label className="field"><span>Procurar insumo</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: bacon" autoFocus /></label>
      <label className="field"><span>Insumo</span>
        <select value={insumoId} onChange={(e) => escolher(e.target.value)}>
          <option value="">— escolha —</option>
          {opcoes.map((i) => <option key={i.id} value={i.id}>{i.nome} ({i.unidadeUso})</option>)}
        </select>
      </label>
      {ins && (
        <>
          <label className="field"><span>Quantos {ins.unidadeUso} vêm em 1 {item.unidade ?? 'unidade da nota'}?</span>
            <input value={fatorTxt} inputMode="decimal" onChange={(e) => setFatorTxt(e.target.value)} placeholder={sugerido == null ? 'ex.: 12' : String(sugerido)} />
          </label>
          <p className="cp-legenda">
            {sugerido != null ? `Sugestão pela unidade: ${number(sugerido)}. ` : 'Não dá para saber pela unidade: veja na embalagem (ex.: 1 caixa = 12 pacotes). '}
            {fator > 0 && <>Esta nota: {number(item.quantidade)} {item.unidade ?? ''} → <b>{number(converter(item.quantidade, fator))} {ins.unidadeUso}</b>.</>}
          </p>
        </>
      )}
      <div className="cp-botoes">
        <button className="btn" disabled={!ins || !(fator > 0)} onClick={salvar}>Salvar ligação</button>
        <button className="btn ghost" onClick={onFechar}>Cancelar</button>
      </div>
    </div>
  )
}

function BoletosDaNota({ idx, nfId, rodar, ocupado }: { idx: Indice; nfId: string; rodar: (f: () => Promise<string | void>) => void; ocupado: boolean }) {
  const n = idx.nf.get(nfId)!
  if (!idx.boletos) return <Card title="Boleto desta nota"><Empty>Sem acesso às contas a pagar com este usuário.</Empty></Card>
  const ligados = idx.boletos.filter((b) => b.nfEntradaId === nfId)
  const sugestoes = sugerirBoletos(n, idx.boletos.filter((b) => !b.nfEntradaId), n.fornecedorId ? idx.forn.get(n.fornecedorId) ?? null : null).slice(0, 4)
  return (
    <Card title="Boleto desta nota" sub="Ligar a nota ao boleto ajuda a saber o que já foi pago de cada compra.">
      {ligados.length > 0 && (
        <ul className="cp-lista">
          {ligados.map((b) => (
            <li key={b.id}>
              <span>{b.descricao}<small className="cp-sub">vence {dateBR(b.vencimento)} · {b.status}</small></span>
              <span className="cp-dir"><b className="num">{money(b.valor)}</b> <button className="btn ghost cp-mini" disabled={ocupado} onClick={() => rodar(async () => { await ligarBoleto(b.id, null, null); return 'Boleto desligado da nota.' })}>Desligar</button></span>
            </li>
          ))}
        </ul>
      )}
      {sugestoes.length > 0 ? (
        <>
          <h4 className="cp-h4">Pode ser {sugestoes.length > 1 ? 'um destes' : 'este'}</h4>
          <ul className="cp-lista">
            {sugestoes.map((s) => (
              <li key={s.boleto.id}>
                <span>{s.boleto.descricao}<small className="cp-sub">vence {dateBR(s.boleto.vencimento)} · {s.motivos.join(', ')}</small></span>
                <span className="cp-dir"><b className="num">{money(s.boleto.valor)}</b> <button className="btn cp-mini" disabled={ocupado} onClick={() => rodar(async () => { await ligarBoleto(s.boleto.id, nfId, n.fornecedorId); return 'Boleto ligado à nota.' })}>É este</button></span>
              </li>
            ))}
          </ul>
          <p className="cp-legenda">São sugestões por valor, fornecedor e data. Só fica ligado se você confirmar.</p>
        </>
      ) : !ligados.length && <Empty>Nenhum boleto parecido com esta nota (valor, fornecedor e data). Pode ter sido paga à vista ou o boleto ainda não foi cadastrado em <Link to="/financeiro/boletos">Boletos e contas</Link>.</Empty>}
      <Source>contas_a_pagar.nf_entrada_id</Source>
    </Card>
  )
}
