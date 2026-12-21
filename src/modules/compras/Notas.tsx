import { useState } from 'react'
import { Link } from 'react-router-dom'
import { dateBR, money } from '../../lib/format'
import { Card, Empty, ErrorBox, Loading, PageHead, Source, Stat } from '../../ui/components'
import { nomeForn, notaPronta, origemNota, SoGestor, StatusNota, useBase } from './ui'

export default function Notas() {
  return <SoGestor><Lista /></SoGestor>
}

function Lista() {
  const { idx, error, loading } = useBase()
  const [aba, setAba] = useState<'resolver' | 'todas'>('resolver')
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null

  const linhas = idx.notas.map((n) => {
    const itens = idx.itensPorNota.get(n.id) ?? []
    return { n, itens: itens.length, pendentes: itens.filter((i) => i.statusMatch === 'pendente').length, pronta: notaPronta(itens) }
  })
  const resolver = linhas.filter((l) => l.n.status === 'pendente')
  const mostrar = aba === 'resolver' ? resolver : linhas
  const totalPend = resolver.reduce((s, l) => s + l.pendentes, 0)

  return (
    <div className="cp">
      <PageHead
        title="Notas de entrada"
        sub="Notas de compra importadas (XML, foto ou QR Code). Ligue cada item ao insumo certo para a nota entrar no estoque e atualizar o custo."
        actions={<Link className="btn" to="/compras/notas/importar">Importar nota</Link>}
      />
      <div className="grid g3">
        <Stat label="Notas esperando" value={resolver.length} hint="ainda não deram entrada no estoque" tone={resolver.length ? 'warn' : undefined} />
        <Stat label="Itens sem insumo" value={totalPend} hint="precisam ser ligados ou ignorados" tone={totalPend ? 'warn' : undefined} />
        <Stat label="Lembretes de ligação" value={idx.depara.length} hint="itens que as próximas notas já ligam sozinhas" />
      </div>
      <Card>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={aba === 'resolver'} onClick={() => setAba('resolver')}>Para resolver ({resolver.length})</button>
          <button role="tab" aria-selected={aba === 'todas'} onClick={() => setAba('todas')}>Todas ({linhas.length})</button>
        </div>
        {!mostrar.length ? <Empty>{aba === 'resolver' ? 'Nenhuma nota esperando. Tudo em dia.' : 'Nenhuma nota importada ainda.'}</Empty> : (
          <ul className="cp-cards">
            {mostrar.map(({ n, itens, pendentes, pronta }) => (
              <li key={n.id}>
                <Link to={`/compras/notas/${n.id}`} className="cp-card-link">
                  <b>{nomeForn(idx, n.fornecedorId)}</b>
                  <small>{n.numero ? `NF ${n.numero}` : 'Sem número'} · {dateBR(n.dataEmissao)} · {origemNota(n.origem)}</small>
                  <span className="cp-tags">
                    <StatusNota status={n.status} pronta={pronta} />
                    {pendentes > 0 && <span className="cp-sub">{pendentes} de {itens} itens sem insumo</span>}
                    <b className="num cp-valor">{money(n.valorTotal)}</b>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Source>nf_entrada, nf_entrada_item, depara_nf_insumo</Source>
      </Card>
    </div>
  )
}
