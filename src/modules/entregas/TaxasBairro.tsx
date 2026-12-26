import { useState } from 'react'
import { money, number } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { MIGRACAO } from './api'
import {
  apagarTaxa, carregarTaxas, conferirCobranca, entregaGratis, entregasComBairro, lojaFica,
  novaTaxa, REGUA, resumoTaxas, salvarTaxa, validarTaxa, type TaxaBairro,
} from './taxasBairro'
import { erroMsg, useGestor } from './ui'

type Campos = { bairro: string; kmReferencia: string; taxaCliente: string; taxaEntregador: string; ativo: boolean; observacao: string }
const vazio: Campos = { bairro: '', kmReferencia: '', taxaCliente: '', taxaEntregador: '', ativo: true, observacao: '' }
const txt = (v: number | null) => (v == null ? '' : String(v).replace('.', ','))
const camposDe = (t: TaxaBairro): Campos => ({ bairro: t.bairro, kmReferencia: txt(t.kmReferencia), taxaCliente: txt(t.taxaCliente), taxaEntregador: txt(t.taxaEntregador), ativo: t.ativo, observacao: t.observacao ?? '' })

function LojaFica({ valor }: { valor: number }) {
  return <b className={valor >= 0 ? 'tx-verde' : 'tx-vermelho'}>{money(valor)}</b>
}

/** Formulário de taxa (novo bairro ou edição na linha). */
function FormTaxa({ inicial, onSalvar, onCancelar }: { inicial: Campos; onSalvar: (c: Campos) => void; onCancelar: () => void }) {
  const [c, setC] = useState<Campos>(inicial)
  return (
    <div className="tx-form">
      <div className="ent-form">
        <label className="field">Bairro<input value={c.bairro} onChange={(e) => setC({ ...c, bairro: e.target.value })} maxLength={80} /></label>
        <label className="field">Km (referência)<input inputMode="decimal" value={c.kmReferencia} onChange={(e) => setC({ ...c, kmReferencia: e.target.value })} placeholder="opcional" /></label>
        <label className="field">Taxa do cliente (R$)<input inputMode="decimal" value={c.taxaCliente} onChange={(e) => setC({ ...c, taxaCliente: e.target.value })} placeholder="0 = grátis" /></label>
        <label className="field">Entregador recebe (R$)<input inputMode="decimal" value={c.taxaEntregador} onChange={(e) => setC({ ...c, taxaEntregador: e.target.value })} /></label>
        <label className="field">Observação<input value={c.observacao} onChange={(e) => setC({ ...c, observacao: e.target.value })} maxLength={200} /></label>
        <label className="field tx-check"><input type="checkbox" checked={c.ativo} onChange={(e) => setC({ ...c, ativo: e.target.checked })} /> Ativo</label>
      </div>
      <div className="ent-linha ent-acoes">
        <button className="btn" onClick={() => onSalvar(c)}>Salvar</button>
        <button className="btn ghost" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  )
}

/** Gestor: taxas de entrega por bairro (cliente x entregador x quanto a loja fica). */
export default function TaxasBairro() {
  const { gestor } = useGestor()
  const st = useAsync(async () => (gestor ? Promise.all([carregarTaxas(), entregasComBairro()]) : null), [gestor])
  const [editando, setEditando] = useState<string | null>(null)
  const [novo, setNovo] = useState(false)
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<string>()

  if (!gestor) return <div className="ent"><PageHead title="Taxas por bairro" /><Notice>Só gestores veem as taxas. Na cozinha, use <a href="#/entregas/dia">Entregas do dia</a>.</Notice></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const [carga, entregas] = st.data
  const { origem, taxas } = carga

  if (origem === 'sem_migracao') {
    return (
      <div className="ent">
        <PageHead title="Taxas por bairro" />
        <Notice tone="red">Esta tela ainda não funciona: falta aplicar a atualização do banco <code>{MIGRACAO}</code> (tabela <code>taxas_bairro</code>). Peça ao responsável pelo sistema; depois recarregue a página.</Notice>
      </div>
    )
  }

  const resumo = resumoTaxas(taxas)
  const conf = conferirCobranca(entregas, taxas)
  const temConferencia = conf.length > 0

  const executar = async (fn: () => Promise<void>, ok: string) => {
    setErro(undefined); setMsg(undefined)
    try { await fn(); setMsg(ok); st.reload() } catch (e) { setErro(erroMsg(e)) }
  }
  const salvarNovo = (c: Campos) => executar(async () => { const d = validarTaxa(c); await novaTaxa({ ...d, ativo: c.ativo, observacao: c.observacao }); setNovo(false) }, 'Bairro cadastrado.')
  const salvarEdit = (id: string, c: Campos) => executar(async () => { const d = validarTaxa(c); await salvarTaxa(id, { ...d, ativo: c.ativo, observacao: c.observacao }); setEditando(null) }, 'Taxa salva.')
  const apagar = (t: TaxaBairro) => { if (confirm(`Apagar a taxa do bairro “${t.bairro}”?`)) executar(() => apagarTaxa(t.id), 'Taxa apagada.') }

  return (
    <div className="ent">
      <PageHead title="Taxas por bairro" sub="Quanto o cliente paga de entrega, quanto o entregador recebe e quanto a loja fica em cada bairro." />
      {origem === 'demo' && <Notice tone="info">Modo demonstração: dados de exemplo, nada é gravado no banco.</Notice>}
      {erro && <Notice tone="red">{erro}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}

      <div className="grid g4">
        <Stat label="Bairros cadastrados" value={number(resumo.total)} hint={`${resumo.ativos} ativo(s)`} />
        <Stat label="Entrega grátis pro cliente" value={number(resumo.gratis)} hint="taxa do cliente R$ 0" />
        <Stat label="A loja banca parte" value={number(resumo.lojaPaga)} tone={resumo.lojaPaga > 0 ? 'warn' : undefined} hint="entregador recebe mais que a taxa" />
      </div>

      <Notice tone="info">
        <b>Régua de referência</b> (combinada com o cliente): {REGUA}.
      </Notice>

      <Card
        title="Tabela de taxas"
        sub="Ordenada por distância. “Loja fica” é a taxa do cliente menos o que o entregador recebe."
        right={!novo && <button className="btn" onClick={() => { setNovo(true); setEditando(null); setErro(undefined); setMsg(undefined) }}>+ Novo bairro</button>}
      >
        {novo && (
          <div className="tx-bloco">
            <h4 className="tx-titulo">Novo bairro</h4>
            <FormTaxa inicial={vazio} onSalvar={salvarNovo} onCancelar={() => setNovo(false)} />
          </div>
        )}
        {!taxas.length && !novo ? <Empty>Nenhum bairro cadastrado ainda. Use “Novo bairro” para começar.</Empty> : null}
        {taxas.length > 0 && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Bairro</th><th className="r">Km</th><th className="r">Taxa do cliente</th>
                  <th className="r">Entregador recebe</th><th className="r">Loja fica</th><th>Situação</th><th></th>
                </tr>
              </thead>
              <tbody>
                {taxas.map((t) => (
                  editando === t.id ? (
                    <tr key={t.id}><td colSpan={7}>
                      <FormTaxa inicial={camposDe(t)} onSalvar={(c) => salvarEdit(t.id, c)} onCancelar={() => setEditando(null)} />
                    </td></tr>
                  ) : (
                    <tr key={t.id} className={t.ativo ? '' : 'tx-inativo'}>
                      <td>
                        {t.bairro}
                        {entregaGratis(t) && <> <Badge tone="blue">grátis</Badge></>}
                        {t.observacao && <small className="tx-obs">{t.observacao}</small>}
                      </td>
                      <td className="r">{t.kmReferencia == null ? '—' : number(t.kmReferencia)}</td>
                      <td className="r">{money(t.taxaCliente)}</td>
                      <td className="r">{money(t.taxaEntregador)}</td>
                      <td className="r"><LojaFica valor={lojaFica(t)} /></td>
                      <td>{t.ativo ? <Badge tone="ok">ativo</Badge> : <Badge tone="mute">inativo</Badge>}</td>
                      <td className="r tx-botoes">
                        <button className="btn ghost" onClick={() => { setEditando(t.id); setNovo(false); setErro(undefined); setMsg(undefined) }}>Editar</button>
                        <button className="btn ghost" onClick={() => apagar(t)} aria-label={`Apagar ${t.bairro}`}>Apagar</button>
                      </td>
                    </tr>
                  )
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'taxas_bairro'}</Source>
      </Card>

      <Card title="Conferência: taxa cadastrada x taxa cobrada" sub="Onde a entrega foi cobrada diferente do que está na tabela.">
        {temConferencia ? (
          <div className="scroll">
            <table>
              <thead><tr><th>Bairro</th><th className="r">Cadastrada</th><th className="r">Cobrada (média)</th><th className="r">Entregas</th><th></th></tr></thead>
              <tbody>
                {conf.map((c) => (
                  <tr key={c.bairro} className={c.diferente ? 'tx-difere' : ''}>
                    <td>{c.bairro}</td>
                    <td className="r">{c.cadastrada == null ? <Badge tone="warn">não cadastrado</Badge> : money(c.cadastrada)}</td>
                    <td className="r">{money(c.cobradaMedia)}</td>
                    <td className="r">{number(c.entregas)}</td>
                    <td>{c.diferente && <Badge tone="red">diferente</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>A conferência aparece quando as entregas tiverem bairro. Hoje as entregas ainda não trazem o bairro.</Empty>
        )}
        <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'entregas (bairro), taxas_bairro'}</Source>
      </Card>

      <Notice>
        <b>Como funciona:</b>
        <ul className="ent-ul">
          <li><b>Taxa do cliente</b> = cadastrar no Anota Aí e no iFood.</li>
          <li><b>Entregador recebe</b> = cadastrar na tabela da Foody.</li>
          <li><b>A loja fica</b> com a diferença entre as duas.</li>
        </ul>
      </Notice>
    </div>
  )
}
