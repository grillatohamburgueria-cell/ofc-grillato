import { useMemo, useState } from 'react'
import { Bars, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { addDays, money, number, today } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { focarCampo, LeitorCodigo, type Achado } from '../../lib/codigo/LeitorCodigo'
import { carregarPerdas, estornarPerda, registrarPerda } from './api'
import { explodirProduto, paraUso, valorPerda } from './regras'
import { MOTIVOS, rotuloMotivo, type ItemEstoque, type MotivoPerda } from './tipos'
import { dataHora, gravarResponsavel, lerNumero, lerResponsavel, qtdUso, useBaseEstoque } from './ui'

const erroTxt = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function Perdas() {
  const [periodo, setPeriodo] = useState(30)
  const desde = addDays(today(), -periodo)
  const st = useAsync(() => carregarPerdas(desde), [desde])
  const base = useBaseEstoque()
  const { role } = useAuth()

  if ((st.loading && !st.data) || (base.loading && !base.data)) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (base.error) return <ErrorBox error={base.error} />
  if (!st.data || !base.data) return null
  const itens = new Map(base.data.itens.map((i) => [i.id, i]))

  return (
    <div className="est">
      <PageHead title="Perdas e desperdício" sub="Registre na hora o que foi para o lixo. Sai do estoque e entra no relatório em R$ por motivo." />
      {!st.data.disponivel ? (
        <Notice>
          O registro de perdas ainda não está ligado no banco: falta aplicar a atualização do estoque (migração 20261221050000). Peça ao responsável pelo sistema. Até lá, nada é gravado por esta tela.
        </Notice>
      ) : (
        <>
          <NovaPerda itens={base.data.itens} produtos={st.data.produtos} fichas={st.data.fichas} onFeito={() => { st.reload(); base.reload() }} />
          <Relatorio
            perdas={st.data.perdas} periodo={periodo} setPeriodo={setPeriodo} itens={itens}
            produtos={new Map(st.data.produtos.map((p) => [p.id, p.nome]))}
            podeEstornar={role !== 'operador'} onEstorno={() => { st.reload(); base.reload() }} demo={base.data.demo}
          />
        </>
      )}
    </div>
  )
}

function NovaPerda({ itens, produtos, fichas, onFeito }: {
  itens: ItemEstoque[]; produtos: { id: string; nome: string; categoria: string | null }[]
  fichas: Parameters<typeof explodirProduto>[2]; onFeito: () => void
}) {
  const [tipo, setTipo] = useState<'produto' | 'insumo'>('produto')
  const [itemId, setItemId] = useState('')
  const [busca, setBusca] = useState('')
  const [qtdTxt, setQtdTxt] = useState('1')
  const [unidade, setUnidade] = useState<'uso' | 'compra'>('uso')
  const [motivo, setMotivo] = useState<MotivoPerda | ''>('')
  const [obs, setObs] = useState('')
  const [quem, setQuem] = useState(lerResponsavel)
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()
  const [ocupado, setOcupado] = useState(false)

  const porId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens])
  const opcoes = useMemo(() => {
    const b = busca.trim().toLowerCase()
    const l = tipo === 'produto' ? produtos.map((p) => ({ id: p.id, nome: p.nome })) : itens.map((i) => ({ id: i.id, nome: i.nome }))
    return l.filter((o) => !b || o.nome.toLowerCase().includes(b))
  }, [tipo, busca, produtos, itens])
  const ins = tipo === 'insumo' ? porId.get(itemId) : undefined
  const qtd = lerNumero(qtdTxt)
  const qtdOk = qtd != null && !Number.isNaN(qtd) && qtd > 0
  const qtdUsoV = !qtdOk ? null : tipo === 'produto' ? qtd : paraUso(qtd, unidade, ins?.fator ?? null)

  const previa = useMemo(() => {
    if (!itemId || qtdUsoV == null) return null
    const ex = tipo === 'produto' ? explodirProduto(itemId, qtdUsoV, fichas) : { insumos: new Map([[itemId, qtdUsoV]]), ciclo: false, semFicha: false }
    return { ex, v: valorPerda(ex.insumos, new Map(itens.map((i) => [i.id, i.custoUso]))) }
  }, [itemId, qtdUsoV, tipo, fichas, itens])

  const itensLeitor = useMemo(() => itens.map((i) => ({ id: i.id, nome: i.nome, sub: i.categoria, unidade: i.unidadeCompra })), [itens])
  // Bipou a embalagem: vira perda de insumo, já com 1 embalagem (o "fator" do código) na unidade de compra.
  const aoBipar = ({ insumoId, fator }: Achado) => {
    const it = porId.get(insumoId)
    if (!it) return 'Este insumo não está ativo no estoque.'
    const txt = String(Math.round(fator * 1000) / 1000).replace('.', ',')
    setTipo('insumo'); setItemId(insumoId); setBusca(''); setErro(undefined); setOk(undefined)
    if (it.unidadeCompra === it.unidadeUso) { setUnidade('uso'); setQtdTxt(txt) }
    else if (it.fator) { setUnidade('compra'); setQtdTxt(txt) }
    else { setUnidade('uso'); setQtdTxt('') }
    focarCampo('perda-qtd', document.getElementById('perda-qtd')?.closest('label'))
    return { ok: `${it.nome}: confira a quantidade e escolha o motivo.` }
  }

  const trocarTipo = (t: 'produto' | 'insumo') => { setTipo(t); setItemId(''); setBusca(''); setQtdTxt(t === 'produto' ? '1' : ''); setUnidade('uso') }

  const registrar = async () => {
    if (!itemId) return setErro(tipo === 'produto' ? 'Escolha o produto.' : 'Escolha o insumo.')
    if (qtdUsoV == null) return setErro(qtdOk ? 'Este insumo não tem fator de conversão: informe na unidade de uso.' : 'Informe a quantidade.')
    if (!motivo) return setErro('Escolha o motivo.')
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem está registrando”.')
    if (previa?.ex.semFicha) return setErro('Este produto não tem ficha técnica: registre os insumos perdidos.')
    if (previa?.ex.ciclo) return setErro('A ficha técnica deste produto tem um ciclo. Peça para corrigir a ficha.')
    setErro(undefined); setOk(undefined); setOcupado(true)
    try {
      gravarResponsavel(quem)
      await registrarPerda({ tipo, itemId, quantidadeUso: qtdUsoV, motivo, observacao: obs, responsavel: quem })
      setOk(`Perda registrada${previa ? `: ${previa.v.semCusto ? 'pelo menos ' : ''}${money(previa.v.valor)}` : ''}.`)
      setItemId(''); setBusca(''); setObs(''); setMotivo(''); setQtdTxt(tipo === 'produto' ? '1' : '')
      onFeito()
    } catch (e) { setErro(erroTxt(e)) } finally { setOcupado(false) }
  }

  return (
    <Card title="Registrar perda">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tipo === 'produto'} onClick={() => trocarTipo('produto')}>Produto pronto</button>
        <button role="tab" aria-selected={tipo === 'insumo'} onClick={() => trocarTipo('insumo')}>Insumo</button>
      </div>
      <LeitorCodigo itens={itensLeitor} aoAchar={aoBipar} dica="Bipe a embalagem perdida para achar o insumo." />
      <div className="est-form">
        <label className="field"><span>Buscar {tipo === 'produto' ? 'produto' : 'insumo'}</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" />
        </label>
        <label className="field"><span>{tipo === 'produto' ? 'Produto' : 'Insumo'}</span>
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">Escolha… ({opcoes.length})</option>
            {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <label className="field"><span>Quantidade</span>
          <span className="est-num">
            <input id="perda-qtd" inputMode="decimal" value={qtdTxt} onChange={(e) => setQtdTxt(e.target.value)} placeholder="0" aria-invalid={qtd != null && !qtdOk} />
            {tipo === 'produto' ? <span>unidade(s)</span> : ins && (
              <select value={unidade} onChange={(e) => setUnidade(e.target.value as 'uso' | 'compra')} aria-label="Unidade">
                <option value="uso">{ins.unidadeUso}</option>
                {ins.fator && ins.unidadeCompra !== ins.unidadeUso && <option value="compra">{ins.unidadeCompra}</option>}
              </select>
            )}
          </span>
        </label>
        <label className="field"><span>Quem está registrando</span><input value={quem} maxLength={40} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" /></label>
      </div>
      <p className="est-rot">Motivo</p>
      <div className="est-motivos" role="radiogroup" aria-label="Motivo">
        {MOTIVOS.map((m) => (
          <button key={m.id} role="radio" aria-checked={motivo === m.id} className={motivo === m.id ? 'ativo' : ''} onClick={() => setMotivo(m.id)}>{m.rotulo}</button>
        ))}
      </div>
      <label className="field"><span>Observação (opcional)</span><input value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: pedido 1234, cliente recusou" /></label>
      {previa && (
        <div className="est-previa">
          {previa.ex.semFicha ? <Notice tone="red">Este produto não tem ficha técnica. Sem ela não dá para saber o que foi perdido: registre os insumos.</Notice> : (
            <>
              <b>Vai sair do estoque ({previa.v.semCusto ? 'pelo menos ' : ''}{money(previa.v.valor)}):</b>
              <ul>
                {previa.v.linhas.map((l) => {
                  const it = porId.get(l.insumoId)
                  return <li key={l.insumoId}>{it?.nome ?? 'Insumo'} — {qtdUso(l.qtdUso, it?.unidadeUso ?? '')} · {l.valor == null ? 'sem custo' : money(l.valor)}</li>
                })}
              </ul>
            </>
          )}
        </div>
      )}
      {erro && <Notice tone="red">{erro}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}
      <button className="btn danger est-grande" disabled={ocupado} onClick={registrar}>{ocupado ? 'Registrando…' : 'Registrar perda'}</button>
    </Card>
  )
}

function Relatorio({ perdas, periodo, setPeriodo, itens, produtos, podeEstornar, onEstorno, demo }: {
  perdas: import('./tipos').Perda[]; periodo: number; setPeriodo: (n: number) => void; itens: Map<string, ItemEstoque>; produtos: Map<string, string>
  podeEstornar: boolean; onEstorno: () => void; demo: boolean
}) {
  const [erro, setErro] = useState<string>()
  const validas = perdas.filter((p) => !p.estornada)
  const total = validas.reduce((s, p) => s + (p.valor ?? 0), 0)
  const incompletas = validas.filter((p) => p.itensSemCusto > 0).length
  const porMotivo = MOTIVOS.map((m) => ({ m, v: validas.filter((p) => p.motivo === m.id).reduce((s, p) => s + (p.valor ?? 0), 0), n: validas.filter((p) => p.motivo === m.id).length }))
    .filter((x) => x.n > 0).sort((a, b) => b.v - a.v)
  const nomeItem = (p: import('./tipos').Perda) => (p.produtoId ? produtos.get(p.produtoId) : p.insumoId ? itens.get(p.insumoId)?.nome : null) ?? 'Item removido'
  const porItem = [...validas.reduce((m, p) => m.set(nomeItem(p), (m.get(nomeItem(p)) ?? 0) + (p.valor ?? 0)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]).slice(0, 8)

  const estornar = async (id: string) => {
    const motivo = prompt('Por que estornar esta perda? (ex.: lançada em dobro)')
    if (!motivo?.trim()) return
    try { await estornarPerda(id, motivo); onEstorno() } catch (e) { setErro(erroTxt(e)) }
  }

  return (
    <div className="section">
      <div className="est-titulo">
        <h2>Relatório de perdas</h2>
        <label className="field"><span>Período</span>
          <select value={periodo} onChange={(e) => setPeriodo(Number(e.target.value))}>
            {[7, 30, 90].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
          </select>
        </label>
      </div>
      <div className="grid g4">
        <Stat label="Perdido (a custo)" value={incompletas ? `≥ ${money(total)}` : money(total)} tone={total ? 'bad' : undefined} hint={incompletas ? `${incompletas} registro(s) com insumo sem custo` : `${validas.length} registro(s)`} />
        <Stat label="Maior motivo" value={porMotivo[0]?.m.rotulo ?? '—'} hint={porMotivo[0] ? money(porMotivo[0].v) : 'nenhuma perda registrada'} />
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="grid g2 est-gap">
        <Card title="Por motivo">
          {!porMotivo.length ? <Empty>Nenhuma perda no período.</Empty> : <Bars rows={porMotivo.map((x) => ({ label: x.m.rotulo, value: x.v, text: `${money(x.v)} · ${x.n}×`, tone: 'red' as const }))} />}
        </Card>
        <Card title="Itens que mais se perdem">
          {!porItem.length ? <Empty>Nenhuma perda no período.</Empty> : <Bars rows={porItem.map(([label, v]) => ({ label, value: v, text: money(v), tone: 'warn' as const }))} />}
        </Card>
      </div>
      <Card title="Registros" className="est-gap">
        {!perdas.length ? <Empty>Nenhuma perda registrada no período. Perda não registrada some do estoque sem explicação e aparece como diferença na contagem.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead><tr><th>Quando</th><th>Item</th><th className="r">Qtd.</th><th>Motivo</th><th className="r">Custo</th><th>Quem</th>{podeEstornar && <th />}</tr></thead>
              <tbody>
                {perdas.map((p) => (
                  <tr key={p.id} className={p.estornada ? 'est-riscado' : ''}>
                    <td data-r="Quando">{dataHora(p.em)}</td>
                    <td data-r="Item"><b>{nomeItem(p)}</b>{p.observacao && <span className="est-sub">{p.observacao}</span>}</td>
                    <td className="r" data-r="Qtd.">{p.tipoItem === 'produto' ? `${number(p.quantidade)} un` : qtdUso(p.quantidade, p.unidade)}</td>
                    <td data-r="Motivo">{rotuloMotivo(p.motivo)}{p.estornada && ' (estornada)'}</td>
                    <td className="r" data-r="Custo">{p.itensSemCusto ? `≥ ${money(p.valor)}` : money(p.valor)}</td>
                    <td data-r="Quem">{p.registradoPor ?? '—'}</td>
                    {podeEstornar && <td>{!p.estornada && <button className="btn ghost est-mini" onClick={() => estornar(p.id)}>Estornar</button>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="est-legenda">Valor = quantidade × custo do insumo no momento do registro. Produto pronto é desmontado pela ficha técnica (inclui sub-receitas). Só gestores estornam.</p>
        <Source>{demo ? 'dados de exemplo' : 'estoque_perdas, movimentacoes_estoque, fichas_tecnicas, insumos'}</Source>
      </Card>
    </div>
  )
}
