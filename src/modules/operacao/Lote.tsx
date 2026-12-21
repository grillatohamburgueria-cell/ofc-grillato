import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, PageHead, Source } from '../../ui/components'
import { expandirFicha } from '../cmv/calculo'
import { qtd, useBaseCmv } from '../cmv/ui'
import { arredondarParaCima, escalarLinhas } from './regras'

export default function Lote() {
  const { data, error, loading, idx } = useBaseCmv()
  const [params, setParams] = useSearchParams()
  const [desmontar, setDesmontar] = useState(false)
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null

  const opcoes = idx.base.produtos.filter((p) => idx.porProduto.has(p.id)).sort((a, b) => a.nome.localeCompare(b.nome))
  const produtoId = params.get('produto') ?? opcoes[0]?.id ?? ''
  const nTxt = params.get('n') ?? '10'
  const n = Number(nTxt.replace(',', '.'))
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }) }

  const linhas = idx.porProduto.get(produtoId) ?? []
  const temPreparo = linhas.some((l) => l.componenteId)
  const itens = desmontar
    ? escalarLinhas(expandirFicha(produtoId, idx.porProduto).itens.map((i) => ({ insumoId: i.insumoId as string | null, componenteId: null as string | null, quantidade: i.quantidade })), n)
    : escalarLinhas(linhas.map((l) => ({ insumoId: l.insumoId, componenteId: l.componenteId, quantidade: l.quantidade })), n)

  return (
    <div className="op">
      <PageHead title="Receita em lote" sub="Multiplica a ficha técnica para o tamanho do lote: quanto de cada ingrediente separar para fazer várias unidades ou porções de uma vez." />
      <Card>
        {!opcoes.length ? <Empty>Nenhum produto tem ficha técnica.</Empty> : (
          <div className="op-form">
            <label className="field op-largo"><span>Produto ou preparo</span>
              <select value={produtoId} onChange={(e) => set('produto', e.target.value)}>
                {opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
            <label className="field"><span>Quantas unidades/porções</span><input inputMode="decimal" value={nTxt} onChange={(e) => set('n', e.target.value)} /></label>
          </div>
        )}
        {temPreparo && <label className="op-check-in"><input type="checkbox" checked={desmontar} onChange={(e) => setDesmontar(e.target.checked)} /> Desmontar os preparos da casa em ingredientes</label>}
      </Card>
      {produtoId && (
        <Card title={n > 0 ? `Para ${nTxt} ${n === 1 ? 'unidade' : 'unidades'}` : 'Informe a quantidade'}>
          {!(n > 0) ? <Empty>Digite quantas unidades ou porções quer fazer.</Empty> : (
            <ul className="op-lista">
              {itens.sort((a, b) => b.quantidade - a.quantidade).map((l, k) => {
                const i = l.insumoId ? idx.insumos.get(l.insumoId) : undefined
                const nome = i?.nome ?? (l.componenteId ? idx.produtos.get(l.componenteId)?.nome : undefined) ?? '—'
                const u = i?.unidadeUso ?? 'porção'
                return (
                  <li key={`${l.insumoId ?? l.componenteId}-${k}`}>
                    <span><b>{nome}</b>{l.componenteId && <small className="op-sub">preparo da casa (tem receita própria)</small>}</span>
                    <span className="op-qtd">{u === 'porção' ? `${+l.quantidade.toFixed(2)} porções` : qtd(arredondarParaCima(l.quantidade, u), u)}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <Source>fichas_tecnicas, insumos. Quantidades arredondadas para cima (10 g/ml acima de 100; unidades inteiras).</Source>
        </Card>
      )}
    </div>
  )
}
