import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dateBR, money } from '../../lib/format'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { salvarContato } from './api'
import { boletosDoFornecedor, linkWhatsApp, totalPorMes } from './regras'
import type { Boleto, Fornecedor } from './tipos'
import { erroTexto, precoLegivel, SoGestor, StatusNota, useBase } from './ui'

const mesBR = (m: string) => { const [y, mm] = m.split('-'); return `${mm}/${y}` }

export default function Fornecedores() {
  return <SoGestor><Lista /></SoGestor>
}

function Lista() {
  const { idx, error, loading } = useBase()
  const [busca, setBusca] = useState('')
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  const linhas = idx.fornecedores
    .filter((f) => !busca.trim() || f.nome.toLowerCase().includes(busca.trim().toLowerCase()))
    .map((f) => {
      const notas = idx.notas.filter((n) => n.fornecedorId === f.id && n.status !== 'descartada')
      const ultima = notas.map((n) => n.dataEmissao ?? '').sort().at(-1) || null
      const b = idx.boletos ? boletosDoFornecedor(f, idx.boletos) : null
      return { f, notas: notas.length, ultima, b }
    })
    .sort((a, b) => (b.ultima ?? '').localeCompare(a.ultima ?? '') || a.f.nome.localeCompare(b.f.nome))

  return (
    <div className="cp">
      <PageHead title="Fornecedores" sub="Quem vende para a loja, o que vende, quanto já compramos e os boletos em aberto." />
      <label className="field cp-busca"><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do fornecedor" /></label>
      {!linhas.length ? <Empty>Nenhum fornecedor cadastrado. Eles aparecem sozinhos quando uma nota é importada.</Empty> : (
        <ul className="cp-cards">
          {linhas.map(({ f, notas, ultima, b }) => (
            <li key={f.id}>
              <Link to={`/compras/fornecedores/${f.id}`} className="cp-card-link">
                <b>{f.nome}</b>
                <small>{notas ? `${notas} nota${notas > 1 ? 's' : ''} · última em ${dateBR(ultima)}` : 'Nenhuma nota importada'}</small>
                <span className="cp-tags">
                  {b && b.ligados.length > 0 && <Badge tone="warn">{b.ligados.length} boleto{b.ligados.length > 1 ? 's' : ''} em aberto</Badge>}
                  {b && b.sugeridos.length > 0 && <Badge tone="mute">{b.sugeridos.length} possível(is)</Badge>}
                  {!f.telefone && !f.email && <Badge tone="mute">sem contato</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Source>fornecedores, nf_entrada, contas_a_pagar</Source>
    </div>
  )
}

export function FornecedorDetalhe() {
  return <SoGestor><Detalhe /></SoGestor>
}

function Detalhe() {
  const { id = '' } = useParams()
  const { idx, error, loading, reload } = useBase()
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  const f = idx.forn.get(id)
  if (!f) return <Empty>Fornecedor não encontrado. <Link to="/compras/fornecedores">Voltar</Link></Empty>
  const notas = idx.notas.filter((n) => n.fornecedorId === f.id).sort((a, b) => (b.dataEmissao ?? '').localeCompare(a.dataEmissao ?? ''))
  const meses = totalPorMes(notas).slice(0, 6)
  // O que vende: última compra de cada insumo com este fornecedor.
  const ultimas = new Map<string, (typeof idx.compras)[number]>()
  for (const c of idx.compras) if (c.fornecedorId === f.id) ultimas.set(c.insumoId, c)
  const vende = [...ultimas.values()].sort((a, b) => (idx.ins.get(a.insumoId)?.nome ?? '').localeCompare(idx.ins.get(b.insumoId)?.nome ?? ''))
  const semLigar = notas.reduce((s, n) => s + (idx.itensPorNota.get(n.id) ?? []).filter((i) => i.statusMatch === 'pendente').length, 0)
  const bol = idx.boletos ? boletosDoFornecedor(f, idx.boletos) : null

  return (
    <div className="cp">
      <PageHead title={f.nome} sub={<><Link to="/compras/fornecedores">todos os fornecedores</Link>{f.cnpj ? ` · CNPJ ${f.cnpj}` : ''}</>} />
      <div className="grid g2">
        <Contato f={f} aoSalvar={reload} />
        <Card title="Comprado por mês" sub="Soma das notas de entrada (compra não é CMV: só vira custo quando é usada).">
          {!meses.length ? <Empty>Nenhuma nota deste fornecedor.</Empty> : (
            <table><tbody>
              {meses.map((m) => (
                <tr key={m.mes}><td>{mesBR(m.mes)}</td><td className="r">{money(m.total)}{m.semValor > 0 && <small className="cp-sub">+ {m.semValor} nota(s) sem valor</small>}</td></tr>
              ))}
            </tbody></table>
          )}
          <Source>nf_entrada (data de emissão)</Source>
        </Card>
      </div>

      <Card title="O que compramos dele" sub="Último preço pago por insumo, tirado das notas com os itens já ligados.">
        {!vende.length ? <Empty>Nenhum item de nota ligado a insumo ainda.{semLigar > 0 && <> Há {semLigar} item(ns) para ligar nas <Link to="/compras/notas">notas</Link>.</>}</Empty> : (
          <div className="scroll"><table>
            <thead><tr><th>Insumo</th><th className="r">Último preço</th><th>Em</th></tr></thead>
            <tbody>{vende.map((c) => {
              const i = idx.ins.get(c.insumoId)
              return <tr key={c.insumoId}><td>{i?.nome ?? '—'}</td><td className="r">{precoLegivel(c.precoUso, i?.unidadeUso ?? 'un')}</td><td><Link to={`/compras/notas/${c.nfId}`}>{dateBR(c.data)}</Link></td></tr>
            })}</tbody>
          </table></div>
        )}
        {vende.length > 0 && semLigar > 0 && <p className="cp-legenda">Há {semLigar} item(ns) de notas deste fornecedor ainda sem insumo: eles não entram nesta lista.</p>}
      </Card>

      <Card title="Boletos em aberto">
        {!bol ? <Empty>Sem acesso às contas a pagar com este usuário.</Empty> : (
          <>
            {!bol.ligados.length && !bol.sugeridos.length && <Empty>Nenhum boleto em aberto deste fornecedor.</Empty>}
            {bol.ligados.length > 0 && <ListaBoletos boletos={bol.ligados} />}
            {bol.sugeridos.length > 0 && (
              <>
                <h4 className="cp-h4">Talvez sejam dele</h4>
                <p className="cp-legenda">O nome no boleto parece com o do fornecedor, mas o boleto não está ligado a ele. Confira antes de considerar.</p>
                <ListaBoletos boletos={bol.sugeridos} />
              </>
            )}
            <Source>contas_a_pagar (fornecedor_id; nome do beneficiário na descrição)</Source>
          </>
        )}
      </Card>

      <Card title="Notas">
        {!notas.length ? <Empty>Nenhuma nota.</Empty> : (
          <ul className="cp-lista">
            {notas.map((n) => (
              <li key={n.id}>
                <Link to={`/compras/notas/${n.id}`}>{n.numero ? `NF ${n.numero}` : 'Nota sem número'} · {dateBR(n.dataEmissao)}</Link>
                <span className="cp-dir"><StatusNota status={n.status} /> <b className="num">{money(n.valorTotal)}</b></span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function ListaBoletos({ boletos }: { boletos: Boleto[] }) {
  return (
    <ul className="cp-lista">
      {boletos.map((b) => (
        <li key={b.id}>
          <span>{b.descricao}<small className="cp-sub">vence {dateBR(b.vencimento)}{b.origem === 'email_dda' ? ' · boleto registrado no CNPJ (DDA)' : ''}</small></span>
          <span className="cp-dir">{b.status === 'atrasado' && <Badge tone="red">Atrasado</Badge>} <b className="num">{money(b.valor)}</b></span>
        </li>
      ))}
    </ul>
  )
}

function Contato({ f, aoSalvar }: { f: Fornecedor; aoSalvar: () => void }) {
  const [edit, setEdit] = useState(false)
  const [c, setC] = useState({ contato: f.contato ?? '', telefone: f.telefone ?? '', email: f.email ?? '', observacoes: f.observacoes ?? '' })
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState(false)
  const salvar = async () => {
    setErro(undefined)
    try { await salvarContato(f.id, c); setEdit(false); setOk(true); aoSalvar() } catch (e) { setErro(erroTexto(e)) }
  }
  return (
    <Card title="Contato" right={!edit && <button className="btn ghost cp-mini" onClick={() => { setEdit(true); setOk(false) }}>Editar</button>}>
      {!edit ? (
        <dl className="cp-dl">
          <dt>Pessoa</dt><dd>{f.contato || '—'}</dd>
          <dt>Telefone</dt><dd>{f.telefone ? <>{f.telefone} · <a href={linkWhatsApp('', f.telefone)} target="_blank" rel="noreferrer">abrir WhatsApp</a></> : '—'}</dd>
          <dt>E-mail</dt><dd>{f.email || '—'}</dd>
          <dt>Observações</dt><dd>{f.observacoes || '—'}</dd>
        </dl>
      ) : (
        <div className="cp-form">
          <label className="field"><span>Pessoa de contato</span><input value={c.contato} maxLength={80} onChange={(e) => setC({ ...c, contato: e.target.value })} /></label>
          <label className="field"><span>Telefone / WhatsApp</span><input value={c.telefone} maxLength={30} inputMode="tel" onChange={(e) => setC({ ...c, telefone: e.target.value })} /></label>
          <label className="field"><span>E-mail</span><input value={c.email} maxLength={120} type="email" onChange={(e) => setC({ ...c, email: e.target.value })} /></label>
          <label className="field cp-largo"><span>Observações (dia de entrega, pedido mínimo...)</span><textarea value={c.observacoes} maxLength={300} onChange={(e) => setC({ ...c, observacoes: e.target.value })} /></label>
          <div className="cp-botoes"><button className="btn" onClick={salvar}>Salvar</button><button className="btn ghost" onClick={() => setEdit(false)}>Cancelar</button></div>
        </div>
      )}
      {erro && <Notice tone="red">{erro}</Notice>}
      {ok && <Notice tone="ok">Contato salvo.</Notice>}
    </Card>
  )
}

