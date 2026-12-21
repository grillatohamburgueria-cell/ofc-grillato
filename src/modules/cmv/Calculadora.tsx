import { useMemo, useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { money, percent } from '../../lib/format'
import { agruparFichas, cmvProduto, lerPct, margemDoPreco, precoParaMargem, sobraEmReais, somaOuNull, type CustosCanal, type ResultadoCmv } from './calculo'
import { CmvValor } from './Fichas'
import type { LinhaFicha, Premissas } from './tipos'
import { AvisoEstimativa, qtd, StatusBadge, useBaseCmv, type Indice } from './ui'

type CanalId = 'direto' | 'ifood'

/** Opções de taxa vindas do plano (plano_premissas). Nada é inventado: sem a premissa, a opção fica indisponível. */
function opcoesTaxa(canal: CanalId, pr: Premissas) {
  const v = (k: string) => (k in pr ? pr[k] : null)
  if (canal === 'direto') {
    return [
      { id: 'cartao', rotulo: 'Taxa de cartão', chave: 'taxa_cartao_direto', valor: v('taxa_cartao_direto') },
      { id: 'media', rotulo: 'Média Pix e cartão', chave: 'taxa_direto', valor: v('taxa_direto') },
    ]
  }
  return [
    { id: 'total', rotulo: 'Taxa total do plano', chave: 'taxa_ifood', valor: v('taxa_ifood') },
    { id: 'partes', rotulo: 'Comissão + taxa online', chave: 'comissao_ifood + taxa_online_ifood', valor: somaOuNull(v('comissao_ifood'), v('taxa_online_ifood')) },
  ]
}

type Conf = { taxaOpcao: string; taxaManual: string; impostos: boolean; promocoes: boolean; anuncios: boolean; embalagem: boolean; cupom: string; margem: string }

function confInicial(canal: CanalId, pr: Premissas): Conf {
  const ops = opcoesTaxa(canal, pr).filter((o) => o.valor != null)
  // Começa pela taxa mais alta disponível (conta conservadora); o usuário pode trocar.
  const maior = ops.sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0))[0]
  const meta = pr[canal === 'direto' ? 'meta_mc_direto' : 'meta_mc_ifood']
  return { taxaOpcao: maior?.id ?? 'manual', taxaManual: '', impostos: true, promocoes: false, anuncios: false, embalagem: false, cupom: '', margem: meta != null ? String(+(meta * 100).toFixed(2)).replace('.', ',') : '' }
}

function custosDoCanal(canal: CanalId, c: Conf, pr: Premissas): { custos: CustosCanal; faltando: string[] } {
  const faltando: string[] = []
  const ops = opcoesTaxa(canal, pr)
  let taxas: number | null = c.taxaOpcao === 'manual' ? lerPct(c.taxaManual) : ops.find((o) => o.id === c.taxaOpcao)?.valor ?? null
  if (taxas == null) faltando.push('taxa do canal')
  const imp = c.impostos ? pr.impostos_venda ?? null : 0
  if (imp == null) faltando.push('impostos_venda')
  let desconto = lerPct(c.cupom) ?? 0
  if (canal === 'ifood' && c.promocoes) {
    if (pr.promocoes_ifood == null) faltando.push('promocoes_ifood')
    else desconto += pr.promocoes_ifood
  }
  if (canal === 'ifood' && c.anuncios && taxas != null) {
    if (pr.anuncios_ifood == null) faltando.push('anuncios_ifood')
    else taxas += pr.anuncios_ifood
  }
  const embKey = canal === 'direto' ? 'embalagem_direta' : 'embalagem_delivery'
  let extra = 0
  if (c.embalagem) {
    if (pr[embKey] == null) faltando.push(embKey)
    else extra = pr[embKey]!
  }
  return { custos: { taxas, impostos: imp, desconto, extra }, faltando }
}

export default function Calculadora() {
  const { data, error, loading, idx } = useBaseCmv()
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (!idx) return null
  return <Tela idx={idx} />
}

function Tela({ idx }: { idx: Indice }) {
  const pr = idx.base.premissas
  const [modo, setModo] = useState<'produto' | 'livre'>('produto')
  const comFicha = idx.base.produtos.filter((p) => p.ativo && idx.porProduto.has(p.id)).sort((a, b) => a.nome.localeCompare(b.nome))
  const [produtoId, setProdutoId] = useState(comFicha[0]?.id ?? '')
  const [livre, setLivre] = useState<{ chave: string; insumoId: string; quantidade: number }[]>([])
  const [confs, setConfs] = useState<Record<CanalId, Conf>>(() => ({ direto: confInicial('direto', pr), ifood: confInicial('ifood', pr) }))

  const r: ResultadoCmv = useMemo(() => {
    if (modo === 'produto') return cmvProduto(produtoId, idx.porProduto, idx.insumos)
    const fichas: LinhaFicha[] = livre.filter((l) => l.quantidade > 0).map((l) => ({ id: l.chave, produtoId: '__livre', insumoId: l.insumoId, componenteId: null, quantidade: l.quantidade }))
    return cmvProduto('__livre', agruparFichas(fichas), idx.insumos)
  }, [modo, produtoId, livre, idx])
  const produto = modo === 'produto' ? idx.produtos.get(produtoId) : undefined

  return (
    <div className="cmv">
      <PageHead title="Calculadora de CMV e preço" sub="Escolha um item do cardápio ou monte uma receita para ver o custo e o preço que cada canal precisa para a margem que você quer. Os números das taxas vêm do plano; mudar aqui não altera o plano." />
      <Card>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={modo === 'produto'} onClick={() => setModo('produto')}>Item do cardápio</button>
          <button role="tab" aria-selected={modo === 'livre'} onClick={() => setModo('livre')}>Receita livre</button>
        </div>
        {modo === 'produto' ? (
          comFicha.length ? (
            <label className="field"><span>Produto</span>
              <select value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
                {comFicha.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          ) : <Empty>Nenhum produto tem ficha técnica.</Empty>
        ) : (
          <ReceitaLivre idx={idx} linhas={livre} setLinhas={setLivre} />
        )}
        <div className="cmv-resumo">
          <div><span>CMV por unidade</span><b><CmvValor r={r} /></b></div>
          {r.status !== 'confiavel' && r.status !== 'sem_ficha' && <StatusBadge s={r.status} />}
          {produto && <div><span>Preço base no cardápio</span><b>{money(produto.precoVenda)}</b></div>}
          {pr.meta_cmv != null && r.cmv != null && <div><span>Preço para a meta de CMV ({percent(pr.meta_cmv)})</span><b>{r.completo ? '' : '≥ '}{money(r.cmv / pr.meta_cmv)}</b></div>}
        </div>
        {!r.completo && r.cmv != null && <Notice>Faltam custos de {r.itensSemCusto} ingrediente(s). Os preços abaixo são um <b>piso</b>: o preço necessário de verdade é maior. Cadastre o custo em Insumos.</Notice>}
        {r.itensEstimados > 0 && <Notice>{money(r.valorEstimado)} deste CMV vêm de preço <b>estimado</b> (não de nota fiscal). Trate o resultado como estimativa.</Notice>}
      </Card>

      <div className="grid g2">
        {(['direto', 'ifood'] as CanalId[]).map((canal) => (
          <CanalCard key={canal} canal={canal} pr={pr} conf={confs[canal]} setConf={(c) => setConfs({ ...confs, [canal]: c })} r={r}
            precoAtual={produto ? (canal === 'direto' ? produto.precoDireto ?? produto.precoVenda : produto.precoIfood) : null}
            precoAtualRotulo={produto ? (canal === 'direto' ? (produto.precoDireto != null ? 'preco_direto' : 'preco_venda (sem preço direto próprio)') : produto.precoIfood != null ? 'preco_ifood' : null) : null} />
        ))}
      </div>
      <Source>fichas_tecnicas, insumos, plano_premissas, produtos. Preço = (CMV + extras) ÷ (1 − taxas − impostos − descontos − margem). Margem de contribuição = o que sobra do preço depois do CMV, taxas, impostos e descontos.</Source>
    </div>
  )
}

function ReceitaLivre({ idx, linhas, setLinhas }: { idx: Indice; linhas: { chave: string; insumoId: string; quantidade: number }[]; setLinhas: (l: { chave: string; insumoId: string; quantidade: number }[]) => void }) {
  const [ins, setIns] = useState('')
  const [q, setQ] = useState('')
  const opcoes = idx.base.insumos.filter((i) => i.ativo).sort((a, b) => a.nome.localeCompare(b.nome))
  const add = () => {
    const n = Number(q.replace(',', '.'))
    if (!ins || !(n > 0)) return
    setLinhas([...linhas, { chave: `l${Date.now()}`, insumoId: ins, quantidade: n }])
    setIns(''); setQ('')
  }
  return (
    <div>
      {linhas.length > 0 && (
        <ul className="cmv-livre">
          {linhas.map((l) => {
            const i = idx.insumos.get(l.insumoId)
            return (
              <li key={l.chave}>
                <span>{i?.nome} — {qtd(l.quantidade, i?.unidadeUso)}{i?.custo == null ? <em className="cmv-alto"> sem custo</em> : i.estimativa ? <> <AvisoEstimativa /></> : null}</span>
                <span>{i?.custo != null ? money(i.custo * l.quantidade) : '—'}</span>
                <button className="btn ghost cmv-mini" onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))}>Remover</button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="cmv-add">
        <label className="field"><span>Ingrediente</span>
          <select value={ins} onChange={(e) => setIns(e.target.value)}>
            <option value="">Escolha…</option>
            {opcoes.map((i) => <option key={i.id} value={i.id}>{i.nome} ({i.unidadeUso})</option>)}
          </select>
        </label>
        <label className="field"><span>Quantidade {ins && `(${idx.insumos.get(ins)?.unidadeUso})`}</span><input inputMode="decimal" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className="btn ghost" onClick={add}>Adicionar</button>
      </div>
      {!linhas.length && <p className="cmv-legenda">Monte uma receita para testar um lançamento antes de criar a ficha.</p>}
    </div>
  )
}

function CanalCard({ canal, pr, conf, setConf, r, precoAtual, precoAtualRotulo }: {
  canal: CanalId; pr: Premissas; conf: Conf; setConf: (c: Conf) => void; r: ResultadoCmv; precoAtual: number | null; precoAtualRotulo: string | null
}) {
  const ops = opcoesTaxa(canal, pr)
  const { custos, faltando } = custosDoCanal(canal, conf, pr)
  const margem = lerPct(conf.margem)
  const preco = precoParaMargem(r.cmv, margem, custos)
  const mAtual = margemDoPreco(precoAtual, r.cmv, custos)
  const sobra = sobraEmReais(precoAtual, r.cmv, custos)
  const den = custos.taxas != null && custos.impostos != null && margem != null ? 1 - custos.taxas - custos.impostos - custos.desconto - margem : null
  const set = (p: Partial<Conf>) => setConf({ ...conf, ...p })
  const piso = !r.completo
  const premissa = (k: string) => (pr[k] == null ? 'não cadastrado no plano' : percent(pr[k]))

  return (
    <Card title={canal === 'direto' ? 'Anota Aí / canal próprio' : 'iFood'} sub="Ajuste o que entra na conta">
      <div className="cmv-conf">
        <label className="field"><span>Taxa do canal</span>
          <select value={conf.taxaOpcao} onChange={(e) => set({ taxaOpcao: e.target.value })}>
            {ops.map((o) => <option key={o.id} value={o.id} disabled={o.valor == null}>{o.rotulo}: {o.valor == null ? 'não cadastrado' : percent(o.valor)}</option>)}
            <option value="manual">Digitar outra taxa</option>
          </select>
          <small className="cmv-sub">{conf.taxaOpcao === 'manual' ? 'taxa digitada por você' : `fonte: plano_premissas → ${ops.find((o) => o.id === conf.taxaOpcao)?.chave ?? ''}`}</small>
        </label>
        {conf.taxaOpcao === 'manual' && <label className="field"><span>Taxa (%)</span><input inputMode="decimal" value={conf.taxaManual} onChange={(e) => set({ taxaManual: e.target.value })} placeholder="ex.: 15,2" /></label>}
        <label className="cmv-check"><input type="checkbox" checked={conf.impostos} onChange={(e) => set({ impostos: e.target.checked })} /> Impostos sobre a venda ({premissa('impostos_venda')})</label>
        {canal === 'ifood' && <>
          <label className="cmv-check"><input type="checkbox" checked={conf.promocoes} onChange={(e) => set({ promocoes: e.target.checked })} /> Promoções custeadas pela loja ({premissa('promocoes_ifood')})</label>
          <label className="cmv-check"><input type="checkbox" checked={conf.anuncios} onChange={(e) => set({ anuncios: e.target.checked })} /> Anúncios ({premissa('anuncios_ifood')})</label>
        </>}
        <label className="cmv-check"><input type="checkbox" checked={conf.embalagem} onChange={(e) => set({ embalagem: e.target.checked })} /> Embalagem por pedido ({pr[canal === 'direto' ? 'embalagem_direta' : 'embalagem_delivery'] == null ? 'não cadastrado' : money(pr[canal === 'direto' ? 'embalagem_direta' : 'embalagem_delivery'])}) <small className="cmv-sub">deixe desligado se a ficha já tem a embalagem</small></label>
        <div className="cmv-duas">
          <label className="field"><span>Cupom/desconto médio (%)</span><input inputMode="decimal" value={conf.cupom} onChange={(e) => set({ cupom: e.target.value })} placeholder="0" /></label>
          <label className="field"><span>Margem desejada (%)</span><input inputMode="decimal" value={conf.margem} onChange={(e) => set({ margem: e.target.value })} placeholder="ex.: 50" /></label>
        </div>
        <small className="cmv-sub">Margem desejada começa pela meta do plano ({canal === 'direto' ? 'meta_mc_direto' : 'meta_mc_ifood'}: {premissa(canal === 'direto' ? 'meta_mc_direto' : 'meta_mc_ifood')}).</small>
      </div>
      <div className="cmv-saida">
        {faltando.length > 0 && <Notice tone="red">Falta no plano: {faltando.join(', ')}. Cadastre em plano_premissas ou digite a taxa. Sem isso não há como calcular.</Notice>}
        {margem == null && <Notice>Informe a margem desejada.</Notice>}
        {den != null && den <= 0 && <Notice tone="red">Taxas + impostos + descontos + margem passam de 100%: não existe preço que feche essa conta.</Notice>}
        <div className="cmv-preco">
          <span>Preço necessário</span>
          <b>{preco == null ? '—' : `${piso ? '≥ ' : ''}${money(preco)}`}</b>
          {preco != null && piso && <small>piso: faltam custos na ficha</small>}
        </div>
        <dl className="cmv-dl">
          <dt>Preço atual</dt><dd>{precoAtual == null ? (precoAtualRotulo === null && canal === 'ifood' ? 'sem preço iFood cadastrado' : '—') : money(precoAtual)}{precoAtualRotulo && precoAtual != null && <small className="cmv-sub">{precoAtualRotulo}</small>}</dd>
          <dt>Margem no preço atual</dt><dd className={mAtual != null && margem != null && mAtual < margem ? 'cmv-alto' : ''}>{mAtual == null ? '—' : `${piso ? '≤ ' : ''}${percent(mAtual)} (${piso ? '≤ ' : ''}${money(sobra)} por unidade)`}</dd>
          <dt>Descontado do preço</dt><dd>{custos.taxas == null || custos.impostos == null ? '—' : `${percent(custos.taxas + custos.impostos + custos.desconto)}${custos.extra ? ` + ${money(custos.extra)}` : ''}`}</dd>
        </dl>
      </div>
    </Card>
  )
}
