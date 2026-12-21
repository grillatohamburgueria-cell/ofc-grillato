import { useMemo, useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { dateBR, money } from '../../lib/format'
import { totaisSaldo, type Situacao } from './regras'
import { dias, qtdCompra, qtdUso, Situacoes, useBaseEstoque } from './ui'

const FILTROS: { id: 'todos' | Situacao | 'ok'; t: string }[] = [
  { id: 'todos', t: 'Todos' },
  { id: 'abaixo_minimo', t: 'Abaixo do mínimo' },
  { id: 'negativo', t: 'Saldo negativo' },
  { id: 'zerado', t: 'Zerado' },
  { id: 'parado', t: 'Parados' },
  { id: 'sem_custo', t: 'Sem custo' },
  { id: 'ok', t: 'OK' },
]

export default function Saldo() {
  const [parado, setParado] = useState(30)
  const { data, error, loading, linhas } = useBaseEstoque(parado)
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState('')
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]['id']>('todos')
  const [ordem, setOrdem] = useState<'nome' | 'valor' | 'cobertura'>('nome')

  const visiveis = useMemo(() => {
    if (!linhas) return []
    const b = busca.trim().toLowerCase()
    return linhas
      .filter((l) => !b || l.item.nome.toLowerCase().includes(b))
      .filter((l) => !cat || (cat === '-' ? !l.item.categoriaId : l.item.categoriaId === cat))
      .filter((l) => filtro === 'todos' || (filtro === 'ok' ? !l.situacoes.length : l.situacoes.includes(filtro)))
      .sort((a, b) => ordem === 'valor' ? (b.valor ?? -1) - (a.valor ?? -1)
        : ordem === 'cobertura' ? (a.cobertura ?? Infinity) - (b.cobertura ?? Infinity)
        : a.item.nome.localeCompare(b.item.nome))
  }, [linhas, busca, cat, filtro, ordem])

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!data || !linhas) return null
  const t = totaisSaldo(linhas)
  const tv = totaisSaldo(visiveis)

  return (
    <div className="est">
      <PageHead title="Saldo de estoque" sub="Quanto tem de cada insumo, quanto vale a preço de custo e para quantos dias dá, pelo consumo das últimas 4 semanas." />
      <div className="grid g4">
        <Stat label="Valor do estoque (a custo)" value={money(t.valor)} tone="hero" hint={t.itensSemValor ? `${t.itensComValor} itens somados · ${t.itensSemValor} sem valor (sem custo ou saldo negativo)` : `${t.itensComValor} itens`} />
        <Stat label="Abaixo do mínimo" value={t.abaixo} tone={t.abaixo ? 'warn' : undefined} hint="saldo menor que o mínimo cadastrado" />
        <Stat label="Saldo negativo" value={t.negativos} tone={t.negativos ? 'bad' : undefined} hint="saiu mais do que entrou: falta lançar compra ou contar" />
        <Stat label="Sem custo" value={t.semCusto} tone={t.semCusto ? 'warn' : undefined} hint="sem custo não dá para saber o valor" />
      </div>
      {t.negativos > 0 && (
        <Notice>
          {t.negativos} insumo(s) estão com saldo negativo. Isso acontece quando a venda baixa o estoque pela ficha, mas a compra não foi lançada (ou o estoque inicial nunca foi contado). Faça uma <a href="#/estoque/contagem">contagem</a> para acertar.
        </Notice>
      )}
      <Card>
        <div className="est-filtros">
          <label className="field"><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do insumo" /></label>
          <label className="field"><span>Categoria</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Todas</option>
              {data.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              <option value="-">Sem categoria</option>
            </select>
          </label>
          <label className="field"><span>Situação</span>
            <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
              {FILTROS.map((f) => <option key={f.id} value={f.id}>{f.t}</option>)}
            </select>
          </label>
          <label className="field"><span>Parado depois de</span>
            <select value={parado} onChange={(e) => setParado(Number(e.target.value))}>
              {[15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} dias sem movimento</option>)}
            </select>
          </label>
          <label className="field"><span>Ordenar por</span>
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)}>
              <option value="nome">Nome</option>
              <option value="valor">Maior valor</option>
              <option value="cobertura">Acaba primeiro</option>
            </select>
          </label>
        </div>
        <p className="est-legenda">{visiveis.length} de {linhas.length} insumos · valor dos mostrados: {money(tv.valor)}{tv.itensSemValor ? ` (+ ${tv.itensSemValor} sem valor)` : ''}</p>
        {!visiveis.length ? <Empty>Nenhum insumo com esses filtros.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead>
                <tr><th>Insumo</th><th className="r">Saldo</th><th className="r">Mínimo</th><th className="r">Valor a custo</th><th className="r">Dá para</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.item.id}>
                    <td data-r="Insumo"><b>{l.item.nome}</b><span className="est-sub">{l.item.categoria ?? 'Sem categoria'}{l.ultimoMov ? ` · último movimento ${dateBR(l.ultimoMov.slice(0, 10))}` : ''}</span></td>
                    <td className="r" data-r="Saldo">{qtdCompra(l.item.saldo, l.item)}</td>
                    <td className="r" data-r="Mínimo">{l.item.minimo ? qtdCompra(l.item.minimo, l.item) : '—'}</td>
                    <td className="r" data-r="Valor">{money(l.valor)}</td>
                    <td className="r" data-r="Dá para" title={l.consumoDia > 0 ? `consumo médio: ${qtdUso(l.consumoDia, l.item.unidadeUso)} por dia` : 'sem consumo nas últimas 4 semanas'}>
                      {l.cobertura == null ? (l.consumoDia > 0 ? '—' : 'sem consumo') : dias(l.cobertura)}
                    </td>
                    <td data-r="Situação"><Situacoes s={l.situacoes} diasParado={l.diasParado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="est-legenda">
          Saldo e mínimo na unidade de compra. “Dá para” = saldo ÷ consumo médio por dia das últimas 4 semanas (baixas pelas fichas técnicas das vendas + perdas registradas). Sem fator de conversão ou sem custo, o valor fica “—”.
        </p>
        <Source>{data.fontes.join(', ')}</Source>
      </Card>
    </div>
  )
}
