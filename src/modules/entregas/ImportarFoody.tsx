import { useState, type ChangeEvent } from 'react'
import { dateBR, money, number } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import { useAsync } from '../../lib/useAsync'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import {
  carregarImportacoes, importarRelatorioFoody, MIGRACAO_IMPORT, salvarConfigCombustivel,
  type ResultadoImport,
} from './foodyImport'
import {
  combustivelEstimado, custoPorKm, resumirPorDiaEntregador, totaisDe,
  type Combustivel, type ItemFoody,
} from './foodyRelatorio'
import { lerArquivoFoody } from './lerFoodyXls'
import { intervaloDe, PeriodoSel, SoGestor, useGestor, type Intervalo } from './ui'

type Previa = { arquivo: string; itens: ItemFoody[]; periodoInicio: string; periodoFim: string; avisos: string[] }
type Msg = { tom: 'ok' | 'red' | 'info'; texto: string }

/** Gestor: importa o "Relatório detalhado" do Foody e vê o pagamento por entregador por dia. */
export default function ImportarFoody() {
  const { gestor } = useGestor()
  const demo = isDemo()
  const [filtro, setFiltro] = useState<Intervalo>(() => intervaloDe('30d'))
  const [entregador, setEntregador] = useState<string>('')
  const st = useAsync(
    async () => (gestor ? carregarImportacoes({ ini: filtro.ini, fim: filtro.fim, entregador: entregador || null }) : null),
    [gestor, filtro.ini, filtro.fim, entregador],
  )

  const [previa, setPrevia] = useState<Previa>()
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<Msg>()
  const [lendo, setLendo] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  if (!gestor) return <div className="ent"><PageHead title="Importar relatório Foody" /><SoGestor /></div>

  const dados = st.data ?? undefined
  const combustivel = dados?.combustivel

  async function abrir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    setErro(undefined); setMsg(undefined); setPrevia(undefined)
    if (!f) return
    setLendo(true)
    try {
      const r = await lerArquivoFoody(f)
      if (!r.ok) { setErro(r.erro); return }
      setPrevia({ arquivo: f.name, itens: r.itens, periodoInicio: r.periodoInicio, periodoFim: r.periodoFim, avisos: r.avisos })
    } finally {
      setLendo(false)
    }
  }

  async function gravar() {
    if (!previa) return
    if (demo) { setMsg({ tom: 'info', texto: 'Modo demonstração: o resumo acima foi calculado no aparelho, mas nada foi gravado.' }); setPrevia(undefined); return }
    setOcupado(true)
    setMsg({ tom: 'info', texto: 'Gravando…' })
    try {
      const r = await importarRelatorioFoody(previa.itens)
      setMsg({ tom: 'ok', texto: fraseResultado(r) })
      setPrevia(undefined)
      st.reload()
    } catch (e) {
      setMsg({ tom: 'red', texto: `Não foi possível gravar: ${(e as Error).message}` })
    } finally {
      setOcupado(false)
    }
  }

  const semMigracao = dados?.origem === 'sem_migracao'

  return (
    <div className="ent">
      <PageHead title="Importar relatório Foody" sub="Traga as entregas do Foody para o sistema: quantas entregas, quanto cada entregador recebeu, quanto o cliente pagou e quanto a loja ficou — por dia e por entregador." />
      {demo && <Notice tone="info">Modo demonstração: números de exemplo, não são da Grillato. Você pode testar a leitura de um arquivo; nada é gravado.</Notice>}
      {semMigracao && (
        <Notice tone="red">
          Esta tela ainda não grava: falta aplicar a atualização do banco <code>{MIGRACAO_IMPORT}</code>. Peça ao responsável pelo sistema para aplicar; depois recarregue a página.
        </Notice>
      )}

      <Card title="Como importar (passo a passo)">
        <ol className="foody-passos">
          <li>No <strong>Foody</strong>, baixe o <strong>Relatório detalhado</strong> de entregas (arquivo .xls).</li>
          <li>Envie o arquivo aqui no botão abaixo. Confira a prévia e toque em <strong>Gravar</strong>.</li>
        </ol>
        <label className="btn fy-enviar">
          {lendo ? 'Lendo o arquivo…' : 'Escolher o relatório do Foody (.xls)'}
          <input type="file" accept=".xls,application/vnd.ms-excel" onChange={abrir} disabled={lendo} style={{ display: 'none' }} />
        </label>
        <p className="ent-mute" style={{ marginTop: 10 }}>
          O arquivo é lido no seu aparelho. Endereço, telefone, e-mail e nome do cliente são descartados antes de enviar. Reimportar o mesmo período não duplica.
        </p>
        {erro && <Notice tone="red">{erro}</Notice>}
      </Card>

      {previa && combustivel && (
        <Card title="Conferir antes de gravar" sub={`${previa.arquivo} · ${number(previa.itens.length)} entrega(s) · ${dateBR(previa.periodoInicio)} a ${dateBR(previa.periodoFim)}`}>
          {previa.avisos.map((a) => <Notice key={a}>{a}</Notice>)}
          <ResumoEntregas itens={previa.itens} combustivel={combustivel} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            <button className="btn" onClick={gravar} disabled={ocupado || semMigracao}>{ocupado ? 'Gravando…' : 'Gravar entregas'}</button>
            <button className="btn ghost" onClick={() => setPrevia(undefined)} disabled={ocupado}>Cancelar</button>
          </div>
        </Card>
      )}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}

      {combustivel && <Combustao combustivel={combustivel} demo={demo} onSalvo={st.reload} />}

      <Card title="Histórico de entregas importadas" sub="Filtre por período e por entregador. É o pagamento por entregador por dia.">
        <PeriodoSel valor={filtro} onChange={(v) => { setFiltro(v); setEntregador('') }} padrao="30d" />
        {dados && dados.entregadores.length > 1 && (
          <label className="field" style={{ marginTop: 8 }}>
            Entregador
            <select value={entregador} onChange={(e) => setEntregador(e.target.value)}>
              <option value="">Todos</option>
              {dados.entregadores.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        {st.loading && !st.data ? <Loading /> : st.error ? <ErrorBox error={st.error} /> : !dados ? null
          : semMigracao ? <Empty>Importe o primeiro relatório para ver o resumo aqui.</Empty>
          : dados.itens.length === 0 ? <Empty>Nenhuma entrega do Foody neste período. Importe um relatório acima.</Empty>
          : <ResumoEntregas itens={dados.itens} combustivel={dados.combustivel} />}
      </Card>

      <Source>entregas (origem "foody_relatorio"), v_entregas_resumo, configuracoes (chave "combustivel_entrega"). Relatório detalhado do Foody Delivery, lido no aparelho.</Source>
      <style>{CSS}</style>
    </div>
  )
}

function fraseResultado(r: ResultadoImport): string {
  const partes = [`${number(r.importadas)} nova(s)`]
  if (r.atualizadas) partes.push(`${number(r.atualizadas)} atualizada(s)`)
  if (r.ignoradas) partes.push(`${number(r.ignoradas)} ignorada(s)`)
  if (r.jaRegistradas) partes.push(`${number(r.jaRegistradas)} já registrada(s) por outra via`)
  const periodo = r.periodoInicio ? ` (${dateBR(r.periodoInicio)} a ${dateBR(r.periodoFim)})` : ''
  return `Pronto! Entregas gravadas${periodo}: ${partes.join(', ')}.`
}

/** Resumo por dia e por entregador: o pagamento por entregador por dia, bem destacado. */
function ResumoEntregas({ itens, combustivel }: { itens: ItemFoody[]; combustivel: Combustivel }) {
  const linhas = resumirPorDiaEntregador(itens)
  const t = totaisDe(linhas)
  const combTotal = combustivelEstimado(t.kmTotal, combustivel)
  return (
    <>
      <div className="grid g4" style={{ marginTop: 6 }}>
        <Stat tone="hero" label="A loja ficou" value={money(t.lojaFica)} hint="taxa do cliente − taxa do entregador" />
        <Stat label="Entregadores receberam" value={money(t.taxaEntregador)} hint={`${number(t.nEntregas)} entrega(s)`} />
        <Stat label="Clientes pagaram de taxa" value={money(t.taxaCliente)} />
        <Stat label="Km rodados" value={`${number(t.kmTotal)} km`} hint={`combustível aprox. ${money(combTotal)}`} />
      </div>
      <div className="scroll" style={{ marginTop: 12 }}>
        <table className="fy-tab">
          <thead>
            <tr>
              <th>Dia</th><th>Entregador</th><th className="r">Entregas</th>
              <th className="r">Entregador recebeu</th><th className="r">Cliente pagou</th><th className="r">Loja ficou</th>
              <th className="r">Km</th><th className="r">Combustível aprox.</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={`${l.data}|${l.entregador}`}>
                <td>{dateBR(l.data)}</td>
                <td>{l.entregador}</td>
                <td className="r">{number(l.nEntregas)}</td>
                <td className="r fy-pag"><strong>{money(l.taxaEntregador)}</strong></td>
                <td className="r">{money(l.taxaCliente)}</td>
                <td className={`r ${l.lojaFica < 0 ? 'fin-neg' : ''}`}>{money(l.lojaFica)}</td>
                <td className="r">{number(l.kmTotal)}</td>
                <td className="r">{money(combustivelEstimado(l.kmTotal, combustivel))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="fy-total">
              <td colSpan={2}>Total</td>
              <td className="r">{number(t.nEntregas)}</td>
              <td className="r">{money(t.taxaEntregador)}</td>
              <td className="r">{money(t.taxaCliente)}</td>
              <td className="r">{money(t.lojaFica)}</td>
              <td className="r">{number(t.kmTotal)}</td>
              <td className="r">{money(combTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="ent-mute" style={{ marginTop: 8 }}>
        A coluna <strong>Entregador recebeu</strong> é o pagamento daquele entregador naquele dia. Combustível é uma estimativa (km × custo por km).
      </p>
    </>
  )
}

/** Config do custo de combustível das entregas. */
function Combustao({ combustivel, demo, onSalvo }: { combustivel: Combustivel; demo: boolean; onSalvo: () => void }) {
  const [editar, setEditar] = useState(false)
  const [preco, setPreco] = useState(String(combustivel.precoLitro).replace('.', ','))
  const [kml, setKml] = useState(String(combustivel.kmPorLitro).replace('.', ','))
  const [msg, setMsg] = useState<Msg>()
  const [ocupado, setOcupado] = useState(false)
  const custoKm = custoPorKm(combustivel)

  async function salvar() {
    const c: Combustivel = { precoLitro: Number(preco.replace(',', '.')), kmPorLitro: Number(kml.replace(',', '.')) }
    setOcupado(true); setMsg(undefined)
    try {
      await salvarConfigCombustivel(c)
      setMsg({ tom: 'ok', texto: demo ? 'Modo demonstração: nada foi gravado.' : 'Combustível salvo.' })
      setEditar(false)
      onSalvo()
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Card
      title="Combustível das entregas"
      sub={`Custo por km = preço do litro ÷ km por litro = ${money(custoKm)}/km`}
      right={!editar ? <button className="btn ghost" onClick={() => setEditar(true)}>Editar</button> : undefined}
    >
      {!editar ? (
        <p className="ent-mute">Preço do litro <strong>{money(combustivel.precoLitro)}</strong> · faz <strong>{number(combustivel.kmPorLitro)} km por litro</strong>.</p>
      ) : (
        <div className="ent-form">
          <label className="field">Preço do litro (R$)
            <input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} />
          </label>
          <label className="field">Km por litro
            <input inputMode="decimal" value={kml} onChange={(e) => setKml(e.target.value)} />
          </label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn" onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
            <button className="btn ghost" onClick={() => { setEditar(false); setMsg(undefined) }} disabled={ocupado}>Cancelar</button>
          </div>
        </div>
      )}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}
    </Card>
  )
}

const CSS = `
.foody-passos { margin: 0 0 14px; padding-left: 22px; display: grid; gap: 8px; font-size: 16px; line-height: 1.4; }
.fy-enviar { cursor: pointer; width: fit-content; font-size: 16px; padding: 12px 20px; }
.fy-tab { width: 100%; border-collapse: collapse; font-size: 14px; }
.fy-tab th, .fy-tab td { padding: 8px 6px; text-align: left; border-bottom: 1px solid var(--line); white-space: nowrap; }
.fy-tab th.r, .fy-tab td.r { text-align: right; }
.fy-tab .fy-pag { background: var(--ok-soft, rgba(16,160,80,.08)); }
.fy-tab tfoot .fy-total td { font-weight: 700; border-top: 2px solid var(--line); border-bottom: none; }
`
