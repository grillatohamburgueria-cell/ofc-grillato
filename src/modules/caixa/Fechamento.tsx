import { useEffect, useState } from 'react'
import { addDays, dateBR, money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { DiaNav, erroMsg, gravarQuem, lerQuem, OrigemAviso, useGestor } from '../entregas/ui'
import { addMovimento, carregarCaixa, conferirCaixa, entradasBanco, reabrirCaixa, removerMovimento, salvarCaixa, vendas, type Fechamento as F } from './api'
import {
  conferirBanco, diferencaCaixa, dinheiroEsperado, NOME_DESTINO, NOME_FORMA, NOME_STATUS_BANCO, previsao, r2, somarPorForma, tipoEntradaBanco,
  type Destino, type StatusBanco, type VendaDia,
} from './regras'

const num = (s: string) => { const t = s.trim().replace(/\./g, '').replace(',', '.'); if (!t) return null; const v = Number(t); return Number.isFinite(v) && v >= 0 ? v : NaN }
const txt = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','))
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')

export const TOM_SITUACAO = { ok: 'ok', sobra: 'warn', falta: 'red', sem_contagem: 'mute', sem_troco: 'mute' } as const
export const NOME_SITUACAO = { ok: 'Bateu', sobra: 'Sobrou', falta: 'Faltou', sem_contagem: 'Sem contagem', sem_troco: 'Sem troco inicial' } as const
const TOM_BANCO: Record<StatusBanco, 'ok' | 'red' | 'warn' | 'mute' | 'blue'> = { caiu: 'ok', diferente: 'warn', nao_caiu: 'red', nao_venceu: 'blue', sem_extrato: 'mute', sem_previsao: 'mute' }

export default function Fechamento() {
  const { gestor: gestorReal, demo } = useGestor()
  const [verComoCozinha, setVerComoCozinha] = useState(false)
  const gestor = gestorReal && !verComoCozinha
  const [data, setData] = useState(today())
  const [quem, setQuem] = useState(lerQuem)
  const [form, setForm] = useState({ troco: '', contado: '', obs: '' })
  const [mov, setMov] = useState({ tipo: 'sangria' as 'sangria' | 'suprimento', valor: '', motivo: '' })
  const [nota, setNota] = useState('')
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<string>()
  const st = useAsync(() => carregarCaixa(data), [data])
  // Gestor: vendas de 6 dias antes (vendas do fim de semana caem juntas no banco) e entradas do banco até 10 dias depois.
  const gt = useAsync(async () => (gestor ? Promise.all([vendas(addDays(data, -6), data), entradasBanco(data, addDays(data, 10))]) : null), [data, gestor])

  const f = st.data?.fechamento ?? null
  useEffect(() => {
    setForm({ troco: txt(f?.trocoInicial), contado: txt(f?.dinheiroContado), obs: f?.observacao ?? '' })
    setNota(f?.notaGestor ?? '')
  }, [f?.id, f?.trocoInicial, f?.dinheiroContado, f?.observacao, f?.notaGestor, data])

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, movimentos } = st.data
  const fechado = f?.status === 'fechado'
  const travado = fechado && !gestor

  const rodar = async (fn: () => Promise<void>, ok?: string) => {
    setErro(undefined); setMsg(undefined)
    try { await fn(); if (ok) setMsg(ok); st.reload() } catch (e) { setErro(erroMsg(e)) }
  }
  const dados = () => {
    const troco = num(form.troco), contado = num(form.contado)
    if (Number.isNaN(troco) || Number.isNaN(contado)) throw new Error('Valor inválido. Use números, ex.: 150,50')
    return { trocoInicial: troco, dinheiroContado: contado, abertoPor: f?.abertoPor ?? (quem.trim() || null), observacao: form.obs }
  }
  const salvar = (fechar: boolean) => rodar(async () => {
    if (quem.trim()) gravarQuem(quem.trim())
    await salvarCaixa(data, f, dados(), fechar ? { por: quem } : null)
  }, fechar ? undefined : 'Salvo.')
  const incluirMov = () => rodar(async () => {
    const v = num(mov.valor)
    if (v == null || Number.isNaN(v)) throw new Error('Informe o valor.')
    await addMovimento(data, mov.tipo, v, mov.motivo, quem)
    setMov({ ...mov, valor: '', motivo: '' })
  })

  // ── Conferência (gestor)
  const vendasTodas: VendaDia[] = gt.data?.[0] ?? []
  const banco = gt.data?.[1] ?? null
  const doDia = vendasTodas.filter((v) => v.data === data)
  const porForma = somarPorForma(doDia)
  const vendasDinheiro = porForma.find((x) => x.forma === 'dinheiro')?.valor ?? 0
  const esperado = dinheiroEsperado(f?.trocoInicial ?? num(form.troco) ?? null, vendasDinheiro, movimentos)
  const contadoAtual = f?.dinheiroContado ?? (Number.isNaN(num(form.contado)) ? null : num(form.contado))
  const dif = diferencaCaixa(contadoAtual, esperado)
  const sangrias = movimentos.filter((m) => m.tipo === 'sangria').reduce((s, m) => s + m.valor, 0)
  const suprimentos = movimentos.filter((m) => m.tipo === 'suprimento').reduce((s, m) => s + m.valor, 0)

  // Previsto x banco, por data em que deve cair (somando vendas de outros dias que caem junto).
  const linhasBanco = (() => {
    type L = { destino: Destino; dataPrevista: string | null; doDia: number; total: number; recebido: number | null; status: StatusBanco; outrosDias: string[] }
    const chaves = new Map<string, L>()
    for (const v of doDia) for (const p of v.pagamentos) {
      const pv = previsao(p.forma, data)
      if (pv.destino === 'gaveta') continue
      const k = `${pv.destino}|${pv.dataPrevista}`
      const l = chaves.get(k) ?? { destino: pv.destino, dataPrevista: pv.dataPrevista, doDia: 0, total: 0, recebido: null, status: 'sem_previsao', outrosDias: [] }
      l.doDia += p.valor
      chaves.set(k, l)
    }
    for (const l of chaves.values()) {
      if (l.destino === 'maquininha' || l.destino === 'online_anotaai') {
        const dias = new Set<string>()
        for (const v of vendasTodas) for (const p of v.pagamentos) {
          const pv = previsao(p.forma, v.data)
          if (pv.destino === l.destino && pv.dataPrevista === l.dataPrevista) { l.total += p.valor; if (v.data !== data) dias.add(v.data) }
        }
        l.outrosDias = [...dias].sort()
        const temExtrato = banco && l.dataPrevista && banco.ultimaData && l.dataPrevista <= banco.ultimaData
        l.recebido = temExtrato ? r2(banco!.itens.filter((e) => e.data === l.dataPrevista && tipoEntradaBanco(e.descricao) === l.destino).reduce((s, e) => s + e.valor, 0)) : null
        l.status = conferirBanco(l.total, l.dataPrevista, l.recebido, today())
      } else if (l.destino === 'repasse_ifood') {
        l.total = l.doDia
        l.status = l.dataPrevista && l.dataPrevista > today() ? 'nao_venceu' : 'sem_previsao'
      }
      l.doDia = r2(l.doDia); l.total = r2(l.total)
    }
    return [...chaves.values()]
  })()
  const naoInformado = porForma.find((x) => x.forma === 'nao_informado')

  return (
    <div className="ent">
      <PageHead title="Fechamento de caixa" sub="No fim do dia: troco inicial, sangrias, e quanto dinheiro tem na gaveta. O gestor confere com as vendas e com o banco." />
      <OrigemAviso origem={origem} />
      {demo && gestorReal && (
        <label className="ent-mute"><input type="checkbox" checked={verComoCozinha} onChange={(e) => setVerComoCozinha(e.target.checked)} /> Demonstração: ver como a cozinha/balcão vê (sem o esperado)</label>
      )}
      {origem !== 'sem_migracao' && (
        <>
          <Card>
            <div className="ent-topo">
              <DiaNav data={data} setData={setData} />
              <label className="field ent-quem">Quem está no caixa<input value={quem} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" maxLength={60} /></label>
            </div>
            {fechado
              ? <Notice tone="ok">Caixa fechado por <b>{f?.fechadoPor ?? '—'}</b> em {quando(f?.fechadoEm ?? null)}.{!gestor && ' Para corrigir, fale com o gestor.'}</Notice>
              : f ? <Notice tone="info">Caixa aberto{f.abertoPor ? ` por ${f.abertoPor}` : ''}. Feche no fim do expediente.</Notice> : <Notice tone="info">Caixa deste dia ainda não foi aberto. Comece informando o troco inicial.</Notice>}
            {erro && <Notice tone="red">{erro}</Notice>}
            {msg && <Notice tone="ok">{msg}</Notice>}
          </Card>

          <Card title="Gaveta">
            <div className="ent-form">
              <label className="field">Troco inicial (R$)<input inputMode="decimal" value={form.troco} disabled={travado} onChange={(e) => setForm({ ...form, troco: e.target.value })} placeholder="ex.: 100" /></label>
              <label className="field">Dinheiro contado no fim (R$)<input inputMode="decimal" value={form.contado} disabled={travado} onChange={(e) => setForm({ ...form, contado: e.target.value })} placeholder="conte notas e moedas" /></label>
              <label className="field">Observação<input value={form.obs} disabled={travado} onChange={(e) => setForm({ ...form, obs: e.target.value })} maxLength={300} /></label>
            </div>
            {!travado && (
              <div className="ent-linha ent-acoes">
                <button className="btn ghost" onClick={() => salvar(false)}>Salvar</button>
                {!fechado && <button className="btn" onClick={() => salvar(true)}>Fechar o caixa</button>}
                {fechado && gestor && f && <button className="btn ghost" onClick={() => rodar(() => reabrirCaixa(f), 'Caixa reaberto.')}>Reabrir caixa</button>}
              </div>
            )}

            <h4 className="cx-h4">Sangrias e suprimentos</h4>
            <p className="ent-mute">Sangria = dinheiro que saiu da gaveta (pagar motoboy, depósito, compra). Suprimento = dinheiro que entrou (troco extra).</p>
            {movimentos.length ? (
              <ul className="ent-lista">
                {movimentos.map((m) => (
                  <li key={m.id} className="feito">
                    <div className="ent-ped"><b>{m.tipo === 'sangria' ? '− Sangria' : '+ Suprimento'} {money(m.valor)}</b><span>{m.motivo ?? 'sem motivo'}</span><small>{m.registradoPor ?? '—'} · {quando(m.criadoEm)}</small></div>
                    {!travado && <button className="btn ghost" onClick={() => rodar(() => removerMovimento(m))}>Apagar</button>}
                  </li>
                ))}
              </ul>
            ) : <p className="ent-mute">Nenhuma neste dia.</p>}
            {!travado && (
              <div className="ent-form">
                <label className="field">Tipo
                  <select value={mov.tipo} onChange={(e) => setMov({ ...mov, tipo: e.target.value as 'sangria' | 'suprimento' })}>
                    <option value="sangria">Sangria (saiu)</option>
                    <option value="suprimento">Suprimento (entrou)</option>
                  </select>
                </label>
                <label className="field">Valor (R$)<input inputMode="decimal" value={mov.valor} onChange={(e) => setMov({ ...mov, valor: e.target.value })} /></label>
                <label className="field">Motivo<input value={mov.motivo} onChange={(e) => setMov({ ...mov, motivo: e.target.value })} maxLength={120} placeholder="ex.: pagamento motoboy" /></label>
                <div className="ent-linha"><button className="btn ghost" onClick={incluirMov}>+ Incluir</button></div>
              </div>
            )}
          </Card>

          {gestor && (
            <>
              <Card title="Conferência do dinheiro" sub="Esperado = troco inicial + vendas em dinheiro + suprimentos − sangrias. A cozinha não vê este quadro (contagem às cegas).">
                {gt.loading && !gt.data ? <Loading /> : gt.error ? <ErrorBox error={gt.error} /> : (
                  <>
                    <div className="grid g4">
                      <Stat label="Vendas em dinheiro" value={money(vendasDinheiro)} hint={`${porForma.find((x) => x.forma === 'dinheiro')?.pedidos ?? 0} pedido(s)`} />
                      <Stat label="Sangrias / suprimentos" value={`${money(sangrias)} / ${money(suprimentos)}`} />
                      <Stat label="Esperado na gaveta" value={money(esperado)} hint={esperado == null ? 'falta o troco inicial' : undefined} />
                      <Stat label={dif.situacao === 'falta' ? 'Faltou' : dif.situacao === 'sobra' ? 'Sobrou' : 'Diferença'} value={dif.diferenca == null ? '—' : money(dif.diferenca)}
                        tone={dif.situacao === 'falta' ? 'bad' : dif.situacao === 'sobra' ? 'warn' : dif.situacao === 'ok' ? 'good' : undefined}
                        hint={dif.situacao === 'ok' ? 'bateu (até R$ 1 de diferença)' : dif.situacao === 'sem_contagem' ? 'dinheiro ainda não contado' : undefined} />
                    </div>
                    {naoInformado && <Notice>{naoInformado.pedidos} pedido(s) ({money(naoInformado.valor)}) sem forma de pagamento no Anota Aí. Se algum foi pago em dinheiro, a diferença acima muda. Confira no Anota Aí.</Notice>}
                    {f && fechado && (
                      <div className="ent-form">
                        <label className="field">Nota do gestor<input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="ex.: faltou troco de um pedido" /></label>
                        <div className="ent-linha"><button className="btn ghost" onClick={() => rodar(() => conferirCaixa(f as F, quem, nota), 'Conferência registrada.')}>{f.conferidoEm ? 'Atualizar conferência' : 'Marcar como conferido'}</button></div>
                      </div>
                    )}
                    {f?.conferidoEm && <p className="ent-mute">Conferido por {f.conferidoPor} em {quando(f.conferidoEm)}.</p>}
                  </>
                )}
              </Card>

              <Card title="Vendas do dia por forma de pagamento" sub="Faturamento não é dinheiro: cartão e online só viram caixa quando caem na conta. As datas são PREVISÃO pelas regras de recebimento.">
                {gt.loading && !gt.data ? <Loading /> : !porForma.length ? <Empty>Nenhuma venda registrada neste dia (ou os pedidos ainda não chegaram do Anota Aí).</Empty> : (
                  <div className="scroll">
                    <table>
                      <thead><tr><th>Forma</th><th className="r">Pedidos</th><th className="r">Valor</th><th>Vira dinheiro</th><th>Quando (previsão)</th></tr></thead>
                      <tbody>
                        {porForma.map((x) => {
                          const pv = previsao(x.forma, data)
                          return (
                            <tr key={x.forma}>
                              <td>{NOME_FORMA[x.forma]}</td><td className="r">{x.pedidos}</td><td className="r">{money(x.valor)}</td>
                              <td>{NOME_DESTINO[pv.destino]}</td><td>{pv.dataPrevista ? dateBR(pv.dataPrevista) : '—'}</td>
                            </tr>
                          )
                        })}
                        <tr><td><b>Total</b></td><td className="r"><b>{doDia.length}</b></td><td className="r"><b>{money(porForma.reduce((s, x) => s + x.valor, 0))}</b></td><td colSpan={2} /></tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'anotaai_eventos (formas de pagamento dos pedidos iFood e Anota Aí)'}</Source>
              </Card>

              <Card title="Previsto x o que caiu no banco" sub="A maquininha e o online do Anota Aí pagam em lote: no mesmo dia caem vendas de vários dias (ex.: segunda recebe sexta, sábado e domingo). Comparamos o total previsto para a data com as entradas do extrato daquele tipo.">
                {gt.loading && !gt.data ? <Loading /> : !linhasBanco.length ? <Empty>Nenhuma venda em cartão ou online neste dia.</Empty> : (
                  <>
                    {banco == null && <Notice>Sem acesso ao extrato: não dá para saber o que caiu.</Notice>}
                    <div className="scroll">
                      <table>
                        <thead><tr><th>Onde</th><th>Data prevista</th><th className="r">Deste dia</th><th className="r">Previsto na data</th><th className="r">Caiu no banco</th><th>Situação</th></tr></thead>
                        <tbody>
                          {linhasBanco.map((l) => (
                            <tr key={`${l.destino}|${l.dataPrevista}`}>
                              <td>{NOME_DESTINO[l.destino]}</td>
                              <td>{l.dataPrevista ? dateBR(l.dataPrevista) : '—'}</td>
                              <td className="r">{money(l.doDia)}</td>
                              <td className="r">{l.destino === 'repasse_ifood' ? '—' : money(l.total)}{l.outrosDias.length ? <small className="cx-sub">inclui {l.outrosDias.map((d) => dateBR(d).slice(0, 5)).join(', ')}</small> : null}</td>
                              <td className="r">{l.destino === 'repasse_ifood' ? '—' : money(l.recebido)}</td>
                              <td>
                                {l.destino === 'repasse_ifood'
                                  ? (l.status === 'nao_venceu' ? <Badge tone="blue">Ainda não era para cair</Badge> : <a href="#/vendas/repasses">Ver em Repasses</a>)
                                  : <Badge tone={TOM_BANCO[l.status]}>{NOME_STATUS_BANCO[l.status]}</Badge>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="ent-mute">
                      “Caiu” aceita até ~6% a menos (taxa da maquininha/antecipação). Feriados não são considerados. O tipo da entrada no extrato é reconhecido pela descrição
                      (“RECEBIMENTO VENDAS” = maquininha; “IFOOD” = online). Pix direto para a conta não aparece aqui: os pedidos não trazem essa forma.
                      {banco?.ultimaData && <> Extrato sincronizado até {dateBR(banco.ultimaData)}.</>}
                    </p>
                  </>
                )}
                <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'anotaai_eventos, extrato_bancario; regras em src/modules/caixa/regras.ts (CONFIG_CAIXA)'}</Source>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  )
}
