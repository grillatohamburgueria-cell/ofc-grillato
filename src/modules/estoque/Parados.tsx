import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, PageHead, Source, Stat } from '../../ui/components'
import { dateBR, money } from '../../lib/format'
import { JANELA_DIAS } from './api'
import { parados } from './regras'
import { qtdCompra, useBaseEstoque } from './ui'

export default function Parados() {
  const [diasLim, setDiasLim] = useState(30)
  const { data, error, loading, linhas } = useBaseEstoque(diasLim)
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!data || !linhas) return null
  const lista = parados(linhas, diasLim)
  const valor = lista.reduce((s, l) => s + (l.valor ?? 0), 0)
  const semValor = lista.filter((l) => l.valor == null).length

  return (
    <div className="est">
      <PageHead title="Giro e itens parados" sub="Insumos com saldo que não tiveram nenhum movimento (venda, compra, perda ou contagem) há muitos dias: dinheiro parado na prateleira e risco de vencer." />
      <div className="grid g4">
        <Stat label="Itens parados" value={lista.length} hint={`sem movimento há ${diasLim} dias ou mais`} />
        <Stat label="Valor parado (a custo)" value={semValor ? `≥ ${money(valor)}` : money(valor)} tone={valor ? 'warn' : undefined} hint={semValor ? `${semValor} item(ns) sem custo fora da soma` : 'saldo × custo'} />
      </div>
      <Card className="est-gap">
        <div className="est-filtros">
          <label className="field"><span>Sem movimento há</span>
            <select value={diasLim} onChange={(e) => setDiasLim(Number(e.target.value))}>
              {[15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} dias ou mais</option>)}
            </select>
          </label>
        </div>
        {!lista.length ? <Empty>Nenhum insumo parado há {diasLim} dias ou mais.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead><tr><th>Insumo</th><th className="r">Saldo</th><th className="r">Valor parado</th><th>Último movimento</th></tr></thead>
              <tbody>
                {lista.map((l) => (
                  <tr key={l.item.id}>
                    <td data-r="Insumo"><b>{l.item.nome}</b><span className="est-sub">{l.item.categoria ?? 'Sem categoria'}</span></td>
                    <td className="r" data-r="Saldo">{qtdCompra(l.item.saldo, l.item)}</td>
                    <td className="r" data-r="Valor">{money(l.valor)}</td>
                    <td data-r="Último">{l.ultimoMov ? `${dateBR(l.ultimoMov.slice(0, 10))} (${l.diasParado} dias)` : `nenhum nos últimos ${JANELA_DIAS} dias`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="est-legenda">Item parado com saldo pode ser: produto que saiu do cardápio, compra em excesso, ou insumo usado sem estar na ficha técnica (aí o saldo não baixa sozinho). Confira na próxima contagem.</p>
        <Source>{data.fontes.join(', ')}</Source>
      </Card>
    </div>
  )
}
