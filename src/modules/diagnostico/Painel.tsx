import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Bars, Card, Notice, Stat } from '../../ui/components'
import { dateBR, money, percent } from '../../lib/format'
import {
  HORIZONTES, alertas, capacidadeDeGasto, cmvPctReferencia, compromissosAte, fontesDe, fonteOk, historicoCaixa,
  mesBR, nomeCanal, resumoPeriodo, todasLacunas, diasEntre, NOME_GRUPO, type Capacidade,
} from './motor'
import type { EntradaDiagnostico } from './tipos'
import { ComDiagnostico, Fonte, Lacuna, ListaLacunas, SelSeveridade } from './ui'
import { Link } from 'react-router-dom'
import { AvisoRelatorioIfood } from '../financeiro/ifood/Aviso'
import { AvisoFecharCaixa } from '../caixa/AvisoFechar'

export default function Painel() {
  return (
    <ComDiagnostico titulo="Diagnóstico financeiro" sub="Quanto dinheiro existe, quanto já está comprometido e quando o caixa aperta.">
      {(e) => <Conteudo e={e} />}
    </ComDiagnostico>
  )
}

function Conteudo({ e }: { e: EntradaDiagnostico }) {
  const [h, setH] = useState<number>(30)
  const cap = capacidadeDeGasto(e, h)
  const cap30 = h === 30 ? cap : capacidadeDeGasto(e, 30)
  const rp = resumoPeriodo(e)
  const criticos = alertas(e, h).filter((a) => a.status === 'alerta' && (a.severidade === 'critica' || a.severidade === 'alta'))
  return (
    <>
      <AvisoFecharCaixa />
      <Hero cap={cap} h={h} setH={setH} />
      <AvisoRelatorioIfood />

      {criticos.length > 0 && (
        <div className="dg-list" style={{ marginTop: 14 }}>
          {criticos.map((a) => (
            <Notice tone="red" key={a.id}>
              <SelSeveridade s={a.severidade} /> <b>{a.titulo}.</b> {a.resumo} <Link to="/diagnostico/alertas">Ver alertas</Link>
            </Notice>
          ))}
        </div>
      )}

      <div className="grid dg-stats section">
        <Stat label="Saldo real consolidado" value={money(cap.saldo)} hint={cap.saldo == null ? 'Saldo das contas desconhecido' : `${e.resumo?.saldos.length ?? 0} conta(s)`} />
        <Stat label={`Déficit identificado (${h} dias)`} value={cap.menorSaldo == null ? '—' : money(Math.max(0, -cap.menorSaldo))} tone={cap.menorSaldo != null && cap.menorSaldo < 0 ? 'bad' : undefined} hint="Quanto falta no pior dia da projeção" />
        <Stat label={`Recebíveis previstos (${h} dias)`} value={money(cap.recebiveis)} hint={recebiveisHint(e)} />
        <Stat label={`Contas a pagar (${h} dias)`} value={money(cap.compromissos)} hint="Inclui as atrasadas" />
        <Stat label="Caixa pode ficar negativo em" value={cap.saldo == null ? '—' : cap.dataNegativo ? dateBR(cap.dataNegativo) : 'Não nos próximos ' + h + ' dias'} tone={cap.dataNegativo ? 'bad' : undefined} hint={cap.dataNegativo ? quando(e.hoje, cap.dataNegativo) : undefined} />
      </div>

      <section className="section">
        <h2>Projeção do saldo</h2>
        {cap30.projecao.length ? (
          <div className="grid g3">
            {HORIZONTES.map((d) => {
              const v = cap30.projecao[d]?.saldo ?? null
              return <Stat key={d} label={`Em ${d} dias (${dateBR(cap30.projecao[d]?.data)})`} value={money(v)} tone={v != null && v < 0 ? 'bad' : undefined} hint="Só dinheiro já garantido" />
            })}
          </div>
        ) : <Lacuna titulo="Projeção de 7, 15 e 30 dias" falta={cap30.motivo ?? 'saldo e compromissos.'} />}
      </section>

      <div className="grid section">
        <Evolucao e={e} cap={cap30} />
      </div>

      <div className="grid g2 section">
        <Faturamento e={e} rp={rp} />
        <Despesas e={e} rp={rp} />
      </div>

      <div className="grid g3 section">
        <Cmv e={e} />
        <MargemCanal e={e} />
        <Resultado e={e} />
      </div>

      <div className="grid section">
        <Compromissos e={e} h={h} />
      </div>

      <div className="grid section">
        <Card title="O que ainda falta para o diagnóstico ficar completo" sub="Cada item abaixo deixa alguma conclusão incompleta.">
          <ListaLacunas itens={todasLacunas(e)} />
        </Card>
      </div>
    </>
  )
}

/** Sem centavos, para tabelas-resumo caberem no celular. */
const brl0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const reais = (v: number | null | undefined) => (v == null ? '—' : brl0.format(v))

function quando(hoje: string, d: string) {
  const n = diasEntre(hoje, d)
  return n <= 0 ? 'Hoje' : n === 1 ? 'Amanhã' : `Daqui a ${n} dias`
}

function recebiveisHint(e: EntradaDiagnostico) {
  const at = (e.repasses ?? []).filter((r) => r.status === 'atrasado')
  const v = at.reduce((a, r) => a + r.previsto - (r.recebido ?? 0), 0)
  return at.length ? `Mais ${money(v)} atrasados, sem data` : 'Repasses com data prevista'
}

function Hero({ cap, h, setH }: { cap: Capacidade; h: number; setH: (n: number) => void }) {
  const v = cap.valor
  const tone = v == null ? '' : v < 0 ? 'bad' : 'good'
  return (
    <section className={`dg-hero ${tone}`} aria-labelledby="dg-q">
      <div className="dg-hero-top">
        <h2 className="q" id="dg-q">Quanto a Grillato pode gastar hoje sem comprometer os pagamentos futuros?</h2>
        <div className="tabs" role="tablist" aria-label="Horizonte">
          {HORIZONTES.map((d) => <button key={d} role="tab" aria-selected={h === d} onClick={() => setH(d)}>{d} dias</button>)}
        </div>
      </div>
      <div className="big">{v == null ? '—' : v < 0 ? money(0) : money(v)}</div>
      <p className="exp">
        {v == null ? <>Não dá para responder ainda. {cap.motivo}</>
          : v < 0 ? <>Nada. Os pagamentos dos próximos {h} dias passam o dinheiro garantido: <b className="neg">faltam {money(-v)}</b>{cap.dataNegativo && <>, e o caixa fica negativo em <b>{dateBR(cap.dataNegativo)}</b></>}.</>
          : <>Esse valor pode sair hoje sem deixar de pagar nenhuma conta já registrada dos próximos {h} dias.</>}
      </p>
      {cap.saldo != null && (
        <div className="conta">
          <span>Saldo <b>{money(cap.saldo)}</b></span>
          <span>+ recebíveis <b>{money(cap.recebiveis)}</b></span>
          <span>− compromissos <b>{money(cap.compromissos)}</b></span>
          <span>= <b>{money(cap.formula)}</b></span>
          {cap.menorSaldo != null && cap.formula != null && cap.menorSaldo < cap.formula && <span>Pior dia: <b>{money(cap.menorSaldo)}</b> em {dateBR(cap.dataMenorSaldo)}</span>}
        </div>
      )}
      <div className="conta">Vendas futuras ainda não aconteceram e não entram na conta. Faturamento não é dinheiro disponível.</div>
      {cap.avisos.map((a) => <div className="conta" key={a}>{a}</div>)}
      <Fonte f={cap.fontes} />
    </section>
  )
}

function Evolucao({ e, cap }: { e: EntradaDiagnostico; cap: Capacidade }) {
  const hist = historicoCaixa(e)
  if (!hist && !cap.projecao.length) return <Lacuna titulo="Evolução diária do caixa" falta="saldo atual das contas e movimentos (entradas e saídas)." />
  const dados = [
    ...(hist ?? []).map((x) => ({ data: x.data, real: x.saldo as number | null, proj: null as number | null })),
    ...cap.projecao.map((x, i) => ({ data: x.data, real: i === 0 && hist ? hist.at(-1)!.saldo : null, proj: x.saldo })),
  ].filter((x, i, a) => a.findIndex((y) => y.data === x.data) === i)
  // O dia de hoje aparece nas duas linhas para elas se encontrarem.
  const hoje = dados.find((d) => d.data === e.hoje)
  if (hoje && cap.projecao[0]) hoje.proj = cap.projecao[0].saldo
  return (
    <Card title="Evolução diária do caixa" sub={`${hist ? 'Últimos 30 dias (reconstruído pelos lançamentos)' : 'Sem histórico'} e projeção de 30 dias`}>
      <div className="dg-chart">
        <ResponsiveContainer>
          <LineChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="data" tickFormatter={(d: string) => dateBR(d).slice(0, 5)} tick={{ fontSize: 12, fill: 'var(--mute)' }} minTickGap={24} />
            <YAxis tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)} mil` : String(v))} tick={{ fontSize: 12, fill: 'var(--mute)' }} width={52} />
            <Tooltip formatter={(v) => money(Number(v))} labelFormatter={(d) => dateBR(String(d))} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)' }} />
            <ReferenceLine y={0} stroke="var(--red)" strokeWidth={2} />
            <Line dataKey="real" name="Saldo real" stroke="var(--ink)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            <Line dataKey="proj" name="Projeção" stroke="var(--blue)" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="dg-legenda"><span><i />Saldo real</span><span><i className="proj" />Projeção (compromissos e recebíveis já registrados)</span><span><i className="zero" />Zero</span></div>
      {!hist && <div className="source">Histórico indisponível: falta saldo atual ou movimentos.</div>}
      <Fonte f={fontesDe(e, 'resumo', 'movimentos', 'recebiveis')} />
    </Card>
  )
}

function Faturamento({ e, rp }: { e: EntradaDiagnostico; rp: ReturnType<typeof resumoPeriodo> }) {
  if (!fonteOk(e, 'canais') || !e.canais) return <Lacuna titulo="Faturamento x recebimentos" falta="vendas por canal e repasses (área Conciliação)." />
  const cs = e.canais.filter((c) => c.bruto > 0 || c.recebido)
  return (
    <Card title="Faturamento x recebimentos" sub="Últimos 30 dias. Vendido não é o mesmo que recebido.">
      {cs.length === 0 ? <Notice>Nenhuma venda registrada nos últimos 30 dias.</Notice> : (
        <div className="scroll">
          <table className="dg-tab">
            <thead><tr><th>Canal</th><th className="r">Faturado</th><th className="r">Recebido</th><th className="r">A receber</th></tr></thead>
            <tbody>
              {cs.map((c) => (
                <tr key={c.canal}>
                  <td>{nomeCanal(c.canal)}</td>
                  <td className="r">{reais(c.bruto)}</td>
                  <td className="r">{reais(c.recebido)}</td>
                  <td className={`r ${c.pendente ? 'neg' : ''}`}>{reais(c.pendente)}</td>
                </tr>
              ))}
              <tr><td><b>Total</b></td><td className="r"><b>{reais(rp.faturamentoBruto)}</b></td><td className="r"><b>{reais(rp.recebidoCanais)}</b></td><td className="r"><b>{reais(rp.pendenteCanais)}</b></td></tr>
            </tbody>
          </table>
        </div>
      )}
      {rp.liquidoCanais != null && rp.faturamentoBruto ? <div className="source">Depois de taxas, descontos e cancelamentos sobram {money(rp.liquidoCanais)} ({percent(rp.liquidoCanais / rp.faturamentoBruto)} do faturado).</div> : null}
      {rp.canaisSemConciliacao.length > 0 && <div className="source">Sem conciliação de recebimento: {rp.canaisSemConciliacao.map(nomeCanal).join(', ')}.</div>}
      <Fonte f={fontesDe(e, 'canais')} />
    </Card>
  )
}

function Despesas({ e, rp }: { e: EntradaDiagnostico; rp: ReturnType<typeof resumoPeriodo> }) {
  if (!rp.saidasPorCategoria) return <Lacuna titulo="Despesas por categoria" falta="entradas e saídas lançadas (área Financeiro)." />
  const top = rp.saidasPorCategoria.slice(0, 8)
  return (
    <Card title="Despesas por categoria" sub={`Saídas pagas nos últimos 30 dias: ${money(rp.saidas)}`}>
      {top.length ? <Bars rows={top.map((c) => ({ label: c.categoria, value: c.valor, text: money(c.valor), tone: c.grupo === 'dividas' || c.grupo === 'retiradas' ? 'warn' : undefined }))} /> : <Notice>Nenhuma saída lançada no período.</Notice>}
      {rp.saidasPorCategoria.length > 8 && <div className="source">Mais {rp.saidasPorCategoria.length - 8} categoria(s) menores.</div>}
      <div className="source">Em laranja: dívidas e retiradas ({NOME_GRUPO.dividas.toLowerCase()}, {NOME_GRUPO.retiradas.toLowerCase()}).</div>
      <Fonte f={fontesDe(e, 'movimentos')} />
    </Card>
  )
}

function Cmv({ e }: { e: EntradaDiagnostico }) {
  const ref = cmvPctReferencia(e)
  if (!ref || !ref.mes) return <Lacuna titulo="CMV" falta="DRE mensal com CMV (consumo das fichas técnicas)." sub={ref ? `Premissa do plano: ${percent(ref.pct)} (não é medido)` : undefined} />
  const meta = e.premissas?.meta_cmv ?? null
  const conf = e.saude?.confiancaDrePct
  return (
    <Card title="CMV" sub={`Custo dos produtos vendidos em ${mesBR(ref.mes)}`}>
      <Stat label="CMV sobre a receita" value={percent(ref.pct)} tone={meta != null && ref.pct > meta ? 'bad' : undefined} hint={meta != null ? `Meta: ${percent(meta)}` : 'Sem meta cadastrada'} />
      <div className="source">CMV é o consumo pelas fichas técnicas dos itens vendidos, não o valor das compras.{conf != null && ` Confiança da DRE: ${conf}%.`}</div>
      <Fonte f={fontesDe(e, 'dre', 'premissas', 'saude')} />
    </Card>
  )
}

function MargemCanal({ e }: { e: EntradaDiagnostico }) {
  const cs = (e.canais ?? []).filter((c) => c.bruto > 0)
  if (!fonteOk(e, 'canais') || !cs.some((c) => c.margemContribuicao != null)) return <Lacuna titulo="Margem por canal" falta="vendas por canal com CMV (área Conciliação)." />
  return (
    <Card title="Margem por canal" sub="Margem de contribuição, últimos 30 dias">
      <Bars max={1} rows={cs.map((c) => {
        const meta = c.canal === 'ifood' ? e.premissas?.meta_mc_ifood : e.premissas?.meta_mc_direto
        const abaixo = meta != null && c.margemContribuicao != null && c.margemContribuicao < meta
        return { label: nomeCanal(c.canal), value: c.margemContribuicao ?? 0, text: percent(c.margemContribuicao), tone: abaixo ? 'red' : 'ok' }
      })} />
      <div className="source">Em vermelho: abaixo da meta do plano.</div>
      <Fonte f={fontesDe(e, 'canais', 'premissas')} />
    </Card>
  )
}

function Resultado({ e }: { e: EntradaDiagnostico }) {
  const d = fonteOk(e, 'dre') && e.dre ? [...e.dre].filter((x) => x.resultado != null).sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 4) : []
  if (!d.length) return <Lacuna titulo="Resultado operacional" falta="DRE mensal." />
  return (
    <Card title="Resultado operacional" sub="Receita − taxas − CMV − custos fixos (competência)">
      <table className="dg-tab">
        <thead><tr><th>Mês</th><th className="r">Receita</th><th className="r">Resultado</th></tr></thead>
        <tbody>{d.map((x) => <tr key={x.mes}><td>{mesBR(x.mes)}</td><td className="r">{money(x.receitaBruta)}</td><td className={`r ${x.resultado! < 0 ? 'neg' : ''}`}>{money(x.resultado)}</td></tr>)}</tbody>
      </table>
      <div className="source">Resultado positivo não garante caixa: dívidas, retiradas e repasses pendentes não entram na DRE.</div>
      <Fonte f={fontesDe(e, 'dre')} />
    </Card>
  )
}

function Compromissos({ e, h }: { e: EntradaDiagnostico; h: number }) {
  if (!fonteOk(e, 'resumo') || !e.resumo) return <Lacuna titulo="Dívidas e compromissos futuros" falta="contas a pagar (área Financeiro)." />
  const cs = compromissosAte(e.resumo.aPagar, e.hoje, h).sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const total = cs.reduce((a, c) => a + c.valor, 0)
  return (
    <Card title="Dívidas e compromissos futuros" sub={`Próximos ${h} dias e atrasados: ${money(total)}`}>
      {cs.length === 0 ? <Notice tone="ok">Nenhuma conta a pagar registrada para os próximos {h} dias.</Notice> : (
        <div className="scroll">
          <table className="dg-tab">
            <thead><tr><th>Vencimento</th><th>Descrição</th><th className="dg-hide-sm">Categoria</th><th className="r">Valor</th></tr></thead>
            <tbody>{cs.map((c) => (
              <tr key={c.id}>
                <td>{dateBR(c.vencimento)} {(c.status === 'atrasado' || c.vencimento < e.hoje) && <Badge tone="red">Atrasada</Badge>}</td>
                <td>{c.descricao}</td><td className="dg-hide-sm">{c.categoria ?? '—'}</td><td className="r">{money(c.valor)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Fonte f={fontesDe(e, 'resumo')} />
    </Card>
  )
}
