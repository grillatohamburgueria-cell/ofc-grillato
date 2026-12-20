import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../../lib/format'
import { pagarReceber, type CompromissoDetalhe } from '../api'
import { AvisoDemo, Lacunas, ORIGEM_LABEL, Rodape, StatusBadge } from '../partes'

const soma = (l: CompromissoDetalhe[]) => l.reduce((s, c) => s + c.valor, 0)

function Tabela({ itens, vazio, hoje }: { itens: CompromissoDetalhe[]; vazio: string; hoje: string }) {
  if (!itens.length) return <Empty>{vazio}</Empty>
  return (
    <div className="scroll">
      <table className="fin-resp">
        <thead><tr><th>Descrição</th><th>Vencimento</th><th>Categoria</th><th>Forma</th><th>Situação e origem</th><th className="r">Valor</th></tr></thead>
        <tbody>
          {itens.map((c) => {
            const dias = Math.round((new Date(c.vencimento).getTime() - new Date(hoje).getTime()) / 86400000)
            return (
              <tr key={c.id}>
                <td className="main">{c.descricao}{c.nota && <span className="fin-nota">{c.nota}</span>}</td>
                <td className="num nw" data-l="Vence">
                  {dateBR(c.vencimento)} <span className="fin-sub">({dias === 0 ? 'hoje' : dias < 0 ? `há ${-dias} dia(s)` : `em ${dias} dia(s)`})</span>
                </td>
                <td data-l="Categoria">{c.categoria ?? <span className="fin-sub">sem categoria</span>}</td>
                <td data-l="Forma">{c.formaPagamento ?? '—'}</td>
                <td><StatusBadge c={c} /> <span className="fin-sub">{ORIGEM_LABEL[c.origem] ?? c.origem}</span></td>
                <td className="r">{money(c.valor)}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot><tr><th colSpan={5}>Total ({itens.length})</th><th className="r">{money(soma(itens))}</th></tr></tfoot>
      </table>
    </div>
  )
}

export default function PagarReceber() {
  const hoje = today()
  const { data, error, loading } = useAsync(() => pagarReceber(hoje), [hoje])
  const [aba, setAba] = useState<'pagar' | 'receber' | 'plano'>('pagar')

  return (
    <>
      <PageHead title="Contas a pagar e receber" sub="O que está atrasado, o que vence nos próximos dias e os custos fixos que o plano prevê." />
      <AvisoDemo />
      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (() => {
        const atrasadas = data.aPagar.filter((c) => c.status === 'atrasado')
        const em7 = addDays(hoje, 7), em30 = addDays(hoje, 30)
        const prox7 = data.aPagar.filter((c) => c.status === 'aberto' && c.vencimento <= em7)
        const prox30Plano = data.previstos.filter((c) => c.vencimento <= em30)
        const abertas = data.aPagar.filter((c) => c.status === 'aberto').sort((a, b) => a.vencimento.localeCompare(b.vencimento))
        const recAtrasado = data.aReceber.filter((c) => c.status === 'atrasado')
        return (
          <div className="fin-stack" style={{ marginTop: 14 }}>
            <div className="grid g4">
              <Stat label="A pagar atrasado" value={money(soma(atrasadas))} hint={`${atrasadas.length} conta(s) vencida(s)`} tone={atrasadas.length ? 'bad' : 'good'} />
              <Stat label="Vence nos próximos 7 dias" value={money(soma(prox7))} hint={`${prox7.length} conta(s) lançada(s)`} tone={prox7.length ? 'warn' : undefined} />
              <Stat label="Custos fixos previstos (30 dias)" value={money(soma(prox30Plano))} hint="pelo plano, ainda não lançados" />
              <Stat
                label="A receber em aberto"
                value={data.aReceber.length ? money(soma(data.aReceber)) : '—'}
                hint={data.aReceber.length ? `${recAtrasado.length} atrasado(s)` : 'nada lançado a receber'}
              />
            </div>

            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={aba === 'pagar'} onClick={() => setAba('pagar')}>A pagar ({data.aPagar.length})</button>
              <button role="tab" aria-selected={aba === 'receber'} onClick={() => setAba('receber')}>A receber ({data.aReceber.length})</button>
              <button role="tab" aria-selected={aba === 'plano'} onClick={() => setAba('plano')}>Previsto pelo plano ({data.previstos.length})</button>
            </div>

            {aba === 'pagar' && (
              <>
                <Card title="Atrasadas" sub="Vencidas e sem baixa. Na projeção de caixa entram no dia de hoje.">
                  <Tabela itens={atrasadas} hoje={hoje} vazio="Nenhuma conta a pagar atrasada." />
                </Card>
                <Card title="Próximos vencimentos" sub="Contas lançadas em aberto, da mais próxima para a mais distante.">
                  <Tabela itens={abertas} hoje={hoje} vazio="Nenhuma conta a pagar em aberto lançada." />
                </Card>
              </>
            )}
            {aba === 'receber' && (
              <Card title="A receber" sub="Valores lançados que ainda não caíram na conta.">
                <Tabela
                  itens={[...data.aReceber].sort((a, b) => a.vencimento.localeCompare(b.vencimento))}
                  hoje={hoje}
                  vazio="Nenhum valor a receber lançado. Repasses do iFood e de cartão aparecem no fluxo de caixa pela conciliação, quando disponíveis."
                />
              </Card>
            )}
            {aba === 'plano' && (
              <Card title="Previsto pelo plano de custos fixos" sub="Compromissos recorrentes previstos para os próximos 60 dias. Não são contas lançadas: servem para a projeção.">
                <Tabela itens={data.previstos} hoje={hoje} vazio="Nenhum custo fixo ativo no plano." />
              </Card>
            )}

            <Lacunas itens={data.lacunas} />
            <Rodape fontes={data.fontes} />
          </div>
        )
      })()}
    </>
  )
}
