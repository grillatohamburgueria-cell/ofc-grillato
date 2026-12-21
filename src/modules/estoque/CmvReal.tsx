import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { money, percent } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { carregarMovimentos, fotoDaContagem, listarContagens } from './api'
import { cmvRealTeorico } from './regras'
import type { Contagem } from './tipos'
import { dataHora, useBaseEstoque } from './ui'

const nomeContagem = (c: Contagem) => `${dataHora(c.finalizadaEm)} · ${c.descricao?.split(' · ')[0] ?? c.tipo}`

export default function CmvReal() {
  const st = useAsync(listarContagens, [])
  const base = useBaseEstoque()
  const [ini, setIni] = useState('')
  const [fim, setFim] = useState('')

  if ((st.loading && !st.data) || (base.loading && !base.data)) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (base.error) return <ErrorBox error={base.error} />
  if (!st.data || !base.data) return null

  const finais = st.data.filter((c) => c.status === 'confirmada' && c.finalizadaEm).sort((a, b) => a.finalizadaEm!.localeCompare(b.finalizadaEm!))
  const cIni = finais.find((c) => c.id === ini) ?? finais[finais.length - 2]
  const cFim = finais.find((c) => c.id === fim) ?? finais[finais.length - 1]

  return (
    <div className="est">
      <PageHead title="CMV real x teórico" sub="Teórico: o que as fichas técnicas dizem que saiu com as vendas. Real: estoque inicial + compras − estoque final, pelas contagens. A diferença é o que some (desperdício, porção maior, erro de ficha, furto ou compra não lançada)." />
      {finais.length < 2 ? (
        <Card>
          <Empty>
            Para calcular o CMV real são necessárias duas contagens finalizadas: uma no começo e outra no fim do período{finais.length === 1 ? ' (existe só uma até agora)' : ' (nenhuma até agora)'}.
            Sem elas, este número não é calculado — usar só o teórico esconderia o desperdício. Faça uma <a href="#/estoque/contagem">contagem</a> hoje e outra daqui a uma semana ou um mês.
          </Empty>
          <Source>inventario_sessoes</Source>
        </Card>
      ) : (
        <>
          <Card>
            <div className="est-filtros">
              <label className="field"><span>Contagem inicial</span>
                <select value={cIni?.id ?? ''} onChange={(e) => setIni(e.target.value)}>
                  {finais.slice(0, -1).map((c) => <option key={c.id} value={c.id}>{nomeContagem(c)}</option>)}
                </select>
              </label>
              <label className="field"><span>Contagem final</span>
                <select value={cFim?.id ?? ''} onChange={(e) => setFim(e.target.value)}>
                  {finais.slice(1).map((c) => <option key={c.id} value={c.id}>{nomeContagem(c)}</option>)}
                </select>
              </label>
            </div>
          </Card>
          {cIni && cFim && cIni.finalizadaEm! < cFim.finalizadaEm!
            ? <Resultado key={`${cIni.id}-${cFim.id}`} ini={cIni} fim={cFim} nomes={new Map(base.data.itens.map((i) => [i.id, i.nome]))} demo={base.data.demo} />
            : <Notice tone="red">A contagem inicial precisa ser anterior à final.</Notice>}
        </>
      )}
    </div>
  )
}

function Resultado({ ini, fim, nomes, demo }: { ini: Contagem; fim: Contagem; nomes: Map<string, string>; demo: boolean }) {
  const st = useAsync(async () => {
    const [a, b] = await Promise.all([fotoDaContagem(ini), fotoDaContagem(fim)])
    const movs = await carregarMovimentos(a.em, b.em)
    return cmvRealTeorico(a, b, movs)
  }, [ini.id, fim.id])
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  const r = st.data
  if (!r) return null
  if (!r.itensComparados) return <Notice tone="red">Nenhum insumo foi contado nas duas contagens. Escolha contagens que tenham itens em comum (o ideal é contar tudo).</Notice>
  const parcial = ini.tipo !== 'GERAL' || fim.tipo !== 'GERAL'
  const conhecidas = r.linhas.filter((l) => l.diferenca != null)

  return (
    <>
      <div className="grid g4">
        <Stat label="CMV teórico (fichas)" value={money(r.teorico)} hint="baixas das vendas pelas fichas técnicas" />
        <Stat label="CMV real (contagens)" value={money(r.real)} hint={`${money(r.inicial)} inicial + ${money(r.compras)} compras − ${money(r.final)} final`} tone="hero" />
        <Stat label="Diferença" value={money(r.diferenca)} tone={r.diferenca > 0 ? 'bad' : 'good'} hint={r.diferencaPct == null ? 'sem teórico para comparar' : `${percent(r.diferencaPct)} do teórico · ${r.diferenca > 0 ? 'saiu mais do que as fichas explicam' : 'saiu menos do que as fichas dizem'}`} />
        <Stat label="Perdas registradas" value={money(r.perdas)} hint={r.diferenca > 0 ? `explicam ${percent(Math.min(1, r.perdas / r.diferenca))} da diferença` : 'no mesmo período'} />
      </div>
      {!r.completo && (
        <Notice>
          <b>Cálculo incompleto — os números acima valem só para o que é conhecido:</b>
          <ul className="est-lista">
            {r.itensSemCusto.length > 0 && <li>{r.itensSemCusto.length} insumo(s) sem custo na contagem ficaram fora ({r.itensSemCusto.slice(0, 5).map((id) => nomes.get(id) ?? 'insumo').join(', ')}{r.itensSemCusto.length > 5 ? '…' : ''}). Cadastre o custo.</li>}
            {r.comprasSemValor > 0 && <li>{r.comprasSemValor} entrada(s) de compra sem valor em R$: o CMV real está subestimado.</li>}
            {r.vendasSemCusto > 0 && <li>{r.vendasSemCusto} baixa(s) de venda feitas quando o insumo estava sem custo: o CMV teórico está subestimado.</li>}
          </ul>
        </Notice>
      )}
      {parcial && <Notice tone="info">Uma das contagens não foi geral: só entram os insumos contados nas duas ({r.itensComparados}).</Notice>}
      <Card title="Itens que mais explicam a diferença" sub={`${r.itensComparados} insumo(s) comparados · de ${dataHora(ini.finalizadaEm)} a ${dataHora(fim.finalizadaEm)}`} className="est-gap">
        {!conhecidas.length ? <Empty>Nenhum item com custo conhecido nas duas contagens.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead><tr><th>Insumo</th><th className="r">Inicial</th><th className="r">Compras</th><th className="r">Final</th><th className="r">Real</th><th className="r">Teórico</th><th className="r">Diferença</th><th className="r">Perdas reg.</th></tr></thead>
              <tbody>
                {conhecidas.slice(0, 20).map((l) => (
                  <tr key={l.insumoId}>
                    <td data-r="Insumo"><b>{nomes.get(l.insumoId) ?? 'Insumo inativo'}</b>{(l.comprasSemValor > 0 || l.vendasSemCusto > 0) && <span className="est-sub">incompleto</span>}</td>
                    <td className="r" data-r="Inicial">{money(l.inicial)}</td>
                    <td className="r" data-r="Compras">{money(l.compras)}</td>
                    <td className="r" data-r="Final">{money(l.final)}</td>
                    <td className="r" data-r="Real">{money(l.real)}</td>
                    <td className="r" data-r="Teórico">{money(l.teorico)}</td>
                    <td className={`r ${(l.diferenca ?? 0) > 0 ? 'est-neg' : ''}`} data-r="Diferença"><b>{money(l.diferenca)}</b></td>
                    <td className="r" data-r="Perdas reg.">{money(l.perdas)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="est-legenda">Diferença positiva = saiu mais do que as fichas explicam. Compras = entradas de estoque no período (notas e recibos lançados), não pagamentos. Estoque avaliado pelo custo gravado em cada contagem.</p>
        <Source>{demo ? 'dados de exemplo' : 'inventario_sessoes, inventario_itens, movimentacoes_estoque (entrada, saida_venda, saida_perda)'}</Source>
      </Card>
    </>
  )
}
