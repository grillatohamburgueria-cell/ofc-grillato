import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { dateBR, money, percent } from '../../lib/format'
import { cmvPct, cmvProduto, type ResultadoCmv } from './calculo'
import { StatusBadge, useBaseCmv } from './ui'

type Filtro = 'todos' | 'problema' | 'sem_ficha' | 'estimado'

const TIPOS = ['Lanche', 'Combo', 'Porção', 'Bebida', 'Adicional'] as const
type TipoProduto = (typeof TIPOS)[number]
type TipoF = 'todos' | TipoProduto
const PLURAL: Record<TipoProduto, string> = { Lanche: 'Lanches', Combo: 'Combos', Porção: 'Porções', Bebida: 'Bebidas', Adicional: 'Adicionais' }

/** Classifica o produto pelo nome (o cadastro vem sem categoria). */
export function tipoDe(nome: string): TipoProduto {
  const n = (nome ?? '').toLowerCase()
  if (n.startsWith('combo')) return 'Combo'
  if (n.includes('batata')) return 'Porção'
  if (/grillato|chicken power|smash/.test(n)) return 'Lanche'
  if (/refri|coca|á?gua|agua|suco|guaran/.test(n)) return 'Bebida'
  return 'Adicional'
}

export function CmvValor({ r }: { r: ResultadoCmv }) {
  if (r.cmv == null) return <span className="cmv-mute">—</span>
  if (!r.completo) return <span title={`Faltam custos de ${r.itensSemCusto} ingrediente(s): o CMV real é maior`}>≥ {money(r.cmv)}</span>
  return <span>{money(r.cmv)}{r.itensEstimados > 0 && <sup className="cmv-estim" title="Inclui custo estimado">est.</sup>}</span>
}

export default function Fichas() {
  const { data, error, loading, idx } = useBaseCmv()
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [tipo, setTipo] = useState<TipoF>('todos')
  const [inativos, setInativos] = useState(false)

  const linhas = useMemo(() => {
    if (!idx) return []
    return idx.base.produtos
      .filter((p) => inativos || p.ativo)
      .map((p) => {
        const r = cmvProduto(p.id, idx.porProduto, idx.insumos)
        return { p, r, pct: r.completo ? cmvPct(r.cmv, p.precoVenda) : null, versao: idx.versao.get(p.id), desat: idx.base.desatualizadas.has(p.id) }
      })
  }, [idx, inativos])

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null

  const meta = idx.base.premissas.meta_cmv ?? null
  const cont = {
    total: linhas.length,
    ok: linhas.filter((l) => l.r.status === 'confiavel').length,
    estimado: linhas.filter((l) => l.r.status === 'estimado').length,
    incompleto: linhas.filter((l) => ['incompleto', 'sem_custo', 'ciclo'].includes(l.r.status)).length,
    semFicha: linhas.filter((l) => l.r.status === 'sem_ficha').length,
  }
  const q = busca.trim().toLowerCase()
  const porTipo = (nome: string) => (tipo === 'todos' ? true : tipoDe(nome) === tipo)
  const contTipo = TIPOS.map((t) => ({ t, n: linhas.filter((l) => tipoDe(l.p.nome) === t).length })).filter((x) => x.n)
  const visiveis = linhas
    .filter((l) => !q || l.p.nome.toLowerCase().includes(q) || (l.p.categoria ?? '').toLowerCase().includes(q))
    .filter((l) => filtro === 'todos' || (filtro === 'sem_ficha' ? l.r.status === 'sem_ficha' : filtro === 'estimado' ? l.r.itensEstimados > 0 : l.r.status !== 'confiavel'))
    .filter((l) => porTipo(l.p.nome))
    .sort((a, b) => TIPOS.indexOf(tipoDe(a.p.nome)) - TIPOS.indexOf(tipoDe(b.p.nome)) || a.p.nome.localeCompare(b.p.nome))

  return (
    <div className="cmv">
      <PageHead title="Fichas técnicas" sub="Quanto custa, em ingredientes, cada item do cardápio. O CMV só é reconhecido pelo que a ficha consome em cada venda; compra de mercadoria não é CMV." />
      <div className="grid g4">
        <Stat label="Custo completo" value={`${cont.ok} de ${cont.total}`} hint="todos os ingredientes com custo real" tone="good" />
        <Stat label="Com custo estimado" value={cont.estimado} hint="algum preço é estimativa, não nota" tone={cont.estimado ? 'warn' : undefined} />
        <Stat label="Custo incompleto" value={cont.incompleto} hint="ingrediente sem custo: o CMV real é maior" tone={cont.incompleto ? 'warn' : undefined} />
        <Stat label="Sem ficha técnica" value={cont.semFicha} hint="não há como saber o CMV" tone={cont.semFicha ? 'bad' : undefined} />
      </div>
      {!idx.base.historicoLido && <Notice>Seu acesso não lê o histórico de preços, então não dá para dizer quais custos são estimativa. Peça a um gestor para conferir.</Notice>}

      <Card>
        <div className="cmv-filtros">
          <label className="field"><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou categoria" /></label>
          <label className="field"><span>Mostrar</span>
            <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
              <option value="todos">Todos</option>
              <option value="problema">Só com pendência</option>
              <option value="estimado">Com custo estimado</option>
              <option value="sem_ficha">Sem ficha técnica</option>
            </select>
          </label>
          <label className="field"><span>Tipo</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoF)}>
              <option value="todos">Todos os tipos</option>
              {contTipo.map(({ t, n }) => <option key={t} value={t}>{PLURAL[t]} ({n})</option>)}
            </select>
          </label>
          <label className="cmv-check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Incluir inativos</label>
        </div>
        {!visiveis.length ? <Empty>Nenhum produto com esse filtro.</Empty> : (
          <div className="scroll">
            <table className="cmv-tabela">
              <thead>
                <tr><th>Produto</th><th className="r">Preço</th><th className="r">CMV/un</th><th className="r">% do preço</th><th>Cobertura</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {visiveis.map(({ p, r, pct, versao, desat }) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/cmv/fichas/${p.id}`}><b>{p.nome}</b></Link>
                      <small className="cmv-sub">{p.categoria ?? tipoDe(p.nome)}{!p.ativo && ' · inativo'}{versao ? ` · versão ${versao.numero} de ${dateBR(versao.publicadaEm)}` : r.status !== 'sem_ficha' ? ' · nunca publicada' : ''}</small>
                    </td>
                    <td className="r">{money(p.precoVenda)}</td>
                    <td className="r"><CmvValor r={r} /></td>
                    <td className={`r ${pct != null && meta != null && pct > meta ? 'cmv-alto' : ''}`}>{pct == null ? (r.cmv != null ? <span className="cmv-mute" title="Incompleto: a porcentagem real é maior">≥ {percent(cmvPct(r.cmv, p.precoVenda))}</span> : '—') : percent(pct)}</td>
                    <td>{r.cobertura == null ? '—' : <span title="Ingredientes com custo conhecido">{r.itens - r.itensSemCusto}/{r.itens}</span>}</td>
                    <td><StatusBadge s={r.status} />{desat && <small className="cmv-sub">ficha mudou depois da última versão</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="cmv-legenda">“≥” = faltam custos de algum ingrediente, então o valor real é maior. “est.” = inclui preço estimado (não veio de nota). {meta != null && <>Em vermelho: acima da meta de CMV do plano ({percent(meta)}).</>}</p>
        <Source>{idx.base.fontes.join(', ')}. CMV = soma de quantidade × custo por unidade de cada ingrediente, desmontando molhos e componentes.</Source>
      </Card>
    </div>
  )
}
