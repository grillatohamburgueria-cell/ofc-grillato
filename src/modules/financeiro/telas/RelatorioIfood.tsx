import { useState, type ChangeEvent } from 'react'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { dateBR, money, number, percent, today } from '../../../lib/format'
import { isDemo } from '../../../lib/demo'
import { importarMes, mesesImportados, type MesIfood } from '../ifood/api'
import { lerArquivoIfood } from '../ifood/ler'
import { fracao, lembreteIfood, mesesFaltando, nomeMes, nomeMesCurto, resumir, somarMes, type LinhaIfood } from '../ifood/relatorio'

type Previa = { arquivo: string; competencia: string; linhas: LinhaIfood[]; avisos: string[]; resumo: MesIfood }

export default function RelatorioIfood() {
  const demo = isDemo()
  const hoje = today()
  const st = useAsync(mesesImportados, [])
  const [previa, setPrevia] = useState<Previa>()
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red' | 'info'; texto: string }>()
  const [ocupado, setOcupado] = useState(false)
  const [lendo, setLendo] = useState(false)
  const [escolhido, setEscolhido] = useState<string>()

  const meses = st.data ?? []
  const importados = meses.map((m) => m.competencia)
  const lembrete = st.data ? lembreteIfood(hoje, importados) : null
  const faltando = st.data ? mesesFaltando(hoje, importados, 3).filter((m) => m !== lembrete?.mes) : []
  const mostrado = meses.find((m) => m.competencia === escolhido) ?? meses[0]

  async function abrir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    setErro(undefined); setMsg(undefined); setPrevia(undefined)
    if (!f) return
    setLendo(true)
    try {
      const r = await lerArquivoIfood(f)
      if (!r.ok) { setErro(r.erro); return }
      setPrevia({ arquivo: f.name, competencia: r.competencia, linhas: r.linhas, avisos: r.avisos, resumo: { ...resumir(r.competencia, r.linhas), arquivo: f.name, importadoEm: null } })
    } finally {
      setLendo(false)
    }
  }

  async function gravar() {
    if (!previa) return
    if (demo) { setMsg({ tom: 'info', texto: 'Modo demonstração: o resumo acima foi calculado no aparelho, mas nada foi gravado.' }); return }
    setOcupado(true)
    setMsg({ tom: 'info', texto: 'Gravando…' })
    try {
      const r = await importarMes(previa.competencia, previa.arquivo, previa.linhas)
      setMsg({ tom: 'ok', texto: `Relatório de ${nomeMes(previa.competencia)} gravado: ${number(previa.linhas.length)} lançamentos, ${number(r.pedidos)} pedidos. Total que ficou com você: ${money(r.totalFaturamento)}.` })
      setPrevia(undefined)
      setEscolhido(previa.competencia)
      st.reload()
    } catch (e) {
      setMsg({ tom: 'red', texto: `Não foi possível gravar: ${(e as Error).message}` })
    } finally {
      setOcupado(false)
    }
  }

  const jaExiste = previa && importados.includes(previa.competencia)

  return (
    <>
      <PageHead title="Relatório do iFood (mensal)" sub="Os números reais do iFood: quanto vendeu, quanto o iFood cobrou, quanto você pagou de promoção e quando cada repasse cai. Envie uma vez por mês." />
      {demo && <Notice tone="info">Modo demonstração: números de exemplo, não são da Grillato. Você pode testar a leitura de um arquivo; nada é gravado.</Notice>}
      <div className="fin-stack" style={{ marginTop: 14 }}>
        {lembrete && (
          <Notice tone={lembrete.urgente ? 'red' : undefined}><strong>{lembrete.texto}</strong> Siga os passos abaixo.</Notice>
        )}
        {faltando.length > 0 && (
          <Notice>Ainda faltam os relatórios de: <strong>{faltando.map(nomeMes).join(', ')}</strong>. Envie um arquivo por mês.</Notice>
        )}

        <Card title="Como enviar (uma vez por mês)">
          <ol className="ifd-passos">
            <li>Abra <strong>portal.ifood.com.br</strong> (Portal do Parceiro) e entre em <strong>Financeiro</strong>.</li>
            <li>Escolha o <strong>mês</strong> (o mês que acabou).</li>
            <li>Toque em <strong>Exportar</strong> e baixe o <strong>Excel</strong> (Relatório de Conciliação).</li>
            <li>Envie o arquivo aqui no botão abaixo. Confira o resumo e toque em <strong>Gravar</strong>.</li>
          </ol>
          <label className="btn ifd-enviar">
            {lendo ? 'Lendo o arquivo…' : 'Escolher o Excel do iFood'}
            <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={abrir} disabled={lendo} style={{ display: 'none' }} />
          </label>
          <p className="fin-sub" style={{ marginTop: 10 }}>
            O arquivo é lido no seu aparelho. CNPJ, código da loja e detalhes dos pedidos são descartados antes de enviar. Enviar de novo o mesmo mês substitui o anterior (não duplica).
          </p>
          {erro && <Notice tone="red">{erro}</Notice>}
        </Card>

        {previa && (
          <Card title={`Conferir: ${nomeMes(previa.competencia)}`} sub={`${previa.arquivo} · ${number(previa.linhas.length)} lançamentos`}>
            {previa.avisos.map((a) => <Notice key={a}>{a}</Notice>)}
            {jaExiste && <Notice><strong>{nomeMes(previa.competencia)} já foi enviado antes.</strong> Gravar agora substitui o anterior por este arquivo.</Notice>}
            <Resumo m={previa.resumo} hoje={hoje} />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
              <button className="btn" onClick={gravar} disabled={ocupado}>{ocupado ? 'Gravando…' : `Gravar ${nomeMes(previa.competencia)}`}</button>
              <button className="btn ghost" onClick={() => setPrevia(undefined)} disabled={ocupado}>Cancelar</button>
            </div>
          </Card>
        )}
        {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}

        {st.loading && !st.data ? <Loading /> : st.error ? <ErrorBox error={st.error} /> : !previa && mostrado ? (
          <Card
            title={`${nomeMes(mostrado.competencia)}`}
            sub={`Fonte: relatório do iFood${mostrado.arquivo ? ` (${mostrado.arquivo})` : ''}${mostrado.importadoEm ? `, enviado em ${dateBR(mostrado.importadoEm.slice(0, 10))}` : ''}${mostrado.cobertura ? `. Vendas de ${dateBR(mostrado.cobertura.inicio)} a ${dateBR(mostrado.cobertura.fim)}` : ''}.`}
            right={meses.length > 1 ? (
              <select aria-label="Mês" value={mostrado.competencia} onChange={(e) => setEscolhido(e.target.value)}>
                {meses.map((m) => <option key={m.competencia} value={m.competencia}>{nomeMesCurto(m.competencia)}</option>)}
              </select>
            ) : undefined}
          >
            <Resumo m={mostrado} hoje={hoje} anterior={meses.find((x) => x.competencia === somarMes(mostrado.competencia, -1))} />
          </Card>
        ) : !previa && st.data ? (
          <Empty>Nenhum relatório enviado ainda. Siga os 4 passos acima.</Empty>
        ) : null}

        {st.data && <Historico meses={meses} hoje={hoje} />}
        <Source>ifood_relatorio_importacoes, ifood_lancamentos, v_ifood_mensal (Relatório de Conciliação do Portal do Parceiro iFood).</Source>
      </div>
      <style>{CSS}</style>
    </>
  )
}

const CSS = `
.ifd-passos { margin: 0 0 14px; padding-left: 22px; display: grid; gap: 8px; font-size: 16px; line-height: 1.4; }
.ifd-enviar { cursor: pointer; width: fit-content; font-size: 16px; padding: 12px 20px; }
.ifd-linhas { width: 100%; }
.ifd-linhas td { padding: 8px 6px; vertical-align: top; }
.ifd-linhas td.r { white-space: nowrap; }
.ifd-linhas tr.ifd-total td { font-weight: 700; border-top: 2px solid var(--line); }
.ifd-linhas small { display: block; color: var(--mute); font-size: 12px; }
.ifd-alerta { background: var(--red-soft); }
.ifd-alerta td:first-child { border-left: 4px solid var(--red); }
.ifd-alerta strong { color: var(--red); }
.ifd-sec { margin: 18px 0 6px; font-size: 15px; }
`

const pc = (parte: number, todo: number) => percent(fracao(parte, todo))

function Resumo({ m, hoje, anterior }: { m: MesIfood; hoje: string; anterior?: MesIfood }) {
  const v = m.vendas
  const taxaContratada = fracao(m.comissao, m.baseComissao)
  const delta = (a: number, b?: number) => (b == null || !b ? null : (a - b) / Math.abs(b))
  const dv = delta(m.vendas, anterior?.vendas)
  return (
    <>
      <div className="grid g4">
        <Stat tone="hero" label="Total que fica com você" value={money(m.totalFaturamento)} hint={`${pc(m.totalFaturamento, v)} das vendas`} />
        <Stat label="Vendas" value={money(v)} hint={`${number(m.pedidos)} pedidos${m.pedidos ? ` · ticket ${money(v / m.pedidos)}` : ''}${dv != null ? ` · ${dv >= 0 ? '+' : ''}${percent(dv)} vs mês anterior` : ''}`} />
        <Stat label="Comissão do iFood" value={money(m.comissao)} hint={`${pc(m.comissao, v)} das vendas${taxaContratada != null ? ` (taxa ${percent(taxaContratada)})` : ''}`} />
        <Stat label="Taxa de transação" value={money(m.taxaTransacao)} hint={`${pc(m.taxaTransacao, v)} das vendas`} />
      </div>

      <h3 className="ifd-sec">Promoções pagas por você</h3>
      <div className="scroll"><table className="ifd-linhas"><tbody>
        <tr><td>Desconto no item (lanche em promoção)</td><td className="r">{money(m.promoLoja.item)}</td><td className="r">{pc(m.promoLoja.item, v)}</td></tr>
        <tr className={m.promoLoja.entrega ? 'ifd-alerta' : ''}>
          <td>
            <strong>Promoção na entrega</strong>
            {m.promoLoja.entrega ? <small><strong>Você paga a entrega duas vezes: no desconto e no motoboy.</strong> É a primeira promoção para desligar.</small> : <small>Nada neste mês.</small>}
          </td>
          <td className="r">{money(m.promoLoja.entrega)}</td><td className="r">{pc(m.promoLoja.entrega, v)}</td>
        </tr>
        <tr><td>Cupom no carrinho</td><td className="r">{money(m.promoLoja.carrinho)}</td><td className="r">{pc(m.promoLoja.carrinho, v)}</td></tr>
        {m.promoLoja.outras ? <tr><td>Outras promoções</td><td className="r">{money(m.promoLoja.outras)}</td><td className="r">{pc(m.promoLoja.outras, v)}</td></tr> : null}
        <tr className="ifd-total"><td>Total pago por você em promoções</td><td className="r">{money(m.promoLoja.total)}</td><td className="r">{pc(m.promoLoja.total, v)}</td></tr>
      </tbody></table></div>

      <h3 className="ifd-sec">Outros números do mês</h3>
      <div className="scroll"><table className="ifd-linhas"><tbody>
        <tr>
          <td>Promoções pagas pelo iFood<small>Desconto que o iFood bancou. Não sai do seu bolso: vale continuar nessas campanhas.</small></td>
          <td className="r fin-pos">{money(m.promoIfood.total)}</td><td className="r">{pc(m.promoIfood.total, v)}</td>
        </tr>
        <tr>
          <td>Recebido direto na loja<small>Pedidos que o cliente pagou na entrega (dinheiro ou maquininha). Não vem no repasse.</small></td>
          <td className="r">{money(m.recebidoDiretoLoja)}</td><td className="r">{pc(m.recebidoDiretoLoja, v)}</td>
        </tr>
        <tr>
          <td>Pago pelo iFood (soma dos repasses)</td>
          <td className="r">{money(m.pagoPeloIfood)}</td><td className="r">{pc(m.pagoPeloIfood, v)}</td>
        </tr>
        <tr>
          <td>Taxa de serviço cobrada do cliente<small>O cliente paga e o iFood fica com ela. Já está fora das vendas.</small></td>
          <td className="r">{money(m.taxaServicoCliente + m.outrasRetencoes)}</td><td className="r">{pc(m.taxaServicoCliente + m.outrasRetencoes, v)}</td>
        </tr>
      </tbody></table></div>

      <h3 className="ifd-sec">Igual ao resumo do portal</h3>
      <div className="scroll"><table className="ifd-linhas"><tbody>
        <tr><td>Valor das vendas</td><td className="r">{money(m.vendas)}</td></tr>
        <tr><td>Taxas e comissões<small>comissão {money(m.comissao)} · transação {money(m.taxaTransacao)}{m.outrasCobrancas ? ` · outras ${money(m.outrasCobrancas)}` : ''}</small></td><td className="r">{money(m.taxasComissoes)}</td></tr>
        <tr><td>Serviços e promoções<small>promoções pagas por você</small></td><td className="r">{money(m.promoLoja.total)}</td></tr>
        <tr><td>Ajustes<small>reembolsos{m.outros ? ' e outros lançamentos' : ''}</small></td><td className="r">{money(m.ajustes)}</td></tr>
        <tr className="ifd-total"><td>Total faturamento</td><td className="r">{money(m.totalFaturamento)}</td></tr>
      </tbody></table></div>

      <h3 className="ifd-sec">Repasses por semana</h3>
      {m.repasses.length ? (
        <div className="scroll"><table className="ifd-linhas">
          <thead><tr><th>Cai na conta em</th><th className="r">Valor</th></tr></thead>
          <tbody>
            {m.repasses.map((x) => (
              <tr key={x.data}>
                <td>
                  <strong>{/^\d{4}-/.test(x.data) ? dateBR(x.data) : x.data}</strong> {x.data >= hoje ? <Badge tone="blue">a cair</Badge> : <Badge>data passou: confira no extrato</Badge>}
                  <small>{x.apuracaoInicio ? `Vendas de ${dateBR(x.apuracaoInicio)} a ${dateBR(x.apuracaoFim)}` : 'Ajuste avulso'} · {number(x.pedidos)} pedido(s)</small>
                </td>
                <td className="r">{money(x.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <Empty>Nenhum repasse no relatório.</Empty>}
    </>
  )
}

function Historico({ meses, hoje }: { meses: MesIfood[]; hoje: string }) {
  const atual = hoje.slice(0, 7) + '-01'
  const porMes = new Map(meses.map((m) => [m.competencia, m]))
  const lista = new Set<string>([...Array.from({ length: 6 }, (_, i) => somarMes(atual, -(i + 1))), ...meses.map((m) => m.competencia)])
  const ordem = [...lista].sort((a, b) => b.localeCompare(a))
  return (
    <Card title="Histórico por mês" sub="Comparação entre os meses enviados. Meses sem relatório aparecem marcados.">
      <div className="scroll"><table className="ifd-linhas">
        <thead><tr><th>Mês</th><th className="r">Vendas</th><th className="r">Taxas e comissões</th><th className="r">Promoções suas</th><th className="r">Promoção na entrega</th><th className="r">Fica com você</th></tr></thead>
        <tbody>
          {ordem.map((mes) => {
            const m = porMes.get(mes)
            if (!m) {
              return (
                <tr key={mes}>
                  <td>{nomeMesCurto(mes)}</td>
                  <td colSpan={5}>{mes < atual ? <Badge tone="warn">falta enviar</Badge> : <Badge>mês em andamento</Badge>}</td>
                </tr>
              )
            }
            const ant = porMes.get(somarMes(mes, -1))
            const dv = ant?.vendas ? (m.vendas - ant.vendas) / Math.abs(ant.vendas) : null
            return (
              <tr key={mes}>
                <td>{nomeMesCurto(mes)}</td>
                <td className="r">{money(m.vendas)}{dv != null && <small className={dv < 0 ? 'fin-neg' : 'fin-pos'}>{dv >= 0 ? '+' : ''}{percent(dv)}</small>}</td>
                <td className="r">{money(m.taxasComissoes)}<small>{pc(m.taxasComissoes, m.vendas)}</small></td>
                <td className="r">{money(m.promoLoja.total)}<small>{pc(m.promoLoja.total, m.vendas)}</small></td>
                <td className={`r ${m.promoLoja.entrega ? 'fin-neg' : ''}`}>{money(m.promoLoja.entrega)}</td>
                <td className="r"><strong>{money(m.totalFaturamento)}</strong><small>{pc(m.totalFaturamento, m.vendas)}</small></td>
              </tr>
            )
          })}
        </tbody>
      </table></div>
    </Card>
  )
}
