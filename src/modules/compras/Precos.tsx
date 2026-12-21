import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { dateBR, percent, today } from '../../lib/format'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { alertaAlta, maisBaratoRecente } from './regras'
import { nomeForn, precoLegivel, SoGestor, useBase } from './ui'

export default function Precos() {
  return <SoGestor><Tela /></SoGestor>
}

function Tela() {
  const { idx, error, loading } = useBase()
  const [limite, setLimite] = useState(10)
  const [aberto, setAberto] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  if (loading && !idx) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  const hoje = today()

  const linhas = idx.insumos.filter((i) => i.ativo).map((i) => {
    const cs = idx.compras.filter((c) => c.insumoId === i.id)
    return { i, cs, ultima: cs.at(-1) ?? null, alerta: alertaAlta(cs, limite / 100), barato: maisBaratoRecente(cs, hoje, 90) }
  })
  const comCompra = linhas.filter((l) => l.ultima)
  const semCompra = linhas.length - comCompra.length
  const alertas = comCompra.filter((l) => l.alerta)
  const t = busca.trim().toLowerCase()
  const mostrar = comCompra.filter((l) => !t || l.i.nome.toLowerCase().includes(t))
    .sort((a, b) => (b.alerta?.variacao ?? -9) - (a.alerta?.variacao ?? -9) || a.i.nome.localeCompare(b.i.nome))

  return (
    <div className="cp">
      <PageHead title="Comparar preços" sub="Preço pago em cada compra, por fornecedor, convertido para a mesma unidade (ex.: R$/kg). Vem das notas com itens ligados a insumos." />
      <div className="grid g3">
        <Stat label={`Subiram mais de ${limite}%`} value={alertas.length} hint="última compra contra a anterior" tone={alertas.length ? 'bad' : undefined} />
        <Stat label="Insumos com preço de compra" value={comCompra.length} />
        <Stat label="Insumos sem nenhuma compra ligada" value={semCompra} hint="sem nota com o item ligado" tone={semCompra ? 'warn' : undefined} />
      </div>
      <Card>
        <div className="cp-filtros">
          <label className="field"><span>Avisar quando subir mais de (%)</span><input type="number" min={1} max={100} value={limite} onChange={(e) => setLimite(Math.max(1, Number(e.target.value) || 10))} /></label>
          <label className="field"><span>Buscar insumo</span><input value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        </div>
        {!mostrar.length ? <Empty>Nenhum insumo com compra registrada{t ? ' com esse nome' : ''}. Ligue os itens das <Link to="/compras/notas">notas</Link> aos insumos para ver os preços.</Empty> : (
          <div className="scroll"><table className="cp-tabela">
            <thead><tr><th>Insumo</th><th className="r">Última compra</th><th>Variação</th><th>Mais barato (90 dias)</th></tr></thead>
            <tbody>
              {mostrar.map(({ i, cs, ultima, alerta, barato }) => (
                <Fragment key={i.id}>
                  <tr className="cp-clicavel" onClick={() => setAberto(aberto === i.id ? null : i.id)}>
                    <td><button className="cp-link" aria-expanded={aberto === i.id}>{i.nome}</button><small className="cp-sub">{nomeForn(idx, ultima!.fornecedorId)} · {dateBR(ultima!.data)}</small></td>
                    <td className="r">{precoLegivel(ultima!.precoUso, i.unidadeUso)}</td>
                    <td>{alerta ? <Badge tone="red">subiu {percent(alerta.variacao)}</Badge> : cs.length < 2 ? <span className="cp-sub">só 1 compra</span> : <span className="cp-sub">ok</span>}</td>
                    <td>{barato ? (barato.fornecedores < 2 ? <span className="cp-sub">só 1 fornecedor</span> : <>{nomeForn(idx, barato.fornecedorId)}<small className="cp-sub">{precoLegivel(barato.preco, i.unidadeUso)}</small></>) : <span className="cp-sub">sem compra recente</span>}</td>
                  </tr>
                  {aberto === i.id && (
                    <tr><td colSpan={4} className="cp-hist">
                      <b>Compras</b>
                      <ul className="cp-lista compacta">
                        {[...cs].reverse().map((c) => (
                          <li key={c.itemId}><span><Link to={`/compras/notas/${c.nfId}`}>{dateBR(c.data)}</Link> · {nomeForn(idx, c.fornecedorId)}</span><b className="num">{precoLegivel(c.precoUso, i.unidadeUso)}</b></li>
                        ))}
                      </ul>
                      {idx.historico && idx.historico.some((h) => h.insumoId === i.id) && (
                        <>
                          <b>Custo médio no cadastro</b>
                          <p className="cp-legenda">É o custo médio do estoque (mistura o saldo antigo com a compra nova), não o preço pago.</p>
                          <ul className="cp-lista compacta">
                            {idx.historico.filter((h) => h.insumoId === i.id).slice(-6).reverse().map((h) => (
                              <li key={h.id}><span>{dateBR(h.data)}{/estimativ/i.test(h.fonte ?? '') && <> <Badge tone="warn">estimativa</Badge></>}</span><b className="num">{precoLegivel(h.precoNovo, i.unidadeUso)}</b></li>
                            ))}
                          </ul>
                        </>
                      )}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table></div>
        )}
        {!idx.historico && <Notice tone="info">Sem acesso ao histórico de custos com este usuário.</Notice>}
        <p className="cp-legenda">O preço depende do fator de conversão informado ao ligar o item (ex.: 1 caixa = 12 pacotes). Um preço estranho costuma ser fator errado: abra a nota e confira.</p>
        <Source>nf_entrada_item (valor total ÷ quantidade convertida), nf_entrada, historico_precos</Source>
      </Card>
    </div>
  )
}
