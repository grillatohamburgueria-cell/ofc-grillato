import type { ReactNode } from 'react'
import { Bars, Card, Notice } from '../../ui/components'
import { dateBR, money, percent } from '../../lib/format'
import { capacidadeDeGasto, cascata, contribuicoes, fontesDe, resumoPeriodo, NOME_GRUPO, type GrupoSaida } from './motor'
import type { EntradaDiagnostico } from './tipos'
import { Cascata, ComDiagnostico, Fonte, Lacuna } from './ui'

export default function Buraco() {
  return (
    <ComDiagnostico titulo="Buraco de caixa" sub="Do faturamento até o saldo: para onde foi o dinheiro dos últimos 30 dias.">
      {(e) => <Conteudo e={e} />}
    </ComDiagnostico>
  )
}

type P = { p: string; v: ReactNode; bad?: boolean; d?: ReactNode; f: string[] }

function Conteudo({ e }: { e: EntradaDiagnostico }) {
  const rp = resumoPeriodo(e)
  const cas = cascata(e, rp)
  const contrib = contribuicoes(cas)
  const cap = capacidadeDeGasto(e, 30)
  const fMov = fontesDe(e, 'movimentos')
  const fRes = fontesDe(e, 'resumo')
  const calc = e.saldoInicialCalculado ?? null
  const deveria = cas.passos.find((p) => p.rotulo === 'Deveria existir nas contas')?.valor ?? null
  const existe = e.resumo?.saldoConsolidado ?? null
  const dif = deveria != null && existe != null ? Math.round((existe - deveria) * 100) / 100 : null
  const sem = (o: string) => <span className="source">— falta {o}</span>

  const grupos: { g: string; v: number | null }[] = [
    { g: 'Taxas, descontos e cancelamentos dos canais (descontados antes do repasse)', v: rp.taxasCanais != null ? rp.taxasCanais + rp.descontosCancel! : null },
    ...(rp.saidasPorGrupo ? (Object.keys(rp.saidasPorGrupo) as GrupoSaida[]).map((g) => ({ g: NOME_GRUPO[g], v: rp.saidasPorGrupo![g] })) : []),
  ]

  const ps: P[] = [
    { p: 'Quanto entrou nas contas?', v: rp.entradas == null ? sem('entradas lançadas') : money(rp.entradas), d: rp.faturamentoBruto != null ? `No mesmo período foram faturados ${money(rp.faturamentoBruto)}. Faturamento não é dinheiro na conta.` : undefined, f: fMov },
    { p: 'Quanto saiu?', v: rp.saidas == null ? sem('saídas lançadas') : money(rp.saidas), f: fMov },
    {
      p: 'Para onde foi cada valor?', v: '',
      d: rp.saidasPorGrupo || rp.taxasCanais != null ? (
        <Bars rows={grupos.filter((x) => x.v != null && x.v > 0).map((x) => ({ label: x.g, value: x.v!, text: money(x.v), tone: 'red' as const }))} />
      ) : 'Falta: entradas e saídas classificadas e vendas por canal.',
      f: [...fMov, ...fontesDe(e, 'canais')],
    },
    { p: 'Quanto deveria existir nas contas?', v: deveria == null ? '—' : money(deveria), d: deveria == null ? 'Falta o saldo registrado no início do período.' : <ExplicaDeveria e={e} />, f: [...new Set([...fMov, ...fRes, ...(calc?.fontes ?? [])])] },
    { p: 'Quanto existe?', v: existe == null ? '—' : money(existe), d: existe == null ? 'Saldo atual das contas desconhecido.' : undefined, f: fRes },
    { p: 'Qual é a diferença?', v: dif == null ? '—' : calc && !calc.completo ? <>{money(dif)} <span className="source">(incompleto)</span></> : money(dif), bad: dif != null && dif < 0, d: dif == null ? 'Só dá para calcular com o saldo inicial e o saldo atual.' : dif < 0 ? 'Saiu dinheiro sem lançamento (ou faltou lançar entradas menores que as reais).' : dif > 0 ? 'Entrou dinheiro sem lançamento.' : 'Bate.', f: [...fMov, ...fRes] },
    {
      p: 'Quais despesas consomem mais caixa?', v: '',
      d: rp.saidasPorCategoria ? (rp.saidasPorCategoria.length ? <ol style={{ margin: 0, paddingLeft: 18 }}>{rp.saidasPorCategoria.slice(0, 5).map((c) => <li key={c.categoria}>{c.categoria}: <b>{money(c.valor)}</b> ({percent(rp.saidas ? c.valor / rp.saidas : null)} das saídas)</li>)}</ol> : 'Nenhuma saída lançada.') : 'Falta: saídas lançadas.',
      f: fMov,
    },
    { p: 'Quanto falta para manter a operação?', v: cap.menorSaldo == null ? '—' : money(Math.max(0, -cap.menorSaldo)), bad: cap.menorSaldo != null && cap.menorSaldo < 0, d: cap.menorSaldo == null ? cap.motivo : 'Para pagar as contas já registradas dos próximos 30 dias com o dinheiro garantido (saldo + recebíveis previstos). Compras futuras que ainda não viraram conta não estão incluídas.', f: cap.fontes },
    { p: 'Em que data o caixa pode ficar negativo?', v: cap.saldo == null ? '—' : cap.dataNegativo ? dateBR(cap.dataNegativo) : 'Não nos próximos 30 dias', bad: !!cap.dataNegativo, d: cap.saldo == null ? cap.motivo : undefined, f: cap.fontes },
  ]

  return (
    <>
      <ol className="dg-qa">
        {ps.map((x) => (
          <li key={x.p}>
            <span className="p">{x.p}</span>
            <span className={`v ${x.bad ? 'bad' : ''}`}>{x.v}</span>
            {x.d && <div className="d">{x.d}</div>}
            <Fonte f={x.f} />
          </li>
        ))}
      </ol>

      <div className="grid section">
        {cas.passos.length ? (
          <Card title="Cascata: do faturamento ao saldo" sub={`Últimos 30 dias (${dateBR(rp.inicio)} a ${dateBR(rp.fim)}). Vermelho tira dinheiro, verde coloca.`}>
            <Cascata passos={cas.passos} />
            {cas.lacunas.map((l) => <div className="source" key={l}>Lacuna: {l}</div>)}
            <Fonte f={[...new Set(cas.passos.flatMap((p) => p.fonte))]} />
          </Card>
        ) : <Lacuna titulo="Cascata: do faturamento ao saldo" falta={cas.lacunas.join(' ')} />}
      </div>

      <div className="grid section">
        {contrib.itens.length ? (
          <Card title="Quanto cada causa contribuiu para a falta de caixa" sub={`Tudo o que tirou dinheiro entre a venda e o saldo: ${money(contrib.total)}`}>
            <Bars rows={contrib.itens.map((c) => ({ label: c.rotulo, value: c.valor, text: `${money(c.valor)} · ${percent(c.fracao)}`, tone: 'red' as const }))} />
            <div className="source">Parte disso é custo normal da operação. Os problemas que fogem do normal estão no relatório de causa raiz.</div>
            <Fonte f={[...new Set(contrib.itens.flatMap((c) => c.fonte))]} />
          </Card>
        ) : <Notice>Não há dados para separar as causas da falta de caixa.</Notice>}
      </div>
    </>
  )
}

/** Como o "deveria existir" foi montado. Saldo inicial calculado aparece como cálculo, com os avisos, nunca como fato. */
function ExplicaDeveria({ e }: { e: EntradaDiagnostico }) {
  const calc = e.saldoInicialCalculado
  if (!calc || e.saldoInicialPeriodo == null) return <>Saldo no início do período + entradas − saídas lançadas.</>
  return (
    <>
      Saldo no início do período (<b>{money(calc.valor)}</b> em {dateBR(calc.inicio)}, <b>calculado a partir do saldo de hoje e do extrato</b>, não é um saldo registrado)
      {' '}+ entradas − saídas lançadas.
      {calc.avisos.length > 0 && (
        <div className="source">
          Atenção, o saldo inicial pode estar errado:
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{calc.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      <details>
        <summary className="source">Ver conta por conta</summary>
        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
          {calc.contas.map((c) => (
            <li key={c.id}>
              {c.nome}: saldo {c.saldoEm ? `de ${dateBR(c.saldoEm)}` : 'de hoje'} {money(c.saldoAtual)} − movimento do extrato no período ({money(c.movimentoPeriodo)}) = <b>{money(c.saldoInicial)}</b>
              {!c.cobre && <span className="source"> (sem extrato cobrindo o período todo)</span>}
            </li>
          ))}
        </ul>
      </details>
    </>
  )
}
