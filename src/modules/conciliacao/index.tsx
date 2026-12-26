import './conciliacao.css'
import { useState, type ReactNode } from 'react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import type { AppModule } from '../../app/types'
import type { Lacuna, Periodo, Repasse } from '../../domain/contratos'
import { addDays, dateBR, money, number, percent, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Bars, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { limparCache, painel, type LinhaCanal, type Painel } from './api'
import { descreverRegra } from './config'
import { agruparPorSemana, NOME_CANAL, NOME_DESTINO, periodoPreset, inicioSemana, type Cascata, type Desvio, type RepasseDetalhe, type TipoPeriodo } from './regras'

// ───────────── Período (compartilhado entre as telas) ─────────────

const KEY = 'gos-conciliacao-periodo'
type Escolha = { tipo: TipoPeriodo; inicio: string; fim: string }
const ROTULO: Record<TipoPeriodo, string> = { '7d': '7 dias', '30d': '30 dias', '90d': '90 dias', mes: 'Mês atual', mes_anterior: 'Mês anterior', livre: 'Período livre' }

function lerEscolha(): Escolha {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Escolha | null
    if (s?.tipo) return s
  } catch { /* ignore */ }
  return { tipo: '30d', ...periodoPreset('30d', today()) }
}

function usePeriodo(): [Periodo, Escolha, (e: Escolha) => void] {
  const [e, setE] = useState<Escolha>(lerEscolha)
  const set = (n: Escolha) => { setE(n); try { sessionStorage.setItem(KEY, JSON.stringify(n)) } catch { /* ignore */ } }
  const p = e.tipo === 'livre' ? { inicio: e.inicio, fim: e.fim } : periodoPreset(e.tipo, today())
  return [p, e, set]
}

function SeletorPeriodo({ escolha, onChange }: { escolha: Escolha; onChange: (e: Escolha) => void }) {
  const tipos: TipoPeriodo[] = ['7d', '30d', '90d', 'mes', 'mes_anterior', 'livre']
  return (
    <div className="conc-periodo">
      <div className="tabs" role="tablist" aria-label="Período">
        {tipos.map((t) => (
          <button key={t} role="tab" aria-selected={escolha.tipo === t} onClick={() => {
            if (t === 'livre') onChange({ ...escolha, tipo: 'livre' })
            else onChange({ tipo: t, ...periodoPreset(t, today()) })
          }}>{ROTULO[t]}</button>
        ))}
      </div>
      {escolha.tipo === 'livre' && (
        <div className="conc-livre">
          <label className="field">De<input type="date" value={escolha.inicio} max={escolha.fim} onChange={(ev) => ev.target.value && onChange({ ...escolha, inicio: ev.target.value })} /></label>
          <label className="field">Até<input type="date" value={escolha.fim} min={escolha.inicio} max={today()} onChange={(ev) => ev.target.value && onChange({ ...escolha, fim: ev.target.value })} /></label>
        </div>
      )}
    </div>
  )
}

/** Moldura comum: título, período, carregamento, aviso de importação, fonte e lacunas. */
function Tela({ titulo, sub, children }: { titulo: string; sub: ReactNode; children: (pn: Painel) => ReactNode }) {
  const [p, escolha, setEscolha] = usePeriodo()
  const hoje = today()
  const st = useAsync(() => painel(p, hoje), [p.inicio, p.fim, hoje])
  return (
    <>
      <PageHead title={titulo} sub={sub} actions={<button className="btn ghost" onClick={() => { limparCache(); st.reload() }}>Atualizar</button>} />
      <SeletorPeriodo escolha={escolha} onChange={setEscolha} />
      <p className="conc-sub">Período: <strong>{dateBR(p.inicio)}</strong> a <strong>{dateBR(p.fim)}</strong></p>
      {st.loading && !st.data ? <Loading /> : st.error ? <ErrorBox error={st.error} /> : st.data ? (
        <>
          <AvisoImportacao pn={st.data} />
          <div className="conc-corpo">{children(st.data)}</div>
          <Lacunas itens={st.data.lacunas} />
          <Source>{st.data.fontes.join(', ')}</Source>
        </>
      ) : null}
    </>
  )
}

function AvisoImportacao({ pn }: { pn: Painel }) {
  const u = pn.ultimoPedidoRegistrado
  if (u && u >= addDays(pn.hoje, -2)) return <p className="conc-sub">Último pedido registrado: {dateBR(u)}.</p>
  return (
    <Notice tone="red">
      <strong>Importação de pedidos atrasada.</strong> Último pedido registrado na tabela de pedidos: <strong>{u ? dateBR(u) : 'nenhum'}</strong>
      {pn.ultimoEvento ? <> (o Anota Aí enviou pedidos até {dateBR(pn.ultimoEvento)})</> : null}. As vendas abaixo vêm direto dos eventos do Anota Aí; o CMV e a margem só existem para os pedidos registrados.
    </Notice>
  )
}

function Lacunas({ itens }: { itens: Lacuna[] }) {
  if (!itens.length) return null
  return (
    <details className="card conc-lacunas">
      <summary><strong>O que falta para os números ficarem completos</strong> <Badge tone="warn">{itens.length} lacuna(s)</Badge></summary>
      <ul>
        {itens.map((l) => (
          <li key={l.dado}><strong>{l.dado}.</strong> {l.impacto} <span className="conc-mute">Como resolver: {l.comoResolver}</span></li>
        ))}
      </ul>
    </details>
  )
}

const fmtNull = (v: number | null, f: (x: number) => string, porque: string) =>
  v == null ? <span title={porque} className="conc-mute">— <small>({porque})</small></span> : f(v)

// ───────────── Vendas por canal ─────────────

const ETAPAS: { k: keyof Cascata; rot: string; sinal: '+' | '−' | '='; porque?: string }[] = [
  { k: 'bruto', rot: 'Faturamento bruto', sinal: '+' },
  { k: 'descontos', rot: 'Descontos', sinal: '−' },
  { k: 'taxasPlataforma', rot: 'Taxas da plataforma (estimadas)', sinal: '−', porque: 'sem premissa' },
  { k: 'frete', rot: 'Frete / entrega', sinal: '−', porque: 'não medido' },
  { k: 'cancelamentos', rot: 'Cancelamentos', sinal: '−', porque: 'não medido' },
  { k: 'liquido', rot: 'Receita líquida', sinal: '=', porque: 'faltam taxas' },
]

function TabelaCascata({ pn }: { pn: Painel }) {
  const cols: { nome: string; c: Cascata }[] = [...pn.canais.map((l) => ({ nome: NOME_CANAL[l.canal], c: l.cascata })), { nome: 'Total', c: pn.total }]
  return (
    <div className="scroll">
      <table className="conc-cascata">
        <thead><tr><th>Cascata</th>{cols.map((x) => <th key={x.nome} className="r">{x.nome}</th>)}</tr></thead>
        <tbody>
          {ETAPAS.map((e) => (
            <tr key={e.k} className={e.sinal === '=' ? 'conc-total' : ''}>
              <td>{e.sinal !== '+' && <span className="conc-mute">{e.sinal} </span>}{e.rot}</td>
              {cols.map((x) => {
                const v = x.c[e.k] as number | null
                return <td key={x.nome} className="r">{v == null ? <span className="conc-mute" title={e.porque}>—</span> : money(v)}</td>
              })}
            </tr>
          ))}
          <tr><td className="conc-mute">Taxa de serviço paga pelo cliente (fica com a plataforma)</td>{cols.map((x) => <td key={x.nome} className="r conc-mute">{money(x.c.taxasServicoCliente)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  )
}

function CartaoCanal({ l }: { l: LinhaCanal }) {
  const c = l.cascata
  if (!c.pedidos) {
    return (
      <Card title={NOME_CANAL[l.canal]} right={<Badge tone="mute">sem pedidos</Badge>}>
        <Empty>Nenhum pedido deste canal no período.</Empty>
      </Card>
    )
  }
  const max = c.bruto
  return (
    <Card title={NOME_CANAL[l.canal]} sub={`${number(c.pedidos)} pedidos · ticket médio ${money(l.ticketMedio)}`} right={<Badge tone="blue">{percent(l.participacao)}</Badge>}>
      <Bars max={max} rows={[
        { label: 'Bruto', value: c.bruto, text: money(c.bruto) },
        { label: 'Descontos', value: c.descontos, text: `− ${money(c.descontos)}`, tone: 'warn' },
        { label: 'Taxas (estim.)', value: c.taxasPlataforma ?? 0, text: c.taxasPlataforma == null ? '—' : `− ${money(c.taxasPlataforma)}`, tone: 'red' },
        { label: 'Líquido', value: c.liquido ?? 0, text: money(c.liquido), tone: 'ok' },
      ]} />
      <p className="conc-sub">Taxa efetiva: <strong>{percent(l.taxaEfetiva)}</strong> do bruto fica com descontos e taxas.</p>
    </Card>
  )
}

function SemIntegracao({ pn }: { pn: Painel }) {
  if (!pn.semIntegracao.length) return null
  return (
    <div className="grid g3">
      {pn.semIntegracao.map((c) => (
        <Card key={c} title={NOME_CANAL[c]} right={<Badge tone="mute">sem integração ainda</Badge>}>
          <Empty>Vendas deste canal ainda não chegam ao sistema. Não significa zero.</Empty>
        </Card>
      ))}
    </div>
  )
}

function TelaCanais() {
  return (
    <Tela titulo="Vendas por canal" sub="Do faturamento bruto até a receita líquida de cada canal. Faturamento não é dinheiro na conta: veja Repasses.">
      {(pn) => pn.total.pedidos === 0 ? <Empty>Nenhum pedido no período escolhido.</Empty> : (
        <>
          <div className="grid g4">
            <Stat tone="hero" label="Faturamento bruto" value={money(pn.total.bruto)} hint={`${number(pn.total.pedidos)} pedidos`} />
            <Stat label="Receita líquida (estimada)" value={money(pn.total.liquido)} hint="antes de frete e cancelamentos" />
            <Stat label="Ticket médio" value={money(pn.total.pedidos ? pn.total.bruto / pn.total.pedidos : null)} />
            <Stat label="Descontos + taxas" value={percent(pn.total.liquido == null ? null : (pn.total.bruto - pn.total.liquido) / pn.total.bruto)} hint="do bruto" tone="warn" />
          </div>
          <div className="section"><h2>Por canal</h2>
            <div className="grid g3">{pn.canais.map((l) => <CartaoCanal key={l.canal} l={l} />)}</div>
          </div>
          <div className="section"><h2>Cascata</h2><Card><TabelaCascata pn={pn} /></Card></div>
          {pn.semIntegracao.length > 0 && <div className="section"><h2>Canais sem integração</h2><SemIntegracao pn={pn} /></div>}
        </>
      )}
    </Tela>
  )
}

// ───────────── Margem e taxas ─────────────

const TOM_DESVIO: Record<Desvio['tom'], { tone: 'red' | 'ok' | 'mute' | 'blue'; txt: string }> = {
  ruim: { tone: 'red', txt: 'pior que o plano' }, bom: { tone: 'ok', txt: 'melhor que o plano' }, neutro: { tone: 'blue', txt: 'no plano' }, sem_dado: { tone: 'mute', txt: 'sem dado' },
}
const pp = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`)

function TelaMargem() {
  return (
    <Tela titulo="Margem e taxas por canal" sub="Quanto cada canal cobra de fato e quanto sobra depois do CMV, comparado com as premissas do plano.">
      {(pn) => {
        const cob = pn.margemTotal
        const desvios = pn.canais.flatMap((l) => l.cascata.pedidos ? l.desvios : [])
        return (
          <>
            <div className="grid g4">
              {pn.canais.map((l) => (
                <Stat key={l.canal} label={`Taxa efetiva ${NOME_CANAL[l.canal]}`} value={percent(l.taxaEfetiva)}
                  tone={l.desvios[0]?.tom === 'ruim' ? 'bad' : undefined} hint={`plano ${percent(l.desvios[0]?.plano ?? null)}`} />
              ))}
              <Stat label="Cobertura de CMV" value={percent(cob.cobertura)} tone={cob.cobertura != null && cob.cobertura < 0.8 ? 'warn' : undefined}
                hint={`${number(cob.comCmv)} de ${number(cob.pedidos)} pedidos com CMV confiável`} />
            </div>
            {cob.cobertura != null && cob.cobertura < 0.8 && (
              <Notice>Só {percent(cob.cobertura)} dos pedidos têm CMV confiável. A margem abaixo vale para esses pedidos e pode não representar o período inteiro.</Notice>
            )}
            <div className="section"><h2>Margem de contribuição por canal</h2>
              <Card sub="Margem = (receita líquida − CMV) ÷ faturamento bruto, só nos pedidos com CMV confiável.">
                <div className="scroll"><table>
                  <thead><tr><th>Canal</th><th className="r">Pedidos</th><th className="r">Com CMV</th><th className="r">Cobertura</th><th className="r">CMV / bruto</th><th className="r">Margem</th><th className="r">Meta</th></tr></thead>
                  <tbody>
                    {pn.canais.map((l) => {
                      const meta = l.desvios.at(-1)
                      return (
                        <tr key={l.canal}>
                          <td>{NOME_CANAL[l.canal]}</td>
                          <td className="r">{number(l.margem.pedidos)}</td>
                          <td className="r">{number(l.margem.comCmv)}</td>
                          <td className="r">{percent(l.margem.cobertura)}</td>
                          <td className="r">{fmtNull(l.margem.cmvPct, percent, 'sem CMV')}</td>
                          <td className="r"><strong>{fmtNull(l.margem.margem, percent, 'sem CMV')}</strong></td>
                          <td className="r">{percent(meta?.plano ?? null)} {meta && meta.tom !== 'sem_dado' && <Badge tone={TOM_DESVIO[meta.tom].tone}>{TOM_DESVIO[meta.tom].txt}</Badge>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table></div>
              </Card>
            </div>
            <div className="section"><h2>Real x plano</h2>
              <Card sub="Premissas de plano_premissas. Taxas aparecem como estimadas enquanto não houver extrato do iFood.">
                <div className="scroll"><table>
                  <thead><tr><th>Canal</th><th>Indicador</th><th className="r">Real</th><th className="r">Plano</th><th className="r">Desvio</th><th></th></tr></thead>
                  <tbody>
                    {desvios.map((d) => (
                      <tr key={d.canal + d.indicador}>
                        <td>{NOME_CANAL[d.canal]}</td>
                        <td>{d.indicador}{d.nota && <div className="conc-mute conc-nota">{d.nota}</div>}</td>
                        <td className="r">{percent(d.real)}</td>
                        <td className="r">{percent(d.plano)}</td>
                        <td className="r">{pp(d.desvio)}</td>
                        <td><Badge tone={TOM_DESVIO[d.tom].tone}>{TOM_DESVIO[d.tom].txt}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </Card>
            </div>
            <div className="section"><h2>Premissas em uso</h2>
              <Card>
                <div className="grid g4 conc-premissas">
                  {([
                    ['Comissão iFood', pn.premissas.comissaoIfood], ['Taxa online iFood', pn.premissas.taxaOnlineIfood], ['Promoções iFood', pn.premissas.promocoesIfood],
                    ['Anúncios iFood', pn.premissas.anunciosIfood], ['Taxa do iFood (total)', pn.premissas.taxaIfood], ['Taxa canal direto', pn.premissas.taxaDireto],
                    ['Taxa cartão/Pix direto', pn.premissas.taxaCartaoDireto], ['Meta MC iFood', pn.premissas.metaMcIfood], ['Meta MC direto', pn.premissas.metaMcDireto],
                  ] as [string, number | null][]).map(([r, v]) => <div key={r}><span className="conc-mute">{r}</span><br /><strong>{fmtNull(v, percent, 'não cadastrada')}</strong></div>)}
                </div>
              </Card>
            </div>
          </>
        )
      }}
    </Tela>
  )
}

// ───────────── Repasses ─────────────

const STATUS: Record<Repasse['status'], { tone: 'red' | 'ok' | 'warn' | 'mute' | 'blue'; txt: string }> = {
  ok: { tone: 'ok', txt: 'ok' }, pendente: { tone: 'blue', txt: 'pendente' }, atrasado: { tone: 'red', txt: 'atrasado' },
  divergente: { tone: 'warn', txt: 'divergente' }, sem_dados: { tone: 'mute', txt: 'sem dados' },
}

function TelaRepasses() {
  return (
    <Tela titulo="Repasses" sub="O que as plataformas e a maquininha devem depositar, e o que de fato caiu na conta.">
      {(pn) => {
        const r = pn.repasses
        const soma = (f: (x: typeof r[number]) => boolean) => r.filter(f).reduce((s, x) => s + x.previsto, 0)
        const hoje = pn.hoje
        return (
          <>
            <div className="grid g4">
              <Stat tone="hero" label="Previsto no período" value={money(soma(() => true))} hint={`${r.length} repasse(s)`} />
              <Stat label="Recebido" value={pn.extratoImportado ? money(r.reduce((s, x) => s + (x.recebido ?? 0), 0)) : '—'} hint={pn.extratoImportado ? 'conforme extrato' : 'sem extrato importado'} />
              <Stat label="Atrasado" value={pn.extratoImportado ? money(soma((x) => x.status === 'atrasado')) : '—'} tone={r.some((x) => x.status === 'atrasado') ? 'bad' : undefined} hint={pn.extratoImportado ? `${r.filter((x) => x.status === 'atrasado').length} repasse(s)` : 'sem extrato'} />
              <Stat label="A cair a partir de hoje" value={money(soma((x) => x.dataPrevista >= hoje && x.recebido == null))} hint="previsto, ainda não recebido" />
            </div>
            {!pn.extratoImportado && (
              <Notice tone="red">
                <strong>Lacuna: ainda não existe extrato de repasses no banco.</strong> Os valores previstos são calculados a partir dos pedidos e das premissas; o recebido fica em branco e o status é "sem dados".
                Para conciliar, é preciso importar: (1) o relatório mensal do iFood (Financeiro → Relatório do iFood); (2) o extrato da maquininha/Stone (cartão na entrega); (3) o extrato bancário com os Pix/link do Anota Aí.
              </Notice>
            )}
            {!pn.relatorioIfood && (
              <Notice>
                <strong>Repasses do iFood estimados.</strong> Envie o relatório mensal em <Link to="/financeiro/ifood">Financeiro → Relatório do iFood</Link> para ver a data e o valor reais de cada repasse.
              </Notice>
            )}
            <div className="section"><h2>Repasses do iFood</h2>
              <Card sub={pn.relatorioIfood ? 'Um repasse por semana de vendas. "Relatório do iFood" = data e valor reais do relatório mensal; "estimado" = calculado pelos pedidos (semanas que o relatório ainda não cobre).' : 'Um repasse por semana de vendas (segunda a domingo).'}>
                <TabelaRepasses itens={r.filter((x) => x.destino === 'repasse_ifood')} hoje={hoje} vazio="Nenhum repasse do iFood para as vendas do período." semCanal />
              </Card>
            </div>
            <div className="section"><h2>Cartão e Pix/link</h2>
              <Card sub="Recebimentos diários somados por semana da data prevista. A diferença considera só o que já foi conferido no extrato.">
                <TabelaSemanal itens={r.filter((x) => x.destino !== 'repasse_ifood')} />
                <details className="conc-detalhe">
                  <summary>Ver dia a dia ({r.filter((x) => x.destino !== 'repasse_ifood').length} lançamentos previstos)</summary>
                  <TabelaRepasses itens={r.filter((x) => x.destino !== 'repasse_ifood')} hoje={hoje} vazio="Nenhum recebimento de cartão ou Pix no período." />
                </details>
              </Card>
            </div>
            <div className="section"><h2>Regra de recebimento usada</h2>
              <Card sub={pn.relatorioIfood ? 'Dia e prazo do repasse do iFood tirados do relatório do iFood. O resto: premissa editável em src/modules/conciliacao/config.ts.' : 'Premissa editável em src/modules/conciliacao/config.ts. Confira com o contrato do iFood e da maquininha.'}>
                <ul className="conc-regras">{descreverRegra(pn.regra).map((t) => <li key={t}>{t}</li>)}</ul>
              </Card>
            </div>
          </>
        )
      }}
    </Tela>
  )
}

function TabelaRepasses({ itens, hoje, vazio, semCanal }: { itens: RepasseDetalhe[]; hoje: string; vazio: string; semCanal?: boolean }) {
  if (!itens.length) return <Empty>{vazio}</Empty>
  return (
    <div className="scroll"><table>
      <thead><tr><th>Data prevista</th>{!semCanal && <><th>Canal</th><th>Tipo</th></>}<th>Referência</th><th className="r">Pedidos</th><th className="r">Previsto</th><th className="r">Recebido</th><th className="r">Diferença</th><th>Status</th></tr></thead>
      <tbody>
        {itens.map((x) => {
          const emAndamento = x.destino === 'repasse_ifood' && addDays(inicioSemana(x.vendasDe), 6) >= hoje
          return (
            <tr key={x.canal + x.destino + x.dataPrevista}>
              <td className="num">{dateBR(x.dataPrevista)}</td>
              {!semCanal && <><td>{NOME_CANAL[x.canal]}</td><td>{NOME_DESTINO[x.destino]}</td></>}
              <td>{x.referencia}{emAndamento && x.fonte !== 'relatorio' && <> <Badge tone="blue">semana em andamento</Badge></>}
                {x.destino === 'repasse_ifood' && <> {x.fonte === 'relatorio' ? <Badge tone="ok">fonte: relatório do iFood</Badge> : x.fonte === 'misto' ? <Badge tone="blue">parte relatório do iFood, parte estimado</Badge> : <Badge tone="warn">estimado</Badge>}</>}</td>
              <td className="r">{number(x.pedidos)}</td>
              <td className="r">{money(x.previsto)}</td>
              <td className="r">{money(x.recebido)}</td>
              <td className="r">{money(x.diferenca)}</td>
              <td><Badge tone={STATUS[x.status].tone}>{STATUS[x.status].txt}</Badge></td>
            </tr>
          )
        })}
      </tbody>
    </table></div>
  )
}

function TabelaSemanal({ itens }: { itens: RepasseDetalhe[] }) {
  const g = agruparPorSemana(itens)
  if (!g.length) return <Empty>Nenhum recebimento de cartão ou Pix no período.</Empty>
  return (
    <div className="scroll"><table>
      <thead><tr><th>Semana</th><th>Canal</th><th>Tipo</th><th className="r">Pedidos</th><th className="r">Previsto</th><th className="r">Recebido</th><th className="r">Diferença</th><th>Status</th></tr></thead>
      <tbody>
        {g.map((x) => (
          <tr key={x.semana + x.canal + x.destino}>
            <td className="num">{dateBR(x.semana).slice(0, 5)} a {dateBR(addDays(x.semana, 6)).slice(0, 5)}</td>
            <td>{NOME_CANAL[x.canal]}</td>
            <td>{NOME_DESTINO[x.destino]}</td>
            <td className="r">{number(x.pedidos)}</td>
            <td className="r">{money(x.previsto)}</td>
            <td className="r">{money(x.recebido)}</td>
            <td className="r">{money(x.diferenca)}</td>
            <td><Badge tone={STATUS[x.status].tone}>{STATUS[x.status].txt}</Badge></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}

// ───────────── Faturamento x recebimentos ─────────────

const CORES = { bruto: 'var(--line)', liquido: 'var(--ink)', previsto: 'var(--blue)', recebido: 'var(--ok)' }
const moedaCurta = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`)

function TelaRecebimentos() {
  return (
    <Tela titulo="Faturamento x recebimentos" sub="Venda feita não é dinheiro na conta: compare o que foi vendido com o que deve cair e o que caiu.">
      {(pn) => {
        const pts = pn.serie.pontos
        const tot = (k: 'previstoConta') => pts.reduce((s, x) => s + x[k], 0)
        const liq = pn.total.liquido
        const rec = pn.extratoImportado ? pts.reduce((s, x) => s + (x.recebido ?? 0), 0) : null
        return (
          <>
            <div className="grid g4">
              <Stat tone="hero" label="Faturamento bruto" value={money(pn.total.bruto)} hint="pela data da venda" />
              <Stat label="Líquido previsto" value={money(liq)} hint="pela data da venda" />
              <Stat label="Previsto para cair na conta" value={money(tot('previstoConta'))} hint="pela data do repasse" />
              <Stat label="Recebido" value={money(rec)} hint={pn.extratoImportado ? 'conforme extrato' : 'sem extrato importado'} />
            </div>
            <div className="section">
              <Card title={`Por ${pn.serie.granularidade}`} sub={pn.extratoImportado ? undefined : 'Linha de recebido aparece quando houver extrato importado.'}>
                <div className="conc-grafico" role="img" aria-label="Gráfico de faturamento bruto, líquido previsto, previsto na conta e recebido">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={pts} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="rotulo" tick={{ fontSize: 12, fill: 'var(--mute)' }} interval="preserveStartEnd" minTickGap={16} />
                      <YAxis tickFormatter={moedaCurta} tick={{ fontSize: 12, fill: 'var(--mute)' }} width={72} />
                      <Tooltip formatter={(v) => money(typeof v === 'number' ? v : null)} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4 }} />
                      <Legend wrapperStyle={{ fontSize: 13 }} />
                      <Bar dataKey="bruto" name="Faturamento bruto" fill={CORES.bruto} />
                      <Bar dataKey="liquido" name="Líquido previsto" fill={CORES.liquido} />
                      <Line dataKey="previstoConta" name="Previsto na conta" stroke={CORES.previsto} strokeWidth={2} dot={false} type="linear" />
                      {pn.extratoImportado && <Line dataKey="recebido" name="Recebido" stroke={CORES.recebido} strokeWidth={2} strokeDasharray="5 3" dot={false} type="linear" />}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </>
        )
      }}
    </Tela>
  )
}

const mod: AppModule = {
  id: 'conciliacao',
  section: 'Vendas',
  order: 2,
  routes: [
    { path: 'vendas/canais', label: 'Vendas por canal', element: <TelaCanais /> },
    { path: 'vendas/margem', label: 'Margem e taxas', element: <TelaMargem /> },
    { path: 'vendas/repasses', label: 'Repasses', element: <TelaRepasses /> },
    { path: 'vendas/recebimentos', label: 'Faturamento x recebimentos', element: <TelaRecebimentos /> },
  ],
}
export default mod
