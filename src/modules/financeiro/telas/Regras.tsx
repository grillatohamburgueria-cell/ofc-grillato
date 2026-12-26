import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { dateBR, money } from '../../../lib/format'
import { isDemo } from '../../../lib/demo'
import { GRUPO, GRUPOS, normalizarPadrao } from '../classificacao'
import {
  alcance, aplicarDemo, aplicavel, casa, classificadasPor, demoLinhas, demoRegras, excluirRegra, lerLinhas, lerRegras,
  padraoGenerico, PADRAO_MINIMO, salvarRegra, semClassificacao, type LinhaR, type Regra, type SentidoRegra,
} from '../regras'

const DIAS = 60
const SENTIDO_TXT: Record<SentidoRegra, string> = { saida: 'saída', entrada: 'entrada', ambos: 'entrada ou saída' }
// Estes dois o sistema acha sozinho (pares entre contas e conta marcada como pessoal); não viram regra.
const GRUPOS_REGRA = GRUPOS.filter((g) => g.id !== 'transferencia_interna' && g.id !== 'conta_pessoal')

type Rascunho = { padrao: string; sentido: SentidoRegra; grupo: string; categoria: string }
type Dados = { regras: Regra[]; linhas: LinhaR[] }

async function carregar(demo: boolean): Promise<Dados> {
  if (demo) {
    const regras = demoRegras()
    return { regras, linhas: aplicarDemo(regras, demoLinhas()) }
  }
  const [regras, linhas] = await Promise.all([lerRegras(), lerLinhas()])
  return { regras, linhas }
}

export default function Regras() {
  const demo = isDemo()
  const { data, error, loading, reload } = useAsync(() => carregar(demo), [demo])
  const [local, setLocal] = useState<Dados>()
  const [params, setParams] = useSearchParams()
  const [nova, setNova] = useState<Rascunho | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [apagando, setApagando] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState<string>()
  const [erro, setErro] = useState<string>()

  useEffect(() => { if (data) setLocal(data) }, [data])

  // Vindo de "Criar regra a partir desta linha" (tela Classificar).
  useEffect(() => {
    const p = params.get('padrao')
    if (p == null) return
    const s = params.get('sentido')
    setNova({ padrao: p, sentido: s === 'entrada' || s === 'saida' ? s : 'saida', grupo: '', categoria: '' })
    setEditando(null)
    setParams({}, { replace: true })
  }, [params, setParams])

  const regras = useMemo(() => local?.regras ?? [], [local])
  const linhas = useMemo(() => local?.linhas ?? [], [local])
  const desde = useMemo(() => new Date(Date.now() - DIAS * 86400000).toISOString().slice(0, 10), [])
  const recentes = useMemo(() => linhas.filter((l) => l.data >= desde), [linhas, desde])
  const porRegra = useMemo(() => alcance(regras, recentes), [regras, recentes])
  const pendentes = useMemo(() => semClassificacao(linhas), [linhas])
  const categorias = useMemo(() => [...new Set([...regras.map((r) => r.categoria).filter(Boolean) as string[], ...GRUPOS_REGRA.map((g) => g.nome)])].sort(), [regras])
  const grupos = useMemo(() => {
    const m = new Map<string, Regra[]>()
    for (const r of regras) m.set(r.grupo, [...(m.get(r.grupo) ?? []), r])
    const pos = (g: string) => { const i = GRUPOS.findIndex((x) => x.id === g); return i < 0 ? GRUPOS.length : i }
    return [...m.entries()].sort((a, b) => pos(a[0]) - pos(b[0]))
  }, [regras])
  const totalPorRegra = [...porRegra.values()].reduce((s, a) => s + a.lancamentos, 0)

  function abrirNova(r: Partial<Rascunho> = {}) {
    setNova({ padrao: '', sentido: 'saida', grupo: '', categoria: '', ...r })
    setEditando(null)
    setResultado(undefined)
    setErro(undefined)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function salvar(rasc: Rascunho, antiga: Regra | null) {
    setOcupado(true)
    setErro(undefined)
    setResultado(undefined)
    try {
      const reg = { padrao: normalizarPadrao(rasc.padrao), sentido: rasc.sentido, grupo: rasc.grupo, categoria: rasc.categoria.trim() || null }
      if (demo) {
        if (regras.some((r) => r.id !== antiga?.id && r.padrao === reg.padrao && r.sentido === reg.sentido)) throw new Error('Já existe uma regra com esse padrão e esse sentido. Edite a que já existe.')
        const novas = antiga ? regras.map((r) => (r.id === antiga.id ? { ...r, ...reg } : r)) : [...regras, { id: `d${Date.now()}`, ...reg }]
        const depois = aplicarDemo(novas, linhas, antiga, reg)
        const n = depois.filter((l, i) => l.origem === 'regra' && (l.grupo !== linhas[i].grupo || l.categoria !== linhas[i].categoria)).length
        setLocal({ regras: novas, linhas: depois })
        setResultado(`Demonstração (nada foi salvo no banco): ${n} lançamento${n === 1 ? '' : 's'} classificado${n === 1 ? '' : 's'} por regra.`)
      } else {
        setResultado(`Regra salva. ${await salvarRegra(reg, antiga, linhas)}`)
        reload()
      }
      setNova(null)
      setEditando(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  async function apagar(r: Regra) {
    setOcupado(true)
    setErro(undefined)
    setResultado(undefined)
    try {
      if (demo) {
        const novas = regras.filter((x) => x.id !== r.id)
        const n = classificadasPor(r, linhas).length
        setLocal({ regras: novas, linhas: aplicarDemo(novas, linhas, r) })
        setResultado(`Demonstração (nada foi salvo no banco): regra apagada, ${n} lançamento${n === 1 ? '' : 's'} reavaliado${n === 1 ? '' : 's'}.`)
      } else {
        setResultado(`Regra apagada. ${await excluirRegra(r, linhas)}`)
        reload()
      }
      setApagando(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <PageHead
        title="Regras automáticas"
        sub="O sistema classifica o extrato sozinho com estas regras. Quando a descrição tiver o texto da regra, o lançamento vai para o grupo escolhido. O que você classificou à mão nunca é trocado."
        actions={<>
          <button className="btn" onClick={() => abrirNova()} disabled={ocupado}>+ Nova regra</button>
          <Link className="btn ghost" to="/financeiro/classificar">Voltar para Classificar</Link>
        </>}
      />
      {demo && <Notice tone="info">Regras e lançamentos de exemplo. Aqui dá para testar: nada é salvo no banco.</Notice>}
      {loading && !local && <Loading />}
      {error && <ErrorBox error={error} />}
      {erro && <Notice tone="red">Não deu certo: {erro}</Notice>}
      {resultado && <Notice tone="ok">{resultado}</Notice>}

      {local && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="grid g4">
            <Stat label="Regras" value={String(regras.length)} hint="em uso pelo sistema" />
            <Stat label={`Classificados por regra (${DIAS} dias)`} value={String(totalPorRegra)} hint={`desde ${dateBR(desde)}`} tone="good" />
            <Stat label="Sem classificação" value={String(pendentes.reduce((s, p) => s + p.linhas.length, 0))} hint="no extrato inteiro" tone={pendentes.length ? 'warn' : undefined} />
            <Stat label="Tipos de lançamento sem regra" value={String(pendentes.length)} hint="cada um pode virar uma regra" />
          </div>

          {nova && (
            <FormRegra key={`${nova.sentido}|${nova.padrao}`} titulo="Nova regra" inicial={nova} antiga={null} linhas={linhas} categorias={categorias} ocupado={ocupado}
              onSalvar={(r) => salvar(r, null)} onCancelar={() => setNova(null)} />
          )}

          {pendentes.length > 0 && (
            <Card title="Ainda sem classificação" sub="Lançamentos parecidos, juntos pelo nome de quem pagou ou recebeu. Um toque cria a regra.">
              <div className="rg-pend">
                {pendentes.slice(0, 12).map((p) => (
                  <div key={`${p.sentido}|${p.padrao}`} className="rg-pend-item">
                    <div style={{ minWidth: 0 }}>
                      <div className="rg-padrao">«{p.padrao}»</div>
                      <div className="rg-meta">{p.linhas.length} lançamento{p.linhas.length > 1 ? 's' : ''} · {p.sentido === 'entrada' ? 'entrada' : 'saída'} · {money(p.total)}</div>
                    </div>
                    <button className="btn ghost" disabled={ocupado} onClick={() => abrirNova({ padrao: p.padrao, sentido: p.sentido })}>Criar regra</button>
                  </div>
                ))}
              </div>
              {pendentes.length > 12 && <div className="rg-meta" style={{ marginTop: 8 }}>E mais {pendentes.length - 12}. Veja todos em Classificar extrato.</div>}
            </Card>
          )}

          {regras.length === 0 ? (
            <Empty>Nenhuma regra ainda. Toque em "Nova regra" ou em "Criar regra" num lançamento sem classificação.</Empty>
          ) : grupos.map(([gid, lista]) => (
            <section key={gid} className="rg-grupo">
              <h2 className="rg-titulo">{GRUPO[gid]?.nome ?? gid} <span>{lista.length} regra{lista.length > 1 ? 's' : ''}</span></h2>
              <div className="rg-lista">
                {lista.map((r) => {
                  const a = porRegra.get(r.id) ?? { lancamentos: 0, total: 0, aMao: 0 }
                  if (editando === r.id) {
                    return (
                      <FormRegra key={r.id} titulo="Editar regra" antiga={r} linhas={linhas} categorias={categorias} ocupado={ocupado}
                        inicial={{ padrao: r.padrao, sentido: r.sentido, grupo: r.grupo, categoria: r.categoria ?? '' }}
                        onSalvar={(x) => salvar(x, r)} onCancelar={() => setEditando(null)} />
                    )
                  }
                  return (
                    <Card key={r.id} className="rg-item">
                      <div className="rg-frase">
                        Quando o extrato tiver <b className="rg-padrao">«{r.padrao}»</b> ({SENTIDO_TXT[r.sentido]}) → <b>{GRUPO[r.grupo]?.nome ?? r.grupo}</b>{r.categoria ? ` · ${r.categoria}` : ''}
                      </div>
                      <div className="rg-meta">
                        Últimos {DIAS} dias: {a.lancamentos ? `${a.lancamentos} lançamento${a.lancamentos > 1 ? 's' : ''} · ${money(a.total)}` : 'nenhum lançamento'}
                        {a.aMao > 0 && ` · ${a.aMao} classificado${a.aMao > 1 ? 's' : ''} à mão (a regra não muda)`}
                      </div>
                      {apagando === r.id ? (
                        <div className="rg-confirma">
                          <span>Apagar esta regra? O que ela classificou volta para "sem classificação".</span>
                          <button className="btn danger" disabled={ocupado} onClick={() => apagar(r)}>{ocupado ? 'Apagando…' : 'Sim, apagar'}</button>
                          <button className="btn ghost" disabled={ocupado} onClick={() => setApagando(null)}>Não</button>
                        </div>
                      ) : (
                        <div className="rg-acoes">
                          <button className="btn ghost" disabled={ocupado} onClick={() => { setEditando(r.id); setNova(null); setApagando(null) }}>Editar</button>
                          <button className="btn ghost" disabled={ocupado} onClick={() => { setApagando(r.id); setEditando(null) }}>Apagar</button>
                        </div>
                      )}
                    </Card>
                  )
                })}
              </div>
            </section>
          ))}
          <div className="source">Fonte: regras_extrato e extrato_bancario. Quem aplica as regras é o banco (fn_classificar_extrato), sempre que uma regra é salva ou apagada.</div>
        </div>
      )}
      <style>{CSS}</style>
    </>
  )
}

function FormRegra({ titulo, inicial, antiga, linhas, categorias, ocupado, onSalvar, onCancelar }: {
  titulo: string; inicial: Rascunho; antiga: Regra | null; linhas: LinhaR[]; categorias: string[]; ocupado: boolean
  onSalvar: (r: Rascunho) => void; onCancelar: () => void
}) {
  const [r, setR] = useState<Rascunho>(inicial)
  const padrao = normalizarPadrao(r.padrao)
  const curto = padrao.length < PADRAO_MINIMO
  const opcoes = GRUPOS_REGRA.filter((g) => r.sentido === 'ambos' || g.sentido === 'ambos' || g.sentido === r.sentido)
  const grupoValido = opcoes.some((g) => g.id === r.grupo)
  const achados = useMemo(() => (curto ? [] : linhas.filter((l) => casa({ padrao, sentido: r.sentido }, l))), [linhas, padrao, r.sentido, curto])
  const muda = achados.filter((l) => aplicavel({ grupo: r.grupo }, l)).length
  const id = antiga?.id ?? 'nova'

  function situacao(l: LinhaR): { txt: string; tom: 'ok' | 'mute' | 'warn' } {
    if (l.par) return { txt: 'transferência entre contas: não muda', tom: 'mute' }
    if (l.origem === 'usuario') return { txt: `à mão: ${GRUPO[l.grupo ?? '']?.nome ?? 'classificado'} (não muda)`, tom: 'mute' }
    if (!aplicavel({ grupo: r.grupo }, l)) return { txt: 'conta pessoal: não muda', tom: 'mute' }
    return { txt: l.grupo ? `hoje: ${GRUPO[l.grupo]?.nome ?? l.grupo}` : 'sem classificação', tom: l.grupo ? 'ok' : 'warn' }
  }

  return (
    <Card title={titulo} className="rg-form">
      <form onSubmit={(e) => { e.preventDefault(); if (!curto && grupoValido) onSalvar(r) }} style={{ display: 'grid', gap: 12 }}>
        <label className="field">
          Texto que aparece no extrato
          <input value={r.padrao} onChange={(e) => setR({ ...r, padrao: e.target.value })} placeholder="Ex.: nome do fornecedor" autoFocus autoComplete="off" />
          <span className="rg-dica">
            O sistema procura: <b className="rg-padrao">«{padrao || '…'}»</b> (sem acento, sem números, maiúsculo).
            {curto && ` Use pelo menos ${PADRAO_MINIMO} letras.`}
            {!curto && padraoGenerico(padrao) && <b className="rg-alerta"> Cuidado: texto muito genérico, pega quase tudo. Use o nome de quem pagou ou recebeu.</b>}
          </span>
        </label>
        <div className="rg-campos">
          <label className="field">
            Quando o dinheiro
            <select value={r.sentido} onChange={(e) => setR({ ...r, sentido: e.target.value as SentidoRegra })}>
              <option value="saida">sai (saída)</option>
              <option value="entrada">entra (entrada)</option>
              <option value="ambos">entra ou sai</option>
            </select>
          </label>
          <label className="field">
            Vai para o grupo
            <select value={grupoValido ? r.grupo : ''} onChange={(e) => setR({ ...r, grupo: e.target.value, categoria: r.categoria || '' })}>
              <option value="" disabled>Escolha…</option>
              {opcoes.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
            </select>
          </label>
          <label className="field">
            Categoria (opcional)
            <input value={r.categoria} onChange={(e) => setR({ ...r, categoria: e.target.value })} list={`rg-cat-${id}`} placeholder={GRUPO[r.grupo]?.nome ?? 'Ex.: Motoboy'} autoComplete="off" />
            <datalist id={`rg-cat-${id}`}>{categorias.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        </div>

        <div className="rg-prev">
          <div className="rg-meta">
            {curto ? 'Digite o texto para ver o que a regra pega.'
              : achados.length === 0 ? 'Nenhum lançamento do extrato tem esse texto (confira os espaços).'
              : `${achados.length} lançamento${achados.length > 1 ? 's' : ''} no extrato têm esse texto · ${muda} vão seguir a regra${achados.length > 10 ? ' · mostrando 10' : ''}`}
          </div>
          {achados.slice(0, 10).map((l) => {
            const s = situacao(l)
            return (
              <div key={l.id} className="rg-prev-linha">
                <span className="rg-prev-d">{dateBR(l.data)}</span>
                <span className="rg-prev-t" title={l.descricao ?? ''}>{l.descricao}</span>
                <span className={`rg-prev-v ${l.valor < 0 ? 'neg' : 'pos'}`}>{money(l.valor)}</span>
                <Badge tone={s.tom}>{s.txt}</Badge>
              </div>
            )
          })}
        </div>

        <div className="rg-acoes">
          <button className="btn" type="submit" disabled={ocupado || curto || !grupoValido}>{ocupado ? 'Salvando…' : 'Salvar e aplicar'}</button>
          <button className="btn ghost" type="button" onClick={onCancelar} disabled={ocupado}>Cancelar</button>
          {!grupoValido && !curto && <span className="rg-dica">Escolha o grupo.</span>}
        </div>
      </form>
    </Card>
  )
}

const CSS = `
.rg-grupo { display: grid; gap: 8px; }
.rg-titulo { font-family: var(--font-head); font-size: 17px; margin: 6px 0 0; display: flex; gap: 8px; align-items: baseline; }
.rg-titulo span { font-size: 13px; color: var(--mute); font-weight: 500; }
.rg-lista { display: grid; gap: 8px; }
.rg-item { padding: 12px 14px; }
.rg-frase { font-size: 15px; line-height: 1.45; overflow-wrap: anywhere; }
.rg-padrao { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .92em; white-space: pre-wrap; overflow-wrap: anywhere; }
.rg-meta { font-size: 13px; color: var(--mute); margin-top: 4px; }
.rg-acoes, .rg-confirma { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
.rg-confirma span { font-size: 14px; flex-basis: 100%; }
.rg-dica { font-size: 13px; color: var(--mute); }
.rg-alerta { color: var(--red); font-weight: 600; }
.rg-campos { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
.rg-form { box-shadow: var(--shadow), inset 3px 0 0 var(--blue); }
.rg-prev { display: grid; gap: 6px; padding: 10px 12px; border-radius: var(--radius); background: var(--panel-2); }
.rg-prev-linha { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 10px; align-items: center; font-size: 13px; padding: 6px 0; border-top: 1px solid var(--line); }
.rg-prev-linha .badge { grid-column: 1 / -1; justify-self: start; }
.rg-prev-d { color: var(--mute); white-space: nowrap; }
.rg-prev-t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.rg-prev-v { font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 600; }
.rg-prev-v.neg { color: var(--red); } .rg-prev-v.pos { color: var(--ok); }
.rg-pend { display: grid; gap: 0; }
.rg-pend-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid var(--line); }
.rg-pend-item:first-child { border-top: 0; }
.rg-pend-item .btn { white-space: nowrap; flex-shrink: 0; }
@media (min-width: 900px) { .rg-prev-linha { grid-template-columns: 90px 1fr auto auto; } .rg-prev-linha .badge { grid-column: auto; } }
`
