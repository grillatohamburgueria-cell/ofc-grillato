// Estoque → Produção: a cozinha bateu um lote de uma sub-receita (ex.: molho vermelho).
// Consome os insumos de entrada do estoque e credita o item produzido, para dar pra acompanhar
// rendimento e perda de produção. Só gestor. Regras de cálculo em producao.ts; gravação em api.ts
// (fn_registrar_producao, migração 20261228120000).
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { money, number, percent } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { useAuth } from '../../lib/auth'
import { carregarProducao, ProducaoIndisponivel, registrarProducao } from './api'
import { novoLote } from './entrada'
import { previaProducao, rendimento, type PreviaProducao } from './producao'
import type { ItemEstoque, Producao as ProducaoRec, SubReceita } from './tipos'
import { dataHora, gravarResponsavel, lerNumero, lerResponsavel, qtdUso, useBaseEstoque } from './ui'

const erroTxt = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function Producao() {
  const base = useBaseEstoque()
  const st = useAsync(carregarProducao, [])
  const { role } = useAuth()

  if ((st.loading && !st.data) || (base.loading && !base.data)) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (base.error) return <ErrorBox error={base.error} />
  if (!st.data || !base.data) return null

  const itens = new Map(base.data.itens.map((i) => [i.id, i]))

  return (
    <div className="est">
      <PageHead title="Produção" sub="A cozinha bateu um lote de molho? Registre aqui: sai do estoque o que entrou na receita e entra o molho pronto. Dá pra acompanhar o rendimento de cada lote." />
      {role === 'operador' ? (
        <Notice>A produção de lote é feita pelo gestor. Peça para quem cuida do sistema registrar.</Notice>
      ) : !st.data.disponivel ? (
        <Notice>
          A produção de lote ainda não está ligada no banco: falta aplicar a atualização 20261228120000 (produção de sub-receitas). Peça ao responsável pelo sistema. Até lá, nada é gravado por esta tela.
        </Notice>
      ) : !st.data.subReceitas.length ? (
        <Notice>
          Nenhuma receita de lote cadastrada ainda. Cadastre o item produzido (ex.: “molho vermelho pronto”) como um insumo e monte a receita de lote no banco (tabela producao_subreceitas) para começar a registrar produções.
        </Notice>
      ) : (
        <>
          <Formulario subReceitas={st.data.subReceitas} itens={itens} onFeito={() => { st.reload(); base.reload() }} />
          <Recentes lista={st.data.producoes} demo={base.data.demo} />
        </>
      )}
    </div>
  )
}

function Formulario({ subReceitas, itens, onFeito }: { subReceitas: SubReceita[]; itens: Map<string, ItemEstoque>; onFeito: () => void }) {
  const ativas = useMemo(() => subReceitas.filter((s) => s.ativo), [subReceitas])
  const [subId, setSubId] = useState(ativas[0]?.id ?? '')
  const [lotesTxt, setLotesTxt] = useState('1')
  const [informarReal, setInformarReal] = useState(false)
  const [realTxt, setRealTxt] = useState('')
  const [quem, setQuem] = useState(lerResponsavel)
  const [obs, setObs] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()
  const [ocupado, setOcupado] = useState(false)

  const sub = ativas.find((s) => s.id === subId)
  const lotes = lerNumero(lotesTxt)
  const lotesOk = lotes != null && !Number.isNaN(lotes) && lotes > 0
  const real = lerNumero(realTxt)
  const realOk = !informarReal || (real != null && !Number.isNaN(real) && real > 0)
  const produzido = sub ? itens.get(sub.insumoProduzidoId) : undefined

  const previa = useMemo(() => (sub && lotesOk ? previaProducao(sub, lotes!, itens) : null), [sub, lotes, lotesOk, itens])
  const rend = useMemo(() => (previa ? rendimento(previa.rendimentoUso, informarReal && realOk ? real : null) : null), [previa, informarReal, realOk, real])

  const trocarSub = (id: string) => { setSubId(id); setInformarReal(false); setRealTxt(''); setErro(undefined); setOk(undefined) }

  const pedirConfirmacao = () => {
    setOk(undefined)
    if (!sub) return setErro('Escolha a receita.')
    if (!lotesOk) return setErro('Informe quantos lotes foram batidos (maior que zero).')
    if (!realOk) return setErro('O rendimento real precisa ser maior que zero (ou desmarque a opção).')
    if (!quem.trim()) return setErro('Escreva seu nome em “Quem está registrando”.')
    setErro(undefined); setConfirmar(true)
  }

  const enviar = async () => {
    if (!sub || !lotesOk) return
    setOcupado(true); setErro(undefined)
    try {
      gravarResponsavel(quem)
      const r = await registrarProducao({
        lote: novoLote(), subReceitaId: sub.id, lotes: lotes!,
        rendimentoRealUso: informarReal && realOk && real != null ? real : null,
        responsavel: quem, observacao: obs,
      })
      setOk(r.repetida
        ? 'Esta produção já tinha sido lançada. Nada foi lançado de novo.'
        : `Produção registrada: ${qtdUso(r.creditadoUso, produzido?.unidadeUso ?? 'g')} de ${produzido?.nome ?? 'molho pronto'}${r.custoTotal != null ? ` · custo ${money(r.custoTotal)}` : ''}${r.itensSemCusto ? ` · ${r.itensSemCusto} insumo(s) sem custo` : ''}.`)
      setLotesTxt('1'); setInformarReal(false); setRealTxt(''); setObs(''); setConfirmar(false)
      onFeito()
    } catch (e) {
      setErro(erroTxt(e))
      if (e instanceof ProducaoIndisponivel) setConfirmar(false)
    } finally { setOcupado(false) }
  }

  return (
    <>
      <Card title="Bater um lote">
        <div className="est-form">
          <label className="field"><span>Receita</span>
            <select value={subId} onChange={(e) => trocarSub(e.target.value)}>
              {ativas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
          <label className="field"><span>Quantos lotes</span>
            <span className="est-num">
              <input inputMode="decimal" value={lotesTxt} onChange={(e) => setLotesTxt(e.target.value)} placeholder="1" aria-invalid={lotes != null && !lotesOk} />
              <span>lote(s)</span>
            </span>
          </label>
          <label className="field"><span>Quem está registrando</span>
            <input value={quem} maxLength={40} onChange={(e) => setQuem(e.target.value)} placeholder="Seu nome" />
          </label>
        </div>
        <label className="est-check">
          <input type="checkbox" checked={informarReal} onChange={(e) => setInformarReal(e.target.checked)} />
          <span>Informar o rendimento real (quanto de molho pronto saiu de fato)</span>
        </label>
        {informarReal && produzido && (
          <label className="field"><span>Rendimento real</span>
            <span className="est-num">
              <input inputMode="decimal" value={realTxt} onChange={(e) => setRealTxt(e.target.value)} placeholder={previa ? number(previa.rendimentoUso) : '0'} aria-invalid={real != null && !realOk} />
              <span>{produzido.unidadeUso}</span>
            </span>
          </label>
        )}
        <label className="field"><span>Observação (opcional)</span>
          <input value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: lote da tarde" />
        </label>

        {sub && previa && <Previa sub={sub} previa={previa} itens={itens} produzido={produzido} rendReal={rend} />}

        {erro && !confirmar && <Notice tone="red">{erro}</Notice>}
        {ok && <Notice tone="ok">{ok}</Notice>}
        <button className="btn est-grande" disabled={ocupado || !sub} onClick={pedirConfirmacao}>Registrar produção</button>
      </Card>

      {confirmar && sub && previa && createPortal(
        <Confirmacao
          sub={sub} previa={previa} itens={itens} produzido={produzido} rendReal={rend} ocupado={ocupado} erro={erro}
          voltar={() => { setConfirmar(false); setErro(undefined) }} confirmar={enviar}
        />, document.body,
      )}
    </>
  )
}

function Previa({ sub, previa, itens, produzido, rendReal }: {
  sub: SubReceita; previa: PreviaProducao; itens: Map<string, ItemEstoque>
  produzido: ItemEstoque | undefined; rendReal: ReturnType<typeof rendimento> | null
}) {
  const uu = produzido?.unidadeUso ?? 'g'
  return (
    <div className="est-previa">
      <b>Vai sair do estoque ({previa.semCusto ? 'pelo menos ' : ''}{money(previa.custoTotal)}):</b>
      <ul>
        {previa.consumo.map((l) => {
          const it = itens.get(l.insumoId)
          return (
            <li key={l.insumoId}>
              {it?.nome ?? 'Insumo'} — {qtdUso(l.qtdUso, it?.unidadeUso ?? '')} · {l.valor == null ? 'sem custo' : money(l.valor)}
              {!l.suficiente && <> {' '}<Badge tone="warn">saldo não cobre</Badge></>}
            </li>
          )
        })}
      </ul>
      <b>Vai entrar no estoque:</b>
      <ul>
        <li>
          {produzido?.nome ?? 'Molho pronto'} — {qtdUso(rendReal?.realUso ?? previa.rendimentoUso, uu)}
          {previa.custoUnitUso != null && <> · custo {money(previa.custoUnitUso)}/{uu}</>}
        </li>
      </ul>
      {rendReal && rendReal.perdaUso !== 0 && (
        <p className="est-legenda">
          {rendReal.perdaUso > 0
            ? <>Perda de produção: {qtdUso(rendReal.perdaUso, uu)}{rendReal.perdaPct != null && <> ({percent(rendReal.perdaPct)})</>} a menos que o esperado ({qtdUso(previa.rendimentoUso, uu)}).</>
            : <>Rendeu {qtdUso(-rendReal.perdaUso, uu)} a mais que o esperado ({qtdUso(previa.rendimentoUso, uu)}).</>}
        </p>
      )}
      {sub.observacao && <p className="est-legenda">{sub.observacao}</p>}
    </div>
  )
}

function Confirmacao({ sub, previa, itens, produzido, rendReal, ocupado, erro, voltar, confirmar }: {
  sub: SubReceita; previa: PreviaProducao; itens: Map<string, ItemEstoque>; produzido: ItemEstoque | undefined
  rendReal: ReturnType<typeof rendimento> | null; ocupado: boolean; erro?: string; voltar: () => void; confirmar: () => void
}) {
  const uu = produzido?.unidadeUso ?? 'g'
  return (
    <div className="cod-overlay" role="dialog" aria-modal="true" aria-labelledby="prod-conf-t" onKeyDown={(e) => { if (e.key === 'Escape' && !ocupado) voltar() }}>
      <div className="cod-modal">
        <header>
          <div>
            <h3 id="prod-conf-t">Confirmar produção</h3>
            <p>{sub.nome} · {qtdUso(rendReal?.realUso ?? previa.rendimentoUso, uu)} de {produzido?.nome ?? 'molho pronto'}</p>
          </div>
        </header>
        <div className="cod-modal-corpo">
          <p><b>Sai do estoque</b> ({previa.semCusto ? 'pelo menos ' : ''}{money(previa.custoTotal)}):</p>
          <ul className="er-conf">
            {previa.consumo.map((l) => {
              const it = itens.get(l.insumoId)
              return (
                <li key={l.insumoId}>
                  <span><b>−{qtdUso(l.qtdUso, it?.unidadeUso ?? '')}</b> {it?.nome}</span>
                  <span className="est-sub">{l.valor == null ? 'sem custo' : money(l.valor)}{!l.suficiente ? ' · saldo não cobre' : ''}</span>
                </li>
              )
            })}
          </ul>
          <p><b>Entra no estoque:</b> +{qtdUso(rendReal?.realUso ?? previa.rendimentoUso, uu)} {produzido?.nome ?? 'molho pronto'}{previa.custoUnitUso != null ? ` · custo ${money(previa.custoUnitUso)}/${uu}` : ''}</p>
          {previa.insuficientes > 0 && <Notice>{previa.insuficientes} insumo(s) sem saldo suficiente: o estoque vai ficar negativo. Confira a contagem desses itens depois.</Notice>}
          {previa.semCusto > 0 && <Notice>{previa.semCusto} insumo(s) sem custo: o custo do molho pronto não será atualizado neste lote.</Notice>}
          {erro && <Notice tone="red">{erro}</Notice>}
        </div>
        <footer>
          <button className="btn" disabled={ocupado} onClick={confirmar} autoFocus>{ocupado ? 'Lançando…' : 'Confirmar produção'}</button>
          <button className="btn ghost" disabled={ocupado} onClick={voltar}>Voltar</button>
        </footer>
      </div>
    </div>
  )
}

function Recentes({ lista, demo }: { lista: ProducaoRec[]; demo: boolean }) {
  const comPerda = lista.filter((p) => p.rendimentoEsperadoUso > 0)
  const perdaMedia = comPerda.length
    ? comPerda.reduce((s, p) => s + (p.rendimentoEsperadoUso - p.creditadoUso) / p.rendimentoEsperadoUso, 0) / comPerda.length
    : null
  return (
    <div className="section">
      <div className="grid g4">
        <Stat label="Lotes registrados" value={lista.length ? number(lista.length) : '—'} hint="período carregado" />
        <Stat label="Perda média de produção" value={perdaMedia == null ? '—' : percent(perdaMedia)} tone={perdaMedia && perdaMedia > 0.05 ? 'warn' : undefined} hint="esperado × o que saiu de fato" />
      </div>
      <Card title="Produções recentes" className="est-gap">
        {!lista.length ? <Empty>Nenhuma produção registrada ainda. Ao bater um lote de molho, registre aqui para acompanhar o rendimento.</Empty> : (
          <div className="scroll">
            <table className="est-tabela">
              <thead><tr><th>Quando</th><th>Receita</th><th className="r">Lotes</th><th className="r">Rendeu</th><th className="r">Perda</th><th className="r">Custo</th><th>Quem</th></tr></thead>
              <tbody>
                {lista.map((p) => {
                  const r = rendimento(p.rendimentoEsperadoUso, p.rendimentoRealUso)
                  return (
                    <tr key={p.id}>
                      <td data-r="Quando">{dataHora(p.em)}</td>
                      <td data-r="Receita"><b>{p.subReceitaNome}</b>{p.observacao && <span className="est-sub">{p.observacao}</span>}</td>
                      <td className="r" data-r="Lotes">{number(p.lotes)}</td>
                      <td className="r" data-r="Rendeu">{qtdUso(p.creditadoUso, p.unidadeProduzido)}</td>
                      <td className="r" data-r="Perda">{r.perdaUso === 0 ? '—' : `${qtdUso(r.perdaUso, p.unidadeProduzido)}${r.perdaPct != null ? ` (${percent(r.perdaPct)})` : ''}`}</td>
                      <td className="r" data-r="Custo">{p.itensSemCusto ? `≥ ${money(p.custoTotal)}` : money(p.custoTotal)}</td>
                      <td data-r="Quem">{p.responsavel ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="est-legenda">Rendeu = o que entrou no estoque. Perda = esperado menos o que saiu de fato. Custo = soma dos insumos consumidos (o custo do molho pronto é o custo ÷ rendimento).</p>
        <Source>{demo ? 'dados de exemplo' : 'v_producoes, producoes, movimentacoes_estoque'}</Source>
      </Card>
    </div>
  )
}
