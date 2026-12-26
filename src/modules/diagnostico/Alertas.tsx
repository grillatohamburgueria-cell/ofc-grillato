import { Badge } from '../../ui/components'
import { money } from '../../lib/format'
import { alertas, type Alerta } from './motor'
import type { EntradaDiagnostico } from './tipos'
import { ComDiagnostico, Fonte, SelSeveridade } from './ui'
import { AvisoRelatorioIfood } from '../financeiro/ifood/Aviso'

const PESO = { critica: 0, alta: 1, media: 2, baixa: 3 } as const
const ordem = (a: Alerta) => (a.status === 'alerta' ? PESO[a.severidade ?? 'baixa'] : a.status === 'nao_verificavel' ? 10 : 20)

export default function Alertas() {
  return (
    <ComDiagnostico titulo="Alertas" sub="Verificações automáticas sobre caixa, custos, margens e repasses.">
      {(e) => <Conteudo e={e} />}
    </ComDiagnostico>
  )
}

function Conteudo({ e }: { e: EntradaDiagnostico }) {
  const as = alertas(e, 30).sort((a, b) => ordem(a) - ordem(b))
  const n = (s: Alerta['status']) => as.filter((a) => a.status === s).length
  return (
    <>
      <AvisoRelatorioIfood />
      <div className="dg-resumo">
        <Badge tone="red">{n('alerta')} com alerta</Badge>
        <Badge tone="mute">{n('nao_verificavel')} não verificáveis ainda</Badge>
        <Badge tone="ok">{n('ok')} sem problema</Badge>
      </div>
      <div className="dg-list">{as.map((a) => <ItemAlerta key={a.id} a={a} />)}</div>
    </>
  )
}

function ItemAlerta({ a }: { a: Alerta }) {
  const cls = a.status === 'alerta' ? a.severidade ?? '' : a.status === 'ok' ? 'ok' : 'nv'
  return (
    <article className={`dg-item ${cls}`}>
      <header>
        <h3>
          {a.titulo}
          {a.status === 'alerta' ? <SelSeveridade s={a.severidade} /> : a.status === 'ok' ? <Badge tone="ok">Sem problema</Badge> : <Badge tone="mute">Não verificável ainda</Badge>}
        </h3>
        {a.valor != null && a.status === 'alerta' && <span className={`valor ${a.severidade === 'critica' || a.severidade === 'alta' ? 'neg' : ''}`}>{money(a.valor)}{a.estimativa && <small> (estimativa)</small>}</span>}
      </header>
      <p>{a.resumo}</p>
      {a.evidencias.length > 0 && <ul>{a.evidencias.map((x) => <li key={x}>{x}</li>)}</ul>}
      {a.falta && <div className="falta">{a.status === 'nao_verificavel' ? 'Falta: ' : 'Para confirmar: '}{a.falta}</div>}
      {a.fontes.length > 0 && <Fonte f={a.fontes} />}
    </article>
  )
}
