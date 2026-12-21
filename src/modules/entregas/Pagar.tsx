import { useState } from 'react'
import { dateBR, money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { carregarPeriodo, gerarPagamento, naoPaga } from './api'
import { calcularEntregador } from './regras'
import { erroMsg, intervaloDe, OrigemAviso, PeriodoSel, SoGestor, useGestor, type Intervalo } from './ui'

/** Gestor: quanto pagar a cada entregador no período e gerar o pagamento. */
export default function Pagar() {
  const { gestor } = useGestor()
  const [per, setPer] = useState<Intervalo>(() => intervaloDe('semana_passada'))
  const [dataPag, setDataPag] = useState(today())
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<string>()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const st = useAsync(() => (gestor ? carregarPeriodo(per.ini, per.fim) : Promise.resolve(null)), [per.ini, per.fim, gestor])

  if (!gestor) return <div className="ent"><PageHead title="Pagar entregadores" /><SoGestor /></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, entregas, regras, motoboys, pagamentos } = st.data
  const pendentes = entregas.filter((e) => e.quemEntregou === 'loja' && naoPaga(e, pagamentos))
  const calculos = motoboys
    .map((m) => ({ m, c: calcularEntregador(m.id, pendentes, regras) }))
    .filter((x) => x.c.entregas > 0)
  const total = calculos.reduce((s, x) => s + x.c.total, 0)
  const doPeriodo = pagamentos.filter((p) => p.periodoFim >= per.ini && p.periodoIni <= per.fim && p.status !== 'cancelado')
  const semEntregador = entregas.filter((e) => e.quemEntregou === 'loja' && !e.colaboradorId).length

  const gerar = async (x: (typeof calculos)[number]) => {
    setErro(undefined); setMsg(undefined); setOcupado(x.m.id)
    try {
      const datas = x.c.dias.map((d) => d.data)
      await gerarPagamento({
        colaborador: { id: x.m.id, nome: x.m.nome }, ini: datas[0], fim: datas[datas.length - 1], valor: x.c.total, dataPrevista: dataPag,
        porEntrega: x.c.porEntrega, observacao: x.c.semValor ? `${x.c.semValor} entrega(s) sem valor ficaram de fora` : null,
      })
      setMsg(`Pagamento de ${money(x.c.total)} para ${x.m.nome} criado. Ele entra em Contas a pagar e na Equipe, e é dado como pago sozinho quando o Pix aparecer no extrato.`)
      st.reload()
    } catch (e) { setErro(erroMsg(e)) } finally { setOcupado(null) }
  }

  return (
    <div className="ent">
      <PageHead title="Pagar entregadores" sub="Quanto cada motoboy tem a receber pelas entregas marcadas e ainda não pagas, pela regra de cada um." />
      <OrigemAviso origem={origem} />
      {origem !== 'sem_migracao' && (
        <>
          <Card><PeriodoSel valor={per} onChange={setPer} padrao="semana_passada" /></Card>
          {erro && <Notice tone="red">{erro}</Notice>}
          {msg && <Notice tone="ok">{msg}</Notice>}
          <div className="grid g3">
            <Stat label="A pagar no período (entregas não pagas)" value={money(total)} tone={total > 0 ? 'warn' : undefined} hint={`${pendentes.length} entrega(s) feitas pela loja`} />
            <Stat label="Já gerado no período" value={money(doPeriodo.reduce((s, p) => s + p.valor, 0))} hint={`${doPeriodo.length} pagamento(s)`} />
            <Stat label="Entregas feitas pelo iFood" value={entregas.filter((e) => e.quemEntregou === 'plataforma').length} hint="não custam motoboy para a loja" />
          </div>
          {semEntregador > 0 && <Notice>{semEntregador} entrega(s) sem entregador definido.</Notice>}

          <Card title="A pagar por entregador">
            <label className="field ent-curto">Data do pagamento (Pix)<input type="date" value={dataPag} onChange={(e) => e.target.value && setDataPag(e.target.value)} /></label>
            {!calculos.length ? (
              <Empty>Nenhuma entrega a pagar neste período. Confira se as entregas foram marcadas em <a href="#/entregas/dia">Entregas do dia</a>.</Empty>
            ) : calculos.map(({ m, c }) => (
              <div key={m.id} className="ent-bloco">
                <div className="ent-bloco-topo">
                  <div><b>{m.nome}</b><small>{c.entregas} entrega(s) em {c.dias.length} dia(s){m.chavePix ? ` · Pix: ${m.chavePix}` : ''}</small></div>
                  <b className="ent-valor">{money(c.total)}</b>
                </div>
                {c.semRegra && <Notice tone="red">Sem regra de pagamento em parte dos dias: essas entregas ficaram sem valor. Cadastre em <a href="#/entregas/entregadores">Entregadores e regras</a>.</Notice>}
                {!c.semRegra && c.semValor > 0 && <Notice>{c.semValor} entrega(s) sem valor (falta distância ou o bairro não está na tabela e não há valor padrão). Não entram no total.</Notice>}
                <div className="scroll">
                  <table>
                    <thead><tr><th>Dia</th><th className="r">Entregas</th><th className="r">Diária</th><th className="r">Entregas (R$)</th><th className="r">Total</th></tr></thead>
                    <tbody>
                      {c.dias.map((d) => (
                        <tr key={d.data}><td>{dateBR(d.data)}{d.semValor ? <> <Badge tone="warn">{d.semValor} sem valor</Badge></> : null}</td><td className="r">{d.entregas}</td><td className="r">{money(d.diaria)}</td><td className="r">{money(d.valorEntregas)}</td><td className="r"><b>{money(d.total)}</b></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className="btn" disabled={ocupado === m.id || !(c.total > 0)} onClick={() => gerar({ m, c })}>Gerar pagamento de {money(c.total)}</button>
              </div>
            ))}
            <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'entregas, entregas_regras, colaboradores, pagamentos_equipe'}</Source>
          </Card>

          <Card title="Pagamentos gerados" sub="Pago = o Pix apareceu no extrato (baixa automática) ou alguém marcou na Equipe. Pagou em dinheiro do caixa? Registre a sangria no Fechamento de caixa e marque como pago na Equipe.">
            {!doPeriodo.length ? <Empty>Nenhum pagamento de entregas neste período.</Empty> : (
              <div className="scroll">
                <table>
                  <thead><tr><th>Entregador</th><th>Período</th><th>Previsto</th><th className="r">Valor</th><th>Situação</th></tr></thead>
                  <tbody>
                    {doPeriodo.map((p) => (
                      <tr key={p.id}>
                        <td>{motoboys.find((m) => m.id === p.colaboradorId)?.nome ?? '—'}</td>
                        <td>{dateBR(p.periodoIni).slice(0, 5)} a {dateBR(p.periodoFim)}</td>
                        <td>{dateBR(p.dataPrevista)}</td>
                        <td className="r">{money(p.valor)}</td>
                        <td>{p.status === 'pago' ? <Badge tone="ok">Pago {p.dataPagamento ? dateBR(p.dataPagamento) : ''}</Badge> : <Badge tone="warn">Em aberto</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
