import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { dateBR, money, percent } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { salvarFicha, type LinhaEditada } from './api'
import { agruparFichas, cmvPct, cmvProduto, temCusto } from './calculo'
import { textoConversao } from './conversao'
import { CmvValor } from './Fichas'
import type { LinhaFicha } from './tipos'
import { AvisoEstimativa, custoUnit, qtd, StatusBadge, useBaseCmv, type Indice } from './ui'

type Edit = LinhaEditada & { chave: string }

export default function FichaDetalhe() {
  const { id = '' } = useParams()
  const { data, error, loading, idx, reload } = useBaseCmv()
  const { role } = useAuth()
  const [edit, setEdit] = useState<Edit[] | null>(null)

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  const p = idx.produtos.get(id)
  if (!p) return <Empty>Produto não encontrado. <Link to="/cmv/fichas">Voltar às fichas</Link></Empty>

  const originais = idx.porProduto.get(id) ?? []
  const r = cmvProduto(id, idx.porProduto, idx.insumos)
  const versao = idx.versao.get(id)
  const podeEditar = role !== 'operador'

  return (
    <div className="cmv">
      <PageHead
        title={p.nome}
        sub={<>{p.categoria ?? 'Sem categoria'} · <Link to="/cmv/fichas">todas as fichas</Link></>}
        actions={!edit && podeEditar && (
          <button className="btn" onClick={() => setEdit(originais.map((l) => ({ chave: l.id, id: l.id, insumoId: l.insumoId, componenteId: l.componenteId, quantidade: l.quantidade })))}>
            {originais.length ? 'Editar ficha' : 'Criar ficha'}
          </button>
        )}
      />
      <div className="grid g4">
        <Stat label="CMV por unidade" value={<CmvValor r={r} />} hint={r.status === 'sem_ficha' ? 'sem ficha técnica' : r.completo ? (r.itensEstimados ? `inclui ${money(r.valorEstimado)} estimado` : 'todos os custos conhecidos') : `faltam custos de ${r.itensSemCusto} ingrediente(s)`} tone={r.completo && !r.itensEstimados ? 'hero' : 'warn'} />
        <Stat label="Preço de venda" value={money(p.precoVenda)} hint={`Direto ${money(p.precoDireto)} · iFood ${money(p.precoIfood)}`} />
        <Stat label="CMV % do preço" value={r.completo ? percent(cmvPct(r.cmv, p.precoVenda)) : r.cmv != null ? `≥ ${percent(cmvPct(r.cmv, p.precoVenda))}` : '—'} hint={idx.base.premissas.meta_cmv != null ? `meta do plano: ${percent(idx.base.premissas.meta_cmv)}` : 'sem meta de CMV no plano'} />
        <Stat label="Versão publicada" value={versao ? `nº ${versao.numero}` : '—'} hint={versao ? `${dateBR(versao.publicadaEm)}${versao.motivo ? ` · ${versao.motivo}` : ''}` : 'nunca publicada'} />
      </div>
      <div><StatusBadge s={r.status} /> {idx.base.desatualizadas.has(id) && <Badge tone="warn">ficha mudou depois da última versão</Badge>}</div>

      {edit ? (
        <Editor idx={idx} produtoId={id} originais={originais} linhas={edit} setLinhas={setEdit} onFim={(salvou) => { setEdit(null); if (salvou) reload() }} />
      ) : (
        <Card title="Ingredientes" sub="Quantidade por 1 unidade vendida">
          {!originais.length ? <Empty>Este produto não tem ficha técnica. Sem ela, o CMV dele é desconhecido.{podeEditar && ' Use “Criar ficha”.'}</Empty> : <TabelaLinhas idx={idx} linhas={originais} />}
          <Source>fichas_tecnicas, insumos{idx.base.historicoLido ? ', historico_precos' : ''}, recipe_versions</Source>
        </Card>
      )}
      {!podeEditar && <Notice tone="info">Só gestores editam fichas técnicas.</Notice>}
    </div>
  )
}

function custoDaLinha(idx: Indice, l: Pick<LinhaFicha, 'insumoId' | 'componenteId' | 'quantidade'>, porProduto = idx.porProduto) {
  if (l.insumoId) {
    const i = idx.insumos.get(l.insumoId)
    return { nome: i?.nome ?? 'Insumo removido', conv: i ? textoConversao(i.unidadeCompra, i.unidadeUso, i.fator) ?? 'sem conversão cadastrada' : null, unidade: i?.unidadeUso ?? '', unit: custoUnit(i), custo: temCusto(i) ? l.quantidade * i.custo! : null, estimativa: !!i?.estimativa && temCusto(i), completo: temCusto(i) }
  }
  const c = l.componenteId ? idx.produtos.get(l.componenteId) : undefined
  const rc = l.componenteId ? cmvProduto(l.componenteId, porProduto, idx.insumos) : null
  return {
    nome: c?.nome ?? 'Produto removido', conv: null as string | null, unidade: 'porção', componenteId: l.componenteId,
    unit: rc?.cmv != null ? `${rc.completo ? '' : '≥ '}${money(rc.cmv)}/porção` : '—',
    custo: rc?.cmv != null ? l.quantidade * rc.cmv : null, estimativa: (rc?.itensEstimados ?? 0) > 0, completo: !!rc?.completo,
  }
}

function TabelaLinhas({ idx, linhas }: { idx: Indice; linhas: LinhaFicha[] }) {
  const ls = linhas.map((l) => ({ l, c: custoDaLinha(idx, l) })).sort((a, b) => (b.c.custo ?? -1) - (a.c.custo ?? -1))
  return (
    <div className="scroll">
      <table className="cmv-tabela">
        <thead><tr><th>Ingrediente</th><th className="r">Quantidade</th><th className="r">Custo unitário</th><th className="r">Custo na ficha</th></tr></thead>
        <tbody>
          {ls.map(({ l, c }) => (
            <tr key={l.id}>
              <td>{l.componenteId ? <Link to={`/cmv/fichas/${l.componenteId}`}>{c.nome}</Link> : c.nome}{l.componenteId ? <small className="cmv-sub">preparo da casa (tem ficha própria)</small> : c.conv && <small className="cmv-sub">compra: {c.conv}</small>}</td>
              <td className="r">{qtd(l.quantidade, c.unidade)}</td>
              <td className="r">{c.unit}{c.estimativa && <> <AvisoEstimativa /></>}</td>
              <td className="r">{c.custo == null ? <Badge tone="red">sem custo</Badge> : <>{!c.completo && '≥ '}{money(c.custo)}</>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Editor({ idx, produtoId, originais, linhas, setLinhas, onFim }: {
  idx: Indice; produtoId: string; originais: LinhaFicha[]; linhas: Edit[]; setLinhas: (l: Edit[]) => void; onFim: (salvou: boolean) => void
}) {
  const [novo, setNovo] = useState('')
  const [novaQtd, setNovaQtd] = useState('')
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string>()

  // Prévia do CMV com as mudanças ainda não salvas
  const previa = useMemo(() => {
    const fichas: LinhaFicha[] = [...idx.base.fichas.filter((f) => f.produtoId !== produtoId), ...linhas.map((l) => ({ id: l.chave, produtoId, insumoId: l.insumoId, componenteId: l.componenteId, quantidade: l.quantidade || 0 }))]
    return cmvProduto(produtoId, agruparFichas(fichas), idx.insumos)
  }, [idx, linhas, produtoId])

  const opcoesInsumo = idx.base.insumos.filter((i) => i.ativo).sort((a, b) => (a.categoria ?? '').localeCompare(b.categoria ?? '') || a.nome.localeCompare(b.nome))
  const opcoesProduto = idx.base.produtos.filter((p) => p.id !== produtoId && idx.porProduto.has(p.id)).sort((a, b) => a.nome.localeCompare(b.nome))
  const insumoNovo = novo.startsWith('i:') ? idx.insumos.get(novo.slice(2)) : undefined
  const unidadeNovo = insumoNovo ? insumoNovo.unidadeUso : novo ? 'porção' : ''
  const convNovo = insumoNovo ? textoConversao(insumoNovo.unidadeCompra, insumoNovo.unidadeUso, insumoNovo.fator) ?? 'sem conversão cadastrada' : null

  const adicionar = () => {
    const q = Number(novaQtd.replace(',', '.'))
    if (!novo || !(q > 0)) return setErro('Escolha o ingrediente e uma quantidade maior que zero.')
    const ehInsumo = novo.startsWith('i:')
    const alvo = novo.slice(2)
    if (linhas.some((l) => (ehInsumo ? l.insumoId : l.componenteId) === alvo)) return setErro('Esse ingrediente já está na ficha: altere a quantidade dele.')
    setLinhas([...linhas, { chave: `novo-${Date.now()}`, id: null, insumoId: ehInsumo ? alvo : null, componenteId: ehInsumo ? null : alvo, quantidade: q }])
    setNovo(''); setNovaQtd(''); setErro(undefined)
  }
  const salvar = async () => {
    if (!motivo.trim()) return setErro('Escreva o motivo da mudança (fica no histórico da versão).')
    setSalvando(true); setErro(undefined)
    try {
      await salvarFicha(produtoId, originais, linhas, motivo.trim())
      onFim(true)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
      setSalvando(false)
    }
  }

  return (
    <Card title="Editar ficha" sub="Quantidades por 1 unidade vendida, na unidade de uso do ingrediente (g, ml ou un). Ao salvar, uma nova versão é publicada e vale para os próximos pedidos.">
      <div className="scroll">
        <table className="cmv-tabela">
          <thead><tr><th>Ingrediente</th><th className="r">Quantidade</th><th className="r">Custo na ficha</th><th></th></tr></thead>
          <tbody>
            {linhas.map((l) => {
              const c = custoDaLinha(idx, l)
              return (
                <tr key={l.chave}>
                  <td>{c.nome}{c.estimativa && <> <AvisoEstimativa /></>}{c.conv && <small className="cmv-sub">compra: {c.conv}</small>}</td>
                  <td className="r">
                    <span className="cmv-qtd">
                      <input type="number" inputMode="decimal" min="0" step="any" aria-label={`Quantidade de ${c.nome}`} value={Number.isNaN(l.quantidade) ? '' : l.quantidade}
                        onChange={(e) => setLinhas(linhas.map((x) => (x.chave === l.chave ? { ...x, quantidade: e.target.value === '' ? NaN : Number(e.target.value) } : x)))} />
                      <span>{c.unidade}</span>
                    </span>
                  </td>
                  <td className="r">{c.custo == null || Number.isNaN(c.custo) ? '—' : money(c.custo)}</td>
                  <td className="r"><button className="btn ghost cmv-mini" onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))} aria-label={`Remover ${c.nome}`}>Remover</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="cmv-add">
        <label className="field"><span>Adicionar ingrediente</span>
          <select value={novo} onChange={(e) => setNovo(e.target.value)}>
            <option value="">Escolha…</option>
            <optgroup label="Insumos">{opcoesInsumo.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.nome} ({i.unidadeUso}){i.custo == null ? ' · sem custo' : ''}</option>)}</optgroup>
            {opcoesProduto.length > 0 && <optgroup label="Preparos com ficha própria">{opcoesProduto.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.nome}</option>)}</optgroup>}
          </select>
        </label>
        <label className="field"><span>Quantidade {unidadeNovo && `(${unidadeNovo})`}</span><input inputMode="decimal" value={novaQtd} onChange={(e) => setNovaQtd(e.target.value)} placeholder="ex.: 90" /></label>
        <button className="btn ghost" onClick={adicionar}>Adicionar</button>
      </div>
      {convNovo && <p className="cmv-legenda">Compra deste insumo: {convNovo}. Na ficha, a quantidade vai em {unidadeNovo}.</p>}
      <p className="cmv-previa">CMV com as mudanças: <b><CmvValor r={previa} /></b>{previa.status !== 'confiavel' && previa.status !== 'sem_ficha' && <> · <StatusBadge s={previa.status} /></>}</p>
      <label className="field"><span>Motivo da mudança (obrigatório)</span><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: blend passou de 90 g para 100 g" maxLength={200} /></label>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="cmv-botoes">
        <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar e publicar versão'}</button>
        <button className="btn ghost" onClick={() => onFim(false)} disabled={salvando}>Cancelar</button>
      </div>
    </Card>
  )
}
