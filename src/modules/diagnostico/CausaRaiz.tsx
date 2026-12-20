import { useState } from 'react'
import { Badge, Card, Empty, Notice } from '../../ui/components'
import { money } from '../../lib/format'
import { causaRaiz, dadosUsados, todasLacunas, REGRA_CONFIANCA, type Problema } from './motor'
import { relatorioTexto } from './relatorio'
import type { EntradaDiagnostico } from './tipos'
import { ComDiagnostico, Fonte, ListaLacunas } from './ui'

const GRAU = { alto: ['ok', 'Alto'], medio: ['warn', 'Médio'], baixo: ['red', 'Baixo'] } as const

export default function CausaRaiz() {
  return (
    <ComDiagnostico titulo="Relatório de causa raiz" sub="Os problemas que explicam a falta de caixa, com evidência, confiança e ação sugerida." acoes={(e) => <Copiar e={e} />}>
      {(e) => <Conteudo e={e} />}
    </ComDiagnostico>
  )
}

function Copiar({ e }: { e: EntradaDiagnostico }) {
  const [msg, setMsg] = useState<string>()
  const [texto, setTexto] = useState<string>()
  async function copiar() {
    const t = relatorioTexto(e, causaRaiz(e))
    try {
      await navigator.clipboard.writeText(t)
      setMsg('Relatório copiado.')
      setTexto(undefined)
    } catch {
      setMsg('O navegador não deixou copiar. Selecione o texto abaixo e copie.')
      setTexto(t)
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
      <button className="btn" onClick={copiar}>Copiar relatório</button>
      {msg && <span role="status" style={{ fontSize: 13 }}>{msg}</span>}
      {texto && <textarea readOnly value={texto} rows={8} style={{ width: 'min(90vw, 520px)' }} onFocus={(ev) => ev.currentTarget.select()} />}
    </div>
  )
}

function Conteudo({ e }: { e: EntradaDiagnostico }) {
  const ps = causaRaiz(e)
  return (
    <>
      <Notice tone="info"><b>Grau de confiança.</b> {REGRA_CONFIANCA} Impactos são sempre estimativas.</Notice>
      <div className="dg-list section">
        {ps.length ? ps.map((p, i) => <ItemProblema key={p.id} p={p} n={i + 1} />) : <Empty>Nenhum problema pôde ser identificado com os dados disponíveis. Veja abaixo o que falta.</Empty>}
      </div>
      <div className="grid g2 section">
        <Card title="Dados usados">
          <div className="scroll">
            <table>
              <thead><tr><th>Fonte</th><th>Situação</th><th>Tabelas</th></tr></thead>
              <tbody>{dadosUsados(e).map((d) => (
                <tr key={d.id}><td>{d.nome}</td><td>{d.ok ? <Badge tone="ok">Carregado</Badge> : <Badge tone="red">Indisponível</Badge>}</td><td>{d.ok ? d.fontes.join(', ') : d.erro ?? '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
        <Card title="Informações que ainda faltam">
          <ListaLacunas itens={todasLacunas(e)} />
        </Card>
      </div>
    </>
  )
}

function ItemProblema({ p, n }: { p: Problema; n: number }) {
  const g = GRAU[p.confianca]
  return (
    <article className={`dg-item ${p.id === 'vendas' ? 'critica' : p.confianca === 'baixo' ? 'nv' : 'alta'}`}>
      <header>
        <h3>{n}. {p.problema}</h3>
        <span className="valor neg">{p.valor == null ? '—' : money(p.valor)}{p.valorEstimado && <small> (estimativa)</small>}</span>
      </header>
      <dl className="dg-campos">
        <dt>1. Problema identificado</dt><dd>{p.problema}</dd>
        <dt>2. Valor financeiro</dt><dd>{p.valor == null ? '— (não calculável com os dados atuais)' : `${money(p.valor)}${p.valorEstimado ? ' (estimativa)' : ''}`}</dd>
        <dt>3. Período</dt><dd>{p.periodo}</dd>
        <dt>4. Evidências</dt><dd><ul>{p.evidencias.map((x) => <li key={x}>{x}</li>)}</ul></dd>
        <dt>5. Causa provável</dt><dd>{p.causaProvavel}</dd>
        <dt>6. Grau de confiança</dt><dd><Badge tone={g[0]}>{g[1]}</Badge> {p.motivoConfianca}</dd>
        <dt>7. Ação corretiva sugerida</dt><dd>{p.acao}</dd>
        <dt>8. Impacto estimado</dt><dd>{p.impacto ? p.impacto.descricao : 'Não calculável com os dados atuais.'}</dd>
      </dl>
      <Fonte f={p.fontes} />
    </article>
  )
}
