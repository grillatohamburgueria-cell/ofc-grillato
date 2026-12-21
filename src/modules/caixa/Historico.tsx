import { useState } from 'react'
import { addDays, dateBR, money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, PageHead, Source, Stat } from '../../ui/components'
import { intervaloDe, OrigemAviso, PeriodoSel, SoGestor, useGestor, type Intervalo } from '../entregas/ui'
import { historico } from './api'
import { NOME_SITUACAO, TOM_SITUACAO } from './Fechamento'
import { diferencaCaixa, dinheiroEsperado } from './regras'

/** Gestor: todos os fechamentos do período, com as diferenças em destaque. */
export default function Historico() {
  const { gestor } = useGestor()
  const [per, setPer] = useState<Intervalo>(() => intervaloDe('30d'))
  const st = useAsync(() => (gestor ? historico(per.ini, per.fim) : Promise.resolve(null)), [per.ini, per.fim, gestor])

  if (!gestor) return <div className="ent"><PageHead title="Histórico do caixa" /><SoGestor /></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, fechamentos, movimentos, vendas } = st.data

  const linhas = fechamentos.map((f) => {
    const dinheiro = vendas.filter((v) => v.data === f.data).flatMap((v) => v.pagamentos).filter((p) => p.forma === 'dinheiro').reduce((s, p) => s + p.valor, 0)
    const movs = movimentos.filter((m) => m.data === f.data)
    const esperado = dinheiroEsperado(f.trocoInicial, dinheiro, movs)
    return { f, dinheiro, esperado, sangrias: movs.filter((m) => m.tipo === 'sangria').reduce((s, m) => s + m.valor, 0), ...diferencaCaixa(f.dinheiroContado, esperado) }
  }).sort((a, b) => (a.f.data < b.f.data ? 1 : -1))
  const faltas = linhas.filter((l) => l.situacao === 'falta')
  const somaDif = linhas.reduce((s, l) => s + (l.diferenca ?? 0), 0)
  // Dias com venda em dinheiro e sem caixa registrado.
  const diasComVenda = [...new Set(vendas.filter((v) => v.pagamentos.some((p) => p.forma === 'dinheiro')).map((v) => v.data))]
  const semCaixa = diasComVenda.filter((d) => d < today() && !fechamentos.some((f) => f.data === d && f.status === 'fechado')).sort()

  return (
    <div className="ent">
      <PageHead title="Histórico do caixa" sub="Fechamentos do período: quem fechou, quanto devia ter e quanto tinha na gaveta." />
      <OrigemAviso origem={origem} />
      {origem !== 'sem_migracao' && (
        <>
          <Card><PeriodoSel valor={per} onChange={setPer} padrao="30d" /></Card>
          <div className="grid g3">
            <Stat label="Dias com falta de dinheiro" value={faltas.length} tone={faltas.length ? 'bad' : undefined} hint={faltas.length ? `total ${money(faltas.reduce((s, l) => s + (l.diferenca ?? 0), 0))}` : 'nenhum'} />
            <Stat label="Saldo das diferenças" value={money(Math.round(somaDif * 100) / 100)} hint="sobras − faltas dos dias contados" />
            <Stat label="Dias com venda em dinheiro sem caixa fechado" value={semCaixa.length} tone={semCaixa.length ? 'warn' : undefined} hint={semCaixa.slice(-5).map((d) => dateBR(d).slice(0, 5)).join(', ') || undefined} />
          </div>
          <Card title="Fechamentos">
            {!linhas.length ? <Empty>Nenhum caixa registrado neste período. A cozinha/balcão registra em Fechamento de caixa.</Empty> : (
              <div className="scroll">
                <table>
                  <thead><tr><th>Dia</th><th>Fechado por</th><th className="r">Troco</th><th className="r">Vendas dinheiro</th><th className="r">Sangrias</th><th className="r">Esperado</th><th className="r">Contado</th><th className="r">Diferença</th><th>Situação</th></tr></thead>
                  <tbody>
                    {linhas.map((l) => (
                      <tr key={l.f.id} className={l.situacao === 'falta' ? 'cx-falta' : l.situacao === 'sobra' ? 'cx-sobra' : ''}>
                        <td>{dateBR(l.f.data)}</td>
                        <td>{l.f.status === 'fechado' ? `${l.f.fechadoPor ?? '—'}` : <Badge tone="warn">Aberto</Badge>}{l.f.observacao && <small className="cx-sub">{l.f.observacao}</small>}{l.f.notaGestor && <small className="cx-sub">Gestor: {l.f.notaGestor}</small>}</td>
                        <td className="r">{money(l.f.trocoInicial)}</td>
                        <td className="r">{money(l.dinheiro)}</td>
                        <td className="r">{money(l.sangrias)}</td>
                        <td className="r">{money(l.esperado)}</td>
                        <td className="r">{money(l.f.dinheiroContado)}</td>
                        <td className="r"><b>{l.diferenca == null ? '—' : money(l.diferenca)}</b></td>
                        <td><Badge tone={TOM_SITUACAO[l.situacao]}>{NOME_SITUACAO[l.situacao]}</Badge>{l.f.conferidoEm && <> <Badge tone="blue">conferido</Badge></>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="ent-mute">Abra um dia em <a href={`#/caixa/fechamento`}>Fechamento de caixa</a> para ver o detalhe e conferir. Período até {dateBR(addDays(per.fim, 0))}.</p>
            <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'caixa_fechamentos, caixa_movimentos, anotaai_eventos (vendas em dinheiro)'}</Source>
          </Card>
        </>
      )}
    </div>
  )
}
