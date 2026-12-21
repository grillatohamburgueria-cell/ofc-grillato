import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import * as api from './api'
import { AREAS, agrupar, coisa, diff, frase, origemTexto, primeiroNome, tabelasDaArea, textoBusca, type Area, type Evento, type Grupo } from './frases'

type Periodo = '1' | '7' | '30' | '90' | 'outro'
const OPERACOES = [
  { v: '', t: 'Tudo' },
  { v: 'INSERT', t: 'Criou' },
  { v: 'UPDATE', t: 'Alterou' },
  { v: 'DELETE', t: 'Excluiu' },
]

export default function Historico() {
  const demo = isDemo()
  const [params, setParams] = useSearchParams()
  const item = params.get('tabela') && params.get('id') ? { tabela: params.get('tabela')!, id: params.get('id')! } : null

  const hoje = today()
  const [periodo, setPeriodo] = useState<Periodo>('7')
  const [desde, setDesde] = useState(addDays(hoje, -6))
  const [ate, setAte] = useState(hoje)
  const [ator, setAtor] = useState('')
  const [area, setArea] = useState<Area | ''>('')
  const [op, setOp] = useState('')
  const [busca, setBusca] = useState('')
  const [acessos, setAcessos] = useState(false)
  const [extra, setExtra] = useState<Evento[]>([])
  const [temMais, setTemMais] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [erroMais, setErroMais] = useState<string | null>(null)

  const intervalo = periodo === 'outro' ? { desde: desde || null, ate: ate || null } : { desde: addDays(hoje, -(Number(periodo) - 1)), ate: hoje }
  const filtro: api.Filtro = {
    ...intervalo, ator: ator || null, tabelas: area ? tabelasDaArea(area) : null, acoes: op ? (op === 'DELETE' ? ['DELETE', 'EXCLUSAO'] : [op]) : null,
    acessos, item, antesDe: null,
  }
  const chave = JSON.stringify(filtro)
  const res = useAsync(() => api.carregar(filtro), [chave])
  const pessoas = useAsync(api.usuarios, [])

  useEffect(() => { setExtra([]); setTemMais(res.data?.temMais ?? false); setErroMais(null) }, [res.data])

  async function maisAntigos() {
    const todos = [...(res.data?.eventos ?? []), ...extra]
    const ultimo = todos[todos.length - 1]
    if (!ultimo) return
    setCarregandoMais(true)
    setErroMais(null)
    try {
      const r = await api.carregar({ ...filtro, antesDe: ultimo.criado_em })
      setExtra((x) => [...x, ...r.eventos])
      setTemMais(r.temMais)
    } catch (e) {
      setErroMais((e as Error).message)
    } finally {
      setCarregandoMais(false)
    }
  }

  const eventos = useMemo(() => {
    const todos = [...(res.data?.eventos ?? []), ...extra]
    const b = busca.trim().toLowerCase()
    return b ? todos.filter((e) => textoBusca(e).includes(b)) : todos
  }, [res.data, extra, busca])
  const dias = useMemo(() => porDia(agrupar(eventos)), [eventos])

  return (
    <div className="hi">
      <PageHead title="Histórico de mudanças" sub="Quem mudou o quê, quando e de onde. Ninguém consegue editar nem apagar estes registros." />
      {demo && <Notice tone="info">Dados de exemplo (pessoas e valores inventados). No modo demonstração nada é gravado.</Notice>}

      {item ? (
        <Notice>
          Mostrando só o histórico de um{coisa(item.tabela).g === 'f' ? 'a' : ''} {coisa(item.tabela).um}.{' '}
          <button className="hi-link" onClick={() => setParams({})}>Ver o histórico completo</button>
        </Notice>
      ) : (
        <section className="hi-filtros card" aria-label="Filtros">
          <label className="field">Período
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
              <option value="1">Hoje</option>
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="outro">Escolher datas</option>
            </select>
          </label>
          {periodo === 'outro' && (
            <>
              <label className="field">De<input type="date" value={desde} max={ate || undefined} onChange={(e) => setDesde(e.target.value)} /></label>
              <label className="field">Até<input type="date" value={ate} min={desde || undefined} onChange={(e) => setAte(e.target.value)} /></label>
            </>
          )}
          <label className="field">Quem
            <select value={ator} onChange={(e) => setAtor(e.target.value)}>
              <option value="">Todos</option>
              {(pessoas.data ?? []).map((u) => <option key={u.ator} value={u.ator}>{primeiroNome(u.nome, u.email) ?? 'Usuário'}{u.email ? ` (${u.email})` : ''}</option>)}
              <option value="sistema">Rotinas e sistema (sem pessoa)</option>
            </select>
          </label>
          <label className="field">Área
            <select value={area} onChange={(e) => setArea(e.target.value as Area | '')}>
              <option value="">Todas</option>
              {AREAS.filter((a) => a !== 'Acessos e segurança' || acessos).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="field">O que foi feito
            <select value={op} onChange={(e) => setOp(e.target.value)}>
              {OPERACOES.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
            </select>
          </label>
          <label className="field hi-busca">Procurar
            <input type="search" value={busca} placeholder="Ex.: aluguel, 364,68, Ana" onChange={(e) => setBusca(e.target.value)} />
          </label>
          <label className="hi-check"><input type="checkbox" checked={acessos} onChange={(e) => setAcessos(e.target.checked)} /> Mostrar também entradas no sistema e configurações</label>
        </section>
      )}

      {res.error && <ErrorBox error={res.error} />}
      {res.loading && !res.data && <Loading />}
      {res.data && !eventos.length && (
        <Empty>
          {busca ? 'Nada encontrado com esse texto nos registros carregados.' : item ? 'Nenhuma mudança registrada para este item ainda.' : 'Nenhuma mudança neste período.'}
          {' '}O histórico começa a contar a partir do dia em que foi ligado no banco.
        </Empty>
      )}

      {dias.map((d) => (
        <section key={d.dia} className="hi-dia">
          <h2>{rotuloDia(d.dia, hoje)}</h2>
          <ol className="hi-lista">
            {d.grupos.map((g) => <ItemGrupo key={g.chave} g={g} />)}
          </ol>
        </section>
      ))}

      {temMais && (
        <div className="hi-mais">
          <button className="btn ghost" disabled={carregandoMais} onClick={maisAntigos}>{carregandoMais ? 'Carregando…' : 'Carregar mais antigos'}</button>
          {erroMais && <ErrorBox error={erroMais} />}
        </div>
      )}
      {busca && (temMais || res.data?.temMais) && <p className="hi-nota">A busca olha só os registros já carregados. Use “Carregar mais antigos” para procurar mais para trás.</p>}

      <Source>auditoria_acesso (trilha imutável, só gestores leem; registros com mais de 400 dias são apagados automaticamente)</Source>
    </div>
  )
}

function ItemGrupo({ g }: { g: Grupo }) {
  const [aberto, setAberto] = useState(false)
  const e = g.eventos[0]
  const d = e.detalhe ?? {}
  const n = g.eventos.length > 1 ? g.eventos.length : (e.qtd ?? 1)
  const hora = new Date(e.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const tom = e.acao === 'DELETE' || e.acao === 'EXCLUSAO' ? 'del' : e.acao === 'INSERT' ? 'ins' : e.acao === 'UPDATE' ? 'upd' : 'acc'
  const temDetalhe = g.eventos.length > 1 || !!d.lote || diff(e).length > 0
  return (
    <li className={`hi-item ${tom}`}>
      <div className="hi-linha">
        <time dateTime={e.criado_em}>{hora}</time>
        <div className="hi-texto">
          <p>{g.frase}</p>
          <div className="hi-selos">
            <Badge tone={e.origem === 'app' ? 'blue' : 'mute'}>{origemTexto(e.origem)}</Badge>
            {d.automatico && <Badge tone="mute">automático</Badge>}
            {n > 1 && <Badge tone="mute">{n} registros</Badge>}
            {(e.acao === 'DELETE' || e.acao === 'EXCLUSAO') && <Badge tone="red">exclusão</Badge>}
          </div>
        </div>
        {temDetalhe && (
          <button className="btn ghost hi-ver" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>{aberto ? 'Fechar' : 'Ver detalhes'}</button>
        )}
      </div>
      {aberto && <Detalhes g={g} />}
    </li>
  )
}

function Detalhes({ g }: { g: Grupo }) {
  const e = g.eventos[0]
  const d = e.detalhe ?? {}
  if (g.eventos.length > 1) {
    return <div className="hi-det">{g.eventos.map((x) => <Sub key={x.id} e={x} />)}</div>
  }
  if (d.lote) {
    const amostra = (d.amostra ?? []).map((a, i): Evento => ({ ...e, id: -i - 1, qtd: 1, alvo_id: a.id, detalhe: { ...d, lote: false, linha: a.linha, mudou: a.mudou, ref: a.ref } }))
    return (
      <div className="hi-det">
        <p className="hi-nota">
          Comando com {e.qtd ?? '?'} registros, guardado como um resumo para não encher o histórico.
          {amostra.length > 0 && ` Exemplos (${amostra.length} de ${e.qtd ?? '?'}):`}
        </p>
        {amostra.map((x) => <Sub key={x.id} e={x} />)}
        {e.acao !== 'INSERT' && (d.linhas?.length ?? 0) > 0 && <p className="hi-nota">As linhas apagadas ({d.linhas!.length}) ficam guardadas para recuperação.</p>}
      </div>
    )
  }
  return <div className="hi-det"><TabelaDiff e={e} /><Rodape e={e} /></div>
}

function Sub({ e }: { e: Evento }) {
  return (
    <div className="hi-sub">
      <p>{frase(e)}</p>
      <TabelaDiff e={e} />
    </div>
  )
}

function TabelaDiff({ e }: { e: Evento }) {
  const linhas = diff(e)
  if (!linhas.length) return null
  const soDepois = linhas.every((l) => l.antes === null)
  const soAntes = linhas.every((l) => l.depois === null)
  return (
    <table className={`hi-diff ${soAntes || soDepois ? "simples" : ""}`}>
      <thead>
        <tr><th>Campo</th>{!soDepois && <th>{soAntes ? 'Como estava' : 'Antes'}</th>}{!soAntes && <th>{soDepois ? 'Como ficou' : 'Depois'}</th>}</tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.campo}>
            <th scope="row">{l.campo}</th>
            {!soDepois && <td className="antes">{l.antes}</td>}
            {!soAntes && <td className="depois">{l.depois}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Rodape({ e }: { e: Evento }) {
  const partes = [new Date(e.criado_em).toLocaleString('pt-BR'), e.ator_email].filter(Boolean)
  return (
    <p className="hi-nota">
      {partes.join(' · ')}
      {e.alvo && e.alvo_id && e.acao !== 'LOGIN' && (
        <> · <Link to={`/sistema/historico?tabela=${encodeURIComponent(e.alvo)}&id=${encodeURIComponent(e.alvo_id)}`}>histórico deste item</Link></>
      )}
    </p>
  )
}

function porDia(grupos: Grupo[]): { dia: string; grupos: Grupo[] }[] {
  const out: { dia: string; grupos: Grupo[] }[] = []
  for (const g of grupos) {
    const dt = new Date(g.eventos[0].criado_em)
    const dia = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    const ult = out[out.length - 1]
    if (ult && ult.dia === dia) ult.grupos.push(g)
    else out.push({ dia, grupos: [g] })
  }
  return out
}

function rotuloDia(dia: string, hoje: string): string {
  if (dia === hoje) return 'Hoje'
  if (dia === addDays(hoje, -1)) return 'Ontem'
  const sem = new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' })
  return `${sem.charAt(0).toUpperCase()}${sem.slice(1)}, ${dateBR(dia)}`
}
