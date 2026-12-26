import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../../lib/format'
import { isDemo } from '../../../lib/demo'
import type { Lacuna } from '../../../domain/contratos'
import { conciliacao } from '../../conciliacao/api'
import { contasESaldos, lancamentos, pagarReceber } from '../api'
import { dataCaixaNegativo, fluxoRealizado, menorSaldo, projetar } from '../calculos'
import { demoRecebiveis } from '../demo'
import { AvisoDemo, Lacunas, Rodape } from '../partes'

const HORIZONTES = [7, 15, 30] as const
const curto = (s: string) => s.slice(8, 10) + '/' + s.slice(5, 7)
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

async function carregar(hoje: string) {
  const [contas, pr, mov] = await Promise.all([
    contasESaldos(hoje),
    pagarReceber(hoje, 30),
    lancamentos({ inicio: addDays(hoje, -30), fim: addDays(hoje, -1) }),
  ])
  let recebiveis: { data: string; valor: number }[] = []
  let avisoRecebiveis: string | null = null
  let fontesRec: string[] = []
  let lacunasRec: Lacuna[] = []
  try {
    const r = await conciliacao.recebiveisPrevistos(hoje, 30)
    recebiveis = r.itens.map((i) => ({ data: i.data, valor: i.valor }))
    fontesRec = r.fontes
    lacunasRec = r.lacunas
  } catch (e) {
    if (isDemo()) {
      recebiveis = demoRecebiveis(hoje)
      avisoRecebiveis = 'O módulo de conciliação não respondeu. A projeção usa recebíveis de exemplo do financeiro.'
    } else {
      avisoRecebiveis = `Os recebíveis previstos (repasses iFood, cartão) não puderam ser carregados: ${(e as Error)?.message ?? e}. A projeção abaixo mostra só os pagamentos, sem nenhuma entrada prevista.`
    }
  }
  return { contas, pr, mov, recebiveis, avisoRecebiveis, fontesRec, lacunasRec }
}

export default function Fluxo() {
  const hoje = today()
  const { data, error, loading } = useAsync(() => carregar(hoje), [hoje])
  const [dias, setDias] = useState<(typeof HORIZONTES)[number]>(30)
  const [saldoDigitado, setSaldoDigitado] = useState('')

  const saldoBase = data?.contas.saldoConsolidado ?? null
  const digitado = saldoDigitado.trim() === '' ? null : Number(saldoDigitado.replace(/\./g, '').replace(',', '.'))
  const saldoInicial = digitado != null && Number.isFinite(digitado) ? digitado : saldoBase
  const semSaldo = saldoInicial == null

  const calc = useMemo(() => {
    if (!data) return null
    const comp = [...data.pr.aPagar, ...data.pr.aReceber, ...data.pr.previstos]
    const proj = projetar(saldoInicial ?? 0, comp, hoje, dias, data.recebiveis)
    const ent = proj.reduce((s, d) => s + d.entradas, 0)
    const sai = proj.reduce((s, d) => s + d.saidas, 0)
    const max = Math.max(0, ...proj.map((d) => d.saldo)), min = Math.min(0, ...proj.map((d) => d.saldo))
    const corte = max === min ? 1 : max / (max - min) // onde o zero cai no gráfico (para pintar de vermelho abaixo)
    return { proj, ent, sai, corte, negativo: dataCaixaNegativo(proj), menor: menorSaldo(proj) }
  }, [data, saldoInicial, hoje, dias])

  const realizado = useMemo(() => (data ? fluxoRealizado(data.mov.itens) : []), [data])

  return (
    <>
      <PageHead
        title="Fluxo de caixa"
        sub="O que entrou e saiu, e para onde o saldo vai nos próximos dias com as contas, os custos fixos do plano e os recebíveis previstos."
        actions={
          <div className="tabs" role="tablist" style={{ margin: 0, border: 0 }}>
            {HORIZONTES.map((h) => (
              <button key={h} role="tab" aria-selected={dias === h} onClick={() => setDias(h)}>{h} dias</button>
            ))}
          </div>
        }
      />
      <AvisoDemo />
      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && calc && (
        <div className="fin-stack" style={{ marginTop: 14 }}>
          {data.avisoRecebiveis && <Notice tone={isDemo() ? 'info' : undefined}>{data.avisoRecebiveis}</Notice>}

          {semSaldo && (
            <Notice>
              <strong>Não há saldo de hoje cadastrado.</strong> A projeção abaixo mostra só a <em>variação</em> do caixa a partir de zero.
              Informe o saldo do extrato para saber em que dia o caixa fica negativo.
            </Notice>
          )}
          <div className="fin-input-saldo">
            <label className="field">
              Saldo de hoje para a simulação (R$)
              <input inputMode="decimal" placeholder={saldoBase != null ? String(saldoBase).replace('.', ',') : 'ex.: 1.250,00'} value={saldoDigitado} onChange={(e) => setSaldoDigitado(e.target.value)} />
            </label>
            <span className="fin-sub">
              {saldoBase != null ? `Saldo cadastrado: ${money(saldoBase)}.` : 'Nenhum saldo cadastrado.'} O valor digitado aqui é só para simular e não é gravado.
            </span>
          </div>

          {calc.negativo ? (
            <div className="stat bad">
              <span className="label">{semSaldo ? 'Partindo de zero, o caixa fica negativo em' : 'Data em que o caixa fica negativo'}</span>
              <div className="fin-hero-neg">
                <span className="value">{calc.negativo === hoje ? 'Hoje' : dateBR(calc.negativo)}</span>
                <span className="hint">
                  {calc.negativo !== hoje && `daqui a ${Math.round((new Date(calc.negativo).getTime() - new Date(hoje).getTime()) / 86400000)} dia(s). `}
                  {semSaldo ? 'Informe o saldo de hoje para a data real.' : `Pior momento: ${money(calc.menor?.saldo)} em ${dateBR(calc.menor?.data)}. É quanto falta para pagar tudo em dia.`}
                </span>
              </div>
            </div>
          ) : (
            <div className={`stat ${semSaldo ? 'warn' : 'good'}`}>
              <span className="label">Data em que o caixa fica negativo</span>
              <div className="fin-hero-neg">
                <span className="value">{semSaldo ? '—' : 'Não fica negativo'}</span>
                <span className="hint">{semSaldo ? 'Sem saldo de partida: informe o saldo de hoje.' : `nos próximos ${dias} dias, com as contas e recebíveis conhecidos.`}</span>
              </div>
            </div>
          )}
          <div className="grid g4">
            <Stat label="Saldo hoje" value={money(saldoInicial)} tone={semSaldo ? 'warn' : undefined} hint={digitado != null ? 'valor simulado' : semSaldo ? 'não cadastrado' : 'contas cadastradas'} />
            <Stat label={`Entradas previstas (${dias} dias)`} value={money(calc.ent)} tone="good" hint={data.recebiveis.length ? `recebíveis + contas a receber · iFood ${data.fontesRec.some((f) => f.includes('fonte relatório do iFood')) ? 'pelo relatório do iFood' : 'estimado'}` : 'sem recebíveis previstos'} />
            <Stat label={`Saídas previstas (${dias} dias)`} value={money(calc.sai)} hint="contas lançadas + custos fixos do plano" />
            <Stat
              label={semSaldo ? `Variação em ${dias} dias` : `Saldo em ${dateBR(addDays(hoje, dias))}`}
              value={money(calc.proj.at(-1)?.saldo)}
              tone={(calc.proj.at(-1)?.saldo ?? 0) < 0 ? 'bad' : 'good'}
              hint={calc.menor && calc.menor.saldo < 0 ? `Faltam ${money(-calc.menor.saldo)} no pior dia` : 'sem falta de caixa'}
            />
          </div>

          <Card title="Saldo projetado dia a dia" sub={`Hoje até ${dateBR(addDays(hoje, dias))}. Contas atrasadas entram hoje.`}>
            <div className="fin-chart" role="img" aria-label={`Gráfico do saldo projetado. ${calc.negativo ? `Fica negativo em ${dateBR(calc.negativo)}.` : 'Não fica negativo.'}`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={calc.proj} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="finSaldo" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={calc.corte} stopColor="var(--ok)" stopOpacity={0.25} />
                      <stop offset={calc.corte} stopColor="var(--red)" stopOpacity={0.3} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="data" tickFormatter={curto} tick={{ fill: 'var(--mute)', fontSize: 12 }} stroke="var(--line)" minTickGap={18} />
                  <YAxis tickFormatter={(v: number) => compacto.format(v)} tick={{ fill: 'var(--mute)', fontSize: 12 }} stroke="var(--line)" width={48} />
                  <Tooltip
                    formatter={(v) => [money(Number(v)), 'Saldo']}
                    labelFormatter={(l) => dateBR(String(l))}
                    contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, color: 'var(--ink)' }}
                  />
                  <ReferenceLine y={0} stroke="var(--red)" strokeWidth={1.5} strokeDasharray="4 3" />
                  <Area type="stepAfter" dataKey="saldo" stroke="var(--ink)" strokeWidth={2} fill="url(#finSaldo)" isAnimationActive={false} />
                  {calc.negativo && (
                    <ReferenceDot x={calc.negativo} y={calc.proj.find((d) => d.data === calc.negativo)?.saldo} r={6} fill="var(--red)" stroke="var(--panel)" strokeWidth={2}
                      label={{ value: `negativo em ${curto(calc.negativo)}`, position: 'bottom', offset: 10, fill: 'var(--red)', fontSize: 12, fontWeight: 600 }} />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid g2" style={{ alignItems: 'start' }}>
          <Card title="Dias com movimento previsto" sub="Linha vermelha: primeiro dia negativo.">
            <div className="scroll">
              <table>
                <thead><tr><th>Dia</th><th className="r">Entradas</th><th className="r">Saídas</th><th className="r">Saldo</th></tr></thead>
                <tbody>
                  {calc.proj.filter((d) => d.entradas || d.saidas || d.data === hoje).map((d) => (
                    <tr key={d.data} className={d.data === calc.negativo ? 'fin-dup' : d.data === hoje ? 'fin-hoje' : ''}>
                      <td className="num">{d.data === hoje ? 'Hoje' : dateBR(d.data)}</td>
                      <td className="r fin-pos">{d.entradas ? money(d.entradas) : '—'}</td>
                      <td className="r">{d.saidas ? money(-d.saidas) : '—'}</td>
                      <td className={`r ${d.saldo < 0 ? 'fin-neg' : ''}`}>{money(d.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Realizado nos últimos 30 dias" sub="Dinheiro que de fato entrou e saiu (transferências entre contas ficam fora).">
            {realizado.length ? (
              <div className="scroll">
                <table>
                  <thead><tr><th>Dia</th><th className="r">Entradas</th><th className="r">Saídas</th><th className="r">Líquido</th></tr></thead>
                  <tbody>
                    {[...realizado].reverse().map((d) => (
                      <tr key={d.data}>
                        <td className="num">{dateBR(d.data)}</td>
                        <td className="r fin-pos">{d.entradas ? money(d.entradas) : '—'}</td>
                        <td className="r">{d.saidas ? money(-d.saidas) : '—'}</td>
                        <td className={`r ${d.liquido < 0 ? 'fin-neg' : ''}`}>{money(d.liquido)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="r">{money(realizado.reduce((s, d) => s + d.entradas, 0))}</th>
                      <th className="r">{money(-realizado.reduce((s, d) => s + d.saidas, 0))}</th>
                      <th className="r">{money(realizado.reduce((s, d) => s + d.liquido, 0))}</th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <Empty>Nenhuma entrada ou saída registrada nos últimos 30 dias. Lance os movimentos (ou importe o extrato) para ver o fluxo realizado.</Empty>
            )}
          </Card>

          </div>

          <Lacunas itens={[...data.contas.lacunas, ...data.pr.lacunas, ...data.lacunasRec, ...data.mov.lacunas].filter((l, i, a) => a.findIndex((x) => x.dado === l.dado) === i)} />
          <Rodape fontes={[...new Set([...data.contas.fontes, ...data.pr.fontes, ...data.mov.fontes])]}>
            Recebíveis: {data.fontesRec.length ? data.fontesRec.join(', ') : data.avisoRecebiveis ? (isDemo() ? 'exemplo do financeiro' : 'indisponíveis') : 'nenhum'}.
          </Rodape>
        </div>
      )}
    </>
  )
}
