import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { dateBR, money, percent } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { custoPorUso, expandirFicha, lerReais, simularNovoCusto } from './calculo'
import { textoConversao } from './conversao'
import InsumoForm from './InsumoForm'
import type { Insumo } from './tipos'
import { AvisoEstimativa, custoUnit, qtd, useBaseCmv, type Indice } from './ui'

export default function Insumos() {
  const { data, error, loading, idx, reload } = useBaseCmv()
  const { role } = useAuth()
  const podeEditar = role !== 'operador'
  const [editando, setEditando] = useState<string | null>(null) // id do insumo ou 'novo'
  const [inativos, setInativos] = useState(false)
  const [busca, setBusca] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [soPend, setSoPend] = useState(false)

  // Quantos produtos ativos usam cada insumo (direto ou dentro de um preparo)
  const uso = useMemo(() => {
    const m = new Map<string, number>()
    if (!idx) return m
    for (const p of idx.base.produtos) {
      if (!p.ativo || !idx.porProduto.has(p.id)) continue
      for (const it of expandirFicha(p.id, idx.porProduto).itens) m.set(it.insumoId, (m.get(it.insumoId) ?? 0) + 1)
    }
    return m
  }, [idx])

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null

  const ativos = idx.base.insumos.filter((i) => i.ativo)
  const semCusto = ativos.filter((i) => i.custo == null)
  const estim = ativos.filter((i) => i.custo != null && i.estimativa)
  const semFonte = ativos.filter((i) => i.custo != null && !i.fonteCusto)
  const q = busca.trim().toLowerCase()
  const lista = (inativos ? idx.base.insumos : ativos)
    .filter((i) => !q || i.nome.toLowerCase().includes(q) || (i.categoria ?? '').toLowerCase().includes(q))
    .filter((i) => !soPend || i.custo == null || i.estimativa)
    .sort((a, b) => (uso.get(b.id) ?? 0) - (uso.get(a.id) ?? 0) || a.nome.localeCompare(b.nome))
  const escolhido = sel ? idx.insumos.get(sel) : undefined

  return (
    <div className="cmv">
      <PageHead
        title="Insumos"
        sub={`Custo de cada ingrediente e embalagem, de onde veio o preço e quais produtos ele afeta. Toque num insumo para simular uma mudança de preço (só simulação, nada é gravado).${podeEditar ? ' Use “Editar” para corrigir o cadastro (unidades, conversão, mínimo).' : ''}`}
        actions={podeEditar && editando !== 'novo' && <button className="btn" onClick={() => { setEditando('novo'); setSel(null) }}>Novo insumo</button>}
      />
      <div className="grid g4">
        <Stat label="Insumos ativos" value={ativos.length} />
        <Stat label="Sem custo" value={semCusto.length} hint="deixam o CMV incompleto" tone={semCusto.length ? 'bad' : 'good'} />
        <Stat label="Preço estimado" value={estim.length} hint="último preço marcado como estimativa" tone={estim.length ? 'warn' : undefined} />
        <Stat label="Sem registro de origem" value={semFonte.length} hint="tem custo, mas não há nota/recibo no histórico" />
      </div>
      {!idx.base.historicoLido && <Notice>Seu acesso não lê o histórico de preços: origem e estimativas não aparecem.</Notice>}
      {editando && podeEditar && (
        <InsumoForm insumoId={editando === 'novo' ? null : editando} insumos={idx.base.insumos}
          onFim={(id) => { setEditando(null); if (id) reload() }} />
      )}
      {escolhido && <Simulacao idx={idx} insumo={escolhido} onFechar={() => setSel(null)} />}
      <Card>
        <div className="cmv-filtros">
          <label className="field"><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou categoria" /></label>
          <label className="cmv-check"><input type="checkbox" checked={soPend} onChange={(e) => setSoPend(e.target.checked)} /> Só sem custo ou estimados</label>
          <label className="cmv-check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Mostrar inativos</label>
        </div>
        {!lista.length ? <Empty>Nenhum insumo com esse filtro.</Empty> : (
          <div className="scroll">
            <table className="cmv-tabela">
              <thead><tr><th>Insumo</th><th>Conversão</th><th className="r">Custo de uso</th><th className="r">Custo de compra</th><th>Atualizado</th><th className="r">Usado em</th>{podeEditar && <th></th>}</tr></thead>
              <tbody>
                {lista.map((i) => (
                  <tr key={i.id} className={sel === i.id ? 'cmv-sel' : ''}>
                    <td>
                      <button className="cmv-link" onClick={() => setSel(i.id)}>{i.nome}</button>
                      <small className="cmv-sub">{i.categoria ?? 'Sem categoria'}{!i.ativo && ' · inativo'}</small>
                    </td>
                    <td className="cmv-nowrap">{textoConversao(i.unidadeCompra, i.unidadeUso, i.fator) ?? <Badge tone="red">sem conversão</Badge>}</td>
                    <td className="r">{i.custo == null ? <Badge tone="red">sem custo</Badge> : custoUnit(i)}{i.estimativa && i.custo != null && <> <AvisoEstimativa /></>}</td>
                    <td className="r">{i.custo != null && i.fator ? `${money(i.custo * i.fator)}/${i.unidadeCompra ?? '?'}` : '—'}</td>
                    <td>{dateBR(i.atualizadoEm)}<small className="cmv-sub" title={i.fonteCusto ?? undefined}>{i.atualizadoOrigem === 'historico' ? resumoFonte(i.fonteCusto) : i.atualizadoOrigem === 'cadastro' ? 'cadastro alterado (sem nota no histórico)' : ''}</small></td>
                    <td className="r">{uso.get(i.id) ?? 0} produto(s)</td>
                    {podeEditar && <td className="r"><button className="btn ghost cmv-mini" onClick={() => { setEditando(i.id); setSel(null) }} aria-label={`Editar ${i.nome}`}>Editar</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Source>insumos, historico_precos (último registro de cada insumo), fichas_tecnicas</Source>
      </Card>
      {!podeEditar && <Notice tone="info">Só gestores alteram o cadastro dos insumos.</Notice>}
    </div>
  )
}

function resumoFonte(f: string | null) {
  if (!f) return 'sem origem registrada'
  return f.length > 48 ? `${f.slice(0, 46)}…` : f
}

function Simulacao({ idx, insumo, onFechar }: { idx: Indice; insumo: Insumo; onFechar: () => void }) {
  const precoCompraAtual = insumo.custo != null && insumo.fator ? insumo.custo * insumo.fator : null
  const [txt, setTxt] = useState(precoCompraAtual != null ? precoCompraAtual.toFixed(2).replace('.', ',') : '')
  const novoCompra = lerReais(txt)
  const novoUso = novoCompra != null && Number.isFinite(novoCompra) && novoCompra > 0 ? custoPorUso(novoCompra, insumo.fator) : null
  const impacto = useMemo(() => simularNovoCusto(insumo.id, novoUso, idx.base.produtos.filter((p) => p.ativo), idx.porProduto, idx.insumos), [insumo.id, novoUso, idx])
  const variacao = precoCompraAtual && novoCompra ? novoCompra / precoCompraAtual - 1 : null

  return (
    <Card title={`Simular preço: ${insumo.nome}`} sub="Só simulação. Para mudar o custo de verdade, registre a nota de compra." right={<button className="btn ghost cmv-mini" onClick={onFechar}>Fechar</button>}>
      <div className="cmv-add">
        <label className="field"><span>Novo preço por {insumo.unidadeCompra ?? 'unidade de compra'} (R$)</span><input inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
        <div className="cmv-dl-mini">
          <span>Conversão: {textoConversao(insumo.unidadeCompra, insumo.unidadeUso, insumo.fator) ?? 'não cadastrada'}</span>
          <span>Atual: {precoCompraAtual != null ? `${money(precoCompraAtual)}/${insumo.unidadeCompra}` : 'sem custo'}{insumo.estimativa && <> <AvisoEstimativa /></>}</span>
          <span>Novo custo de uso: {novoUso != null ? custoUnit({ custo: novoUso, unidadeUso: insumo.unidadeUso }) : '—'}{variacao != null && ` (${variacao >= 0 ? '+' : ''}${percent(variacao)})`}</span>
        </div>
      </div>
      {!insumo.fator && <Notice tone="red">Este insumo não tem fator de conversão (quantas {insumo.unidadeUso} vêm em 1 {insumo.unidadeCompra ?? 'unidade de compra'}): não dá para simular.</Notice>}
      {!impacto.length ? <Empty>Nenhum produto ativo usa este insumo.</Empty> : (
        <div className="scroll">
          <table className="cmv-tabela">
            <thead><tr><th>Produto</th><th className="r">Usa</th><th className="r">CMV hoje</th><th className="r">CMV simulado</th><th className="r">Diferença</th><th className="r">% do preço</th></tr></thead>
            <tbody>
              {impacto.map((x) => (
                <tr key={x.produto.id}>
                  <td><Link to={`/cmv/fichas/${x.produto.id}`}>{x.produto.nome}</Link>{!x.completo && <small className="cmv-sub">ficha com outros custos faltando (valores são piso)</small>}</td>
                  <td className="r">{qtd(x.quantidade, insumo.unidadeUso)}</td>
                  <td className="r">{money(x.cmvAntes)}</td>
                  <td className="r">{money(x.cmvDepois)}</td>
                  <td className={`r ${x.diferenca != null && x.diferenca > 0 ? 'cmv-alto' : ''}`}>{x.diferenca == null ? '—' : `${x.diferenca >= 0 ? '+' : ''}${money(x.diferenca)}`}</td>
                  <td className="r">{percent(x.pctAntes)} → {percent(x.pctDepois)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
