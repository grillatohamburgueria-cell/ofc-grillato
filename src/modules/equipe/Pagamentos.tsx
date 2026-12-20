import { useEffect, useMemo, useState } from 'react'
import { Badge, Bars, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import {
  assinarMudancas, cancelarPagamento, gerarPagamento, listarColaboradores, listarEscala, listarPagamentos, listarSaidasComNomes, marcarPago,
} from './api'
import {
  calcularPagamento, custoPrevisto, dataPrevista, pagamentosNoPeriodo, periodoPreset, pixDoColaborador, primeiroNome, situacao,
  SITUACOES, TIPOS_PERIODO, type CalculoPagamento, type Periodo, type Situacao, type TipoPeriodo,
} from './pagamento'
import { FREQUENCIAS, VINCULOS, recebePorDia, type PagamentoEquipe } from './tipos'
import { CopiarPix, Pessoa } from './ui'
import './equipe.css'

const TOM_SITUACAO: Record<Situacao, 'ok' | 'warn' | 'red' | 'mute' | 'blue'> = { aberto: 'blue', atrasado: 'red', pago_auto: 'ok', pago: 'ok', cancelado: 'mute' }

export default function Pagamentos() {
  const demo = isDemo()
  const hoje = today()
  const [tipo, setTipo] = useState<TipoPeriodo>('semana_passada')
  const [livre, setLivre] = useState<Periodo>(() => periodoPreset('mes', hoje))
  const [contarPrevistos, setContarPrevistos] = useState(false)
  const [descontarFaltas, setDescontarFaltas] = useState(false)
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red' | 'info'; texto: string } | null>(null)
  const periodo = tipo === 'livre' ? livre : periodoPreset(tipo, hoje)

  const ini = [periodo.ini, addDays(hoje, -60)].sort()[0]
  const fim = [periodo.fim, addDays(hoje, 30)].sort()[1]
  const colabs = useAsync(listarColaboradores, [])
  const escala = useAsync(() => listarEscala(ini, fim), [ini, fim])
  const pags = useAsync(() => listarPagamentos(addDays(hoje, -120)), [])
  const nomes = (colabs.data ?? []).map((c) => primeiroNome(c.nome)).filter((x): x is string => !!x)
  const extrato = useAsync(() => (colabs.data ? listarSaidasComNomes(nomes) : Promise.resolve([])), [nomes.join()])
  const recarregar = () => { escala.reload(); pags.reload() }
  useEffect(() => assinarMudancas(['escala', 'pagamentos_equipe'], recarregar), [ini, fim]) // eslint-disable-line react-hooks/exhaustive-deps

  const op = { contarPrevistos, descontarFaltas }
  const calculos = useMemo(() => {
    if (!colabs.data || !escala.data) return []
    return colabs.data
      .map((c) => calcularPagamento(c, escala.data!, periodo, hoje, op))
      .filter((r) => r.colaborador.ativo || r.turnosPagos > 0 || r.diasTrabalhados > 0)
  }, [colabs.data, escala.data, periodo.ini, periodo.fim, contarPrevistos, descontarFaltas]) // eslint-disable-line react-hooks/exhaustive-deps
  const custo = useMemo(() => (colabs.data && escala.data && pags.data ? custoPrevisto(colabs.data, escala.data, pags.data, hoje) : null), [colabs.data, escala.data, pags.data, hoje])
  const porId = useMemo(() => new Map((colabs.data ?? []).map((c) => [c.id, c])), [colabs.data])

  const avisar = (tom: 'ok' | 'red' | 'info', texto: string) => { setMsg({ tom, texto }); setTimeout(() => setMsg((m) => (m?.texto === texto ? null : m)), 6000) }
  // Quem recebe por mês não tem salário "da semana": nesses períodos o cartão só mostra a referência.
  const cicloCurto = tipo === 'semana' || tipo === 'semana_passada' || tipo === 'quinzena'
  const foraDoCiclo = (r: CalculoPagamento) => cicloCurto && !recebePorDia(r.colaborador.vinculo) &&
    (r.colaborador.pagamento_frequencia === 'mensal' || (r.colaborador.pagamento_frequencia === 'quinzenal' && tipo !== 'quinzena'))
  const totalPeriodo = calculos.reduce((s, r) => s + (foraDoCiclo(r) ? 0 : r.total ?? 0), 0)
  const semDado = calculos.filter((r) => r.total == null && !foraDoCiclo(r)).length
  const abertos = (pags.data ?? []).filter((p) => ['aberto', 'atrasado'].includes(situacao(p, hoje)))

  const erro = colabs.error || escala.error || pags.error
  return (
    <div className="eq">
      <PageHead title="Pagamentos da equipe" sub="Quanto pagar a cada pessoa no período, pela escala e pelo salário. Ao gerar, o pagamento vira conta a pagar e entra na projeção de caixa; a baixa acontece sozinha quando o Pix aparece no extrato." />
      {demo && <Notice tone="info">Dados de exemplo (nomes inventados). No modo demonstração nada é gravado.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}
      {erro && <ErrorBox error={erro} />}
      {!erro && (!colabs.data || !escala.data || !pags.data) && <Loading />}

      {colabs.data && escala.data && pags.data && custo && (
        <>
          <div className="grid g4">
            <Stat label={`A pagar no período (${dateBR(periodo.ini).slice(0, 5)} a ${dateBR(periodo.fim).slice(0, 5)})`} value={money(totalPeriodo)}
              hint={semDado ? `${semDado} pessoa(s) sem valor cadastrado ficam de fora` : 'ainda não gerado'} tone={semDado ? 'warn' : undefined} />
            <Stat label="Pagamentos gerados em aberto" value={money(abertos.reduce((s, p) => s + p.valor, 0))}
              hint={`${abertos.length} pagamento(s)${abertos.some((p) => situacao(p, hoje) === 'atrasado') ? ', algum atrasado' : ''}`}
              tone={abertos.some((p) => situacao(p, hoje) === 'atrasado') ? 'bad' : undefined} />
            <Stat label="Custo da equipe nos próximos 30 dias" value={money(custo.total)} tone="hero" hint={`${dateBR(custo.ini).slice(0, 5)} a ${dateBR(custo.fim)}`} />
          </div>

          <section className="section">
            <div className="eq-barra">
              <div className="tabs" role="tablist" aria-label="Período">
                {(Object.keys(TIPOS_PERIODO) as TipoPeriodo[]).map((t) => (
                  <button key={t} role="tab" aria-selected={tipo === t} onClick={() => setTipo(t)}>{TIPOS_PERIODO[t]}</button>
                ))}
              </div>
              {tipo === 'livre' && (
                <div className="eq-nav">
                  <label className="field eq-inline">De<input type="date" value={livre.ini} onChange={(e) => e.target.value && setLivre({ ...livre, ini: e.target.value })} /></label>
                  <label className="field eq-inline">até<input type="date" value={livre.fim} onChange={(e) => e.target.value && setLivre({ ...livre, fim: e.target.value })} /></label>
                </div>
              )}
            </div>
            <div className="eq-opcoes">
              <label className="eq-check"><input type="checkbox" checked={contarPrevistos} onChange={(e) => setContarPrevistos(e.target.checked)} /> Contar dias previstos que já passaram (sem marcação) como trabalhados</label>
              <label className="eq-check"><input type="checkbox" checked={descontarFaltas} onChange={(e) => setDescontarFaltas(e.target.checked)} /> Descontar faltas de quem tem salário (salário ÷ 30 por falta)</label>
            </div>
            {periodo.fim < periodo.ini && <Notice tone="red">A data final está antes da inicial.</Notice>}
            {calculos.length === 0 ? <Empty>Nenhum colaborador ativo. Cadastre em Equipe › Colaboradores.</Empty> : (
              <div className="grid g3">
                {calculos.map((r) => (
                  <CartaoPagamento key={r.colaborador.id} r={r} foraDoCiclo={foraDoCiclo(r)} jaGerados={pagamentosNoPeriodo(pags.data!, r.colaborador.id, periodo)}
                    onGerado={(t) => { avisar('ok', t); recarregar() }} onErro={(t) => avisar('red', t)} />
                ))}
              </div>
            )}
          </section>

          <section className="section">
            <Card title="Pagamentos gerados" sub="Em aberto e pagos nos últimos 120 dias. “Baixa pelo extrato” = o banco achou a saída do mesmo valor perto da data prevista.">
              {pags.data.length === 0 ? <Empty>Nenhum pagamento gerado ainda. Use “Gerar pagamento” acima.</Empty> : (
                <div className="scroll">
                  <table>
                    <thead><tr><th>Pessoa</th><th>Período</th><th className="r">Valor</th><th>Previsto</th><th>Situação</th><th>Pago em</th><th></th></tr></thead>
                    <tbody>
                      {pags.data.map((p) => {
                        const c = porId.get(p.colaborador_id)
                        const s = situacao(p, hoje)
                        return (
                          <tr key={p.id}>
                            <td>{c ? <Pessoa c={c} /> : '—'}</td>
                            <td className="num eq-nowrap">{dateBR(p.periodo_ini).slice(0, 5)}–{dateBR(p.periodo_fim).slice(0, 5)}/{p.periodo_fim.slice(2, 4)}</td>
                            <td className="r">{money(p.valor)}</td>
                            <td className="num">{dateBR(p.data_prevista)}</td>
                            <td><Badge tone={TOM_SITUACAO[s]}>{SITUACOES[s]}</Badge></td>
                            <td className="num">{dateBR(p.data_pagamento ?? p.conta?.data_pagamento)}</td>
                            <td className="eq-nowrap"><AcoesPagamento p={p} s={s} onFeito={(t) => { avisar('ok', t); recarregar() }} onErro={(t) => avisar('red', t)} /></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>

          <section className="section grid g2">
            <Card title="Custo da equipe nos próximos 30 dias" sub="O que vai sair do caixa com a equipe. Só os pagamentos gerados já estão nas contas a pagar (e na projeção de caixa).">
              <Bars rows={[
                { label: 'Já gerados', value: custo.porTipo.gerado, text: money(custo.porTipo.gerado), tone: 'ok' },
                { label: 'Trabalhado não pago', value: custo.porTipo.devido, text: money(custo.porTipo.devido), tone: 'red' },
                { label: 'Previsto na escala', value: custo.porTipo.escala, text: money(custo.porTipo.escala), tone: 'warn' },
                { label: 'Salários a gerar', value: custo.porTipo.salario, text: money(custo.porTipo.salario), tone: 'warn' },
              ]} />
              {custo.porTipo.devido + custo.porTipo.escala + custo.porTipo.salario > 0 && (
                <p className="eq-mute">{money(custo.porTipo.devido + custo.porTipo.escala + custo.porTipo.salario)} ainda não estão na projeção de caixa: gere os pagamentos quando fechar cada período.</p>
              )}
              <details>
                <summary>Por pessoa</summary>
                <div className="scroll">
                  <table>
                    <tbody>
                      {[...new Set(custo.itens.map((i) => i.colaboradorId))].map((id) => {
                        const c = porId.get(id)
                        const its = custo.itens.filter((i) => i.colaboradorId === id)
                        const tot = its.reduce((s, i) => s + (i.valor ?? 0), 0)
                        return <tr key={id}><td>{c ? <Pessoa c={c} sub={`${its.length} item(ns)`} /> : id}</td><td className="r">{money(tot)}</td></tr>
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
              {custo.lacunas.length > 0 && <ul className="eq-lacunas">{custo.lacunas.map((l) => <li key={l}>{l}</li>)}</ul>}
            </Card>

            <Card title="Pix no extrato (últimos 60 dias)" sub="Saídas com o primeiro nome da pessoa na descrição. Só para conferir; não altera nada.">
              {extrato.loading && !extrato.data ? <Loading /> : extrato.error ? <ErrorBox error={extrato.error} /> : (
                <div className="eq-pix-lista">
                  {colabs.data.filter((c) => c.ativo).map((c) => {
                    const movs = pixDoColaborador(c.nome, extrato.data ?? [])
                    const pn = primeiroNome(c.nome)
                    return (
                      <details key={c.id}>
                        <summary><Pessoa c={c} sub={!pn ? 'primeiro nome curto ou genérico: não dá para buscar no extrato' : `${movs.length} Pix · ${money(Math.abs(movs.reduce((s, m) => s + m.valor, 0)))}`} /></summary>
                        {movs.length === 0 ? <p className="eq-mute">{pn ? `Nenhuma saída com “${pn}” na descrição.` : 'Sem busca.'}</p> : (
                          <table>
                            <tbody>
                              {movs.map((m) => <tr key={m.id}><td className="num">{dateBR(m.data)}</td><td>{m.descricao}</td><td className="r">{money(-m.valor)}</td></tr>)}
                            </tbody>
                          </table>
                        )}
                      </details>
                    )
                  })}
                </div>
              )}
            </Card>
          </section>
          <Source>colaboradores, escala, pagamentos_equipe, contas_a_pagar (origem “equipe”) e extrato_bancario (somente leitura). Diaristas, freelancers e motoboys: turnos marcados como presente × diária (ou o valor do dia). Mensalistas: salário proporcional aos dias do período.</Source>
        </>
      )}
    </div>
  )
}

function CartaoPagamento({ r, foraDoCiclo, jaGerados, onGerado, onErro }: { r: CalculoPagamento; foraDoCiclo: boolean; jaGerados: PagamentoEquipe[]; onGerado: (t: string) => void; onErro: (t: string) => void }) {
  const c = r.colaborador
  const sugerida = dataPrevista(c, r.periodo.fim)
  const [data, setData] = useState(sugerida)
  const [gerando, setGerando] = useState(false)
  useEffect(() => setData(sugerida), [sugerida])
  const mensalJaGerado = !recebePorDia(c.vinculo) && jaGerados.length > 0
  const podeGerar = r.total != null && r.total > 0 && !mensalJaGerado && !foraDoCiclo

  const gerar = async () => {
    if (!podeGerar) return
    if (!confirm(`Gerar pagamento de ${money(r.total)} para ${c.nome}, previsto para ${dateBR(data)}?`)) return
    setGerando(true)
    try {
      await gerarPagamento(r, data, null)
      onGerado(`Pagamento de ${c.nome} gerado: ${money(r.total)} para ${dateBR(data)}. Já está nas contas a pagar.`)
    } catch (e) { onErro(`Não foi possível gerar: ${(e as Error).message}`) } finally { setGerando(false) }
  }

  return (
    <div className="card eq-pag" style={{ ['--c' as string]: c.cor ?? 'var(--mute)' }}>
      <header>
        <Pessoa c={c} sub={`${c.funcao ? `${c.funcao} · ` : ''}${VINCULOS[c.vinculo]} · ${FREQUENCIAS[c.pagamento_frequencia]}`} />
      </header>
      <div className={`eq-pag-total ${foraDoCiclo ? 'ref' : ''}`}>
        <span className="num">{foraDoCiclo ? 'Recebe por mês' : money(r.total)}</span>
        {foraDoCiclo && <small>Proporcional a este período: {money(r.total)}. Escolha “Este mês” ou “Mês passado” para gerar o salário.</small>}
        <small>{r.regra}{recebePorDia(c.vinculo) && c.valor_diaria != null ? ` de ${money(c.valor_diaria)}` : !recebePorDia(c.vinculo) && c.salario_mensal != null ? ` (${money(c.salario_mensal)}/mês)` : ''}</small>
      </div>
      <ul className="eq-pag-dias">
        <li><b>{r.diasTrabalhados}</b> trabalhado(s)</li>
        <li className={r.faltas ? 'ruim' : ''}><b>{r.faltas}</b> falta(s)</li>
        <li><b>{r.folgas}</b> folga(s)</li>
        {r.afastamentos > 0 && <li><b>{r.afastamentos}</b> férias/atestado</li>}
        {r.futuros > 0 && <li><b>{r.futuros}</b> ainda por vir</li>}
      </ul>
      {r.descontoFaltas > 0 && <p className="eq-mute">Desconto de faltas: −{money(r.descontoFaltas)}</p>}
      {r.lacunas.map((l) => <Notice key={l}>{l}</Notice>)}
      {jaGerados.length > 0 && (
        <p className="eq-mute">Já gerado neste período: {jaGerados.map((p) => `${money(p.valor)} (${dateBR(p.periodo_ini).slice(0, 5)}–${dateBR(p.periodo_fim).slice(0, 5)})`).join(', ')}
          {r.jaPagos > 0 && ` · ${r.jaPagos} turno(s) já pagos não entram de novo`}</p>
      )}
      <CopiarPix chave={c.chave_pix} />
      <div className="eq-pag-acoes">
        <label className="field eq-inline">Pagar em<input type="date" value={data} onChange={(e) => e.target.value && setData(e.target.value)} /></label>
        <button className="btn" onClick={gerar} disabled={!podeGerar || gerando}
          title={foraDoCiclo ? 'Gere o salário pelo período do mês' : mensalJaGerado ? 'O salário deste período já foi gerado' : r.total == null ? 'Falta cadastrar o valor' : !r.total ? 'Nada a pagar no período' : undefined}>
          {gerando ? 'Gerando…' : mensalJaGerado ? 'Já gerado' : foraDoCiclo ? 'Fora do ciclo' : 'Gerar pagamento'}
        </button>
      </div>
    </div>
  )
}

function AcoesPagamento({ p, s, onFeito, onErro }: { p: PagamentoEquipe; s: Situacao; onFeito: (t: string) => void; onErro: (t: string) => void }) {
  if (s !== 'aberto' && s !== 'atrasado') return null
  const pagar = async () => {
    const d = prompt('Data do pagamento (DD/MM/AAAA):', dateBR(today()))
    if (!d) return
    const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
    if (!m) return onErro('Data inválida. Use DD/MM/AAAA.')
    try { await marcarPago(p, `${m[3]}-${m[2]}-${m[1]}`); onFeito('Pagamento marcado como pago.') } catch (e) { onErro((e as Error).message) }
  }
  const cancelar = async () => {
    if (!confirm('Cancelar este pagamento? A conta a pagar também é cancelada e os dias voltam a ficar em aberto para um novo cálculo.')) return
    try { await cancelarPagamento(p); onFeito('Pagamento cancelado.') } catch (e) { onErro((e as Error).message) }
  }
  return (
    <span className="eq-acoes">
      <button className="btn ghost eq-mini" onClick={pagar}>Marcar pago</button>
      <button className="btn ghost eq-mini" onClick={cancelar}>Cancelar</button>
    </span>
  )
}
