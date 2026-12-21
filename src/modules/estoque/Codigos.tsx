// Estoque → Códigos de barras: lista os códigos ligados a insumos (insumo_codigos).
// Gestor corrige (insumo, quantidade por código, embalagem) ou apaga um código ligado errado.
// Cozinha (operador) só consulta: as regras do banco (RLS) também impedem alterar ou apagar.
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { apagarCodigo, corrigirCodigo, listarCodigosCadastrados, type CodigoCadastrado } from '../../lib/codigo/api'
import { filtrarPorNome, lerFator, semAcento } from '../../lib/codigo/busca'
import '../../lib/codigo/codigo.css'
import { usuarios } from '../historico/api'
import { carregarInsumosLista, type InsumoLista } from './api'
import { dataHora } from './ui'

const erroTxt = (e: unknown) => (e instanceof Error ? e.message : String(e))
const fmtFator = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 4, useGrouping: false })
const ORIGEM: Record<string, string> = { leitor: 'bipado numa tela', manual: 'cadastro manual', exemplo: 'exemplo' }

export default function Codigos() {
  const { role, session, demo } = useAuth()
  const gestor = role !== 'operador'
  const st = useAsync(async () => {
    const [codigos, insumos, pessoas] = await Promise.all([
      listarCodigosCadastrados(),
      carregarInsumosLista(),
      // Nomes de quem cadastrou: só o gestor enxerga o histórico de usuários.
      gestor ? usuarios().catch(() => []) : Promise.resolve([]),
    ])
    return { codigos, insumos, pessoas }
  }, [gestor])
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState<CodigoCadastrado | null>(null)
  const [erro, setErro] = useState<string>()
  const [ok, setOk] = useState<string>()

  const insumos = useMemo(() => new Map((st.data?.insumos ?? []).map((i) => [i.id, i])), [st.data])
  const pessoas = useMemo(() => new Map((st.data?.pessoas ?? []).map((p) => [p.ator, p.nome || p.email || null])), [st.data])
  const lista = useMemo(() => {
    const todos = st.data?.codigos ?? []
    const partes = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
    if (!partes.length) return todos
    return todos.filter((c) => {
      const txt = semAcento(`${c.codigo} ${insumos.get(c.insumoId)?.nome ?? ''} ${c.descricao ?? ''}`)
      return partes.every((p) => txt.includes(p))
    })
  }, [st.data, busca, insumos])

  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null

  const quem = (c: CodigoCadastrado) => {
    if (!c.criadoPor) return ORIGEM[c.origem] ?? 'sistema'
    if (c.criadoPor === session?.user.id) return 'Você'
    return pessoas.get(c.criadoPor) ?? 'outro usuário'
  }

  const apagar = async (c: CodigoCadastrado) => {
    const nome = insumos.get(c.insumoId)?.nome ?? 'insumo'
    if (!window.confirm(`Apagar o código ${c.codigo} (ligado a "${nome}")?\nNa próxima leitura, o sistema vai perguntar de novo qual insumo é.`)) return
    setErro(undefined); setOk(undefined)
    try { await apagarCodigo(c.id); setOk(`Código ${c.codigo} apagado.`); st.reload() } catch (e) { setErro(erroTxt(e)) }
  }

  return (
    <div className="est">
      <PageHead
        title="Códigos de barras"
        sub="Códigos ligados a cada insumo. Se um código foi ligado ao insumo errado, corrija aqui: as próximas leituras já usam a correção."
      />
      {!gestor && <Notice>Você pode consultar. Só o gestor corrige ou apaga códigos.</Notice>}
      {erro && <Notice tone="red">{erro}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}
      <Card>
        <label className="field est-quem"><span>Buscar</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código, insumo ou embalagem" inputMode="search" />
        </label>
        {!st.data.codigos.length ? <Empty>Nenhum código cadastrado ainda. Eles aparecem aqui quando alguém bipa um código novo no Recebimento, na Contagem ou nas Perdas.</Empty>
          : !lista.length ? <Empty>Nenhum código encontrado para “{busca}”.</Empty> : (
            <div className="scroll est-gap">
              <table className="est-tabela">
                <thead><tr><th>Código</th><th>Insumo</th><th className="r">Qtd. por código</th><th>Embalagem</th><th>Quem cadastrou</th><th>Quando</th>{gestor && <th />}</tr></thead>
                <tbody>
                  {lista.map((c) => {
                    const ins = insumos.get(c.insumoId)
                    return (
                      <tr key={c.id}>
                        <td data-r="Código"><b className="num">{c.codigo}</b></td>
                        <td data-r="Insumo">{ins ? ins.nome : 'Insumo não encontrado'}{ins && !ins.ativo && <span className="est-sub">insumo inativo</span>}</td>
                        <td className="r" data-r="Qtd. por código">{fmtFator(c.fator)} {ins?.unidadeCompra ?? ''}</td>
                        <td data-r="Embalagem">{c.descricao ?? '—'}</td>
                        <td data-r="Quem cadastrou">{quem(c)}</td>
                        <td data-r="Quando">{dataHora(c.criadoEm)}</td>
                        {gestor && (
                          <td className="est-acoes-td"><span className="est-acoes">
                            <button className="btn ghost est-mini" onClick={() => { setErro(undefined); setOk(undefined); setEditando(c) }}>Corrigir</button>
                            <button className="btn ghost est-mini est-neg" onClick={() => apagar(c)}>Apagar</button>
                          </span></td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        <p className="est-legenda">
          {lista.length} de {st.data.codigos.length} código(s). “Qtd. por código” = quantas unidades de compra do insumo entram a cada leitura (ex.: fardo com 12 latas).
          Códigos gravados no próprio cadastro do insumo (campos antigos) não aparecem aqui.
        </p>
        <Source>{demo ? 'dados de exemplo' : 'insumo_codigos, insumos'}</Source>
      </Card>
      {editando && createPortal(
        <Corrigir
          codigo={editando} insumos={st.data.insumos}
          fechar={() => setEditando(null)}
          salvo={(msg) => { setEditando(null); setOk(msg); st.reload() }}
        />, document.body,
      )}
    </div>
  )
}

function Corrigir({ codigo, insumos, fechar, salvo }: { codigo: CodigoCadastrado; insumos: InsumoLista[]; fechar: () => void; salvo: (msg: string) => void }) {
  const [escolhido, setEscolhido] = useState<InsumoLista | null>(() => insumos.find((i) => i.id === codigo.insumoId) ?? null)
  const [busca, setBusca] = useState('')
  const fatorInicial = fmtFator(codigo.fator)
  const [fatorTxt, setFatorTxt] = useState(fatorInicial)
  const [desc, setDesc] = useState(codigo.descricao ?? '')
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const opcoes = useMemo(() => filtrarPorNome(insumos.filter((i) => i.ativo), busca), [insumos, busca])
  // Sem mexer no campo, mantém o valor exato do banco (o texto mostra no máximo 4 casas).
  const fator = fatorTxt === fatorInicial ? codigo.fator : lerFator(fatorTxt)

  const salvar = async () => {
    if (!escolhido) return setErro('Escolha o insumo.')
    if (fator == null) return setErro('Quantidade inválida. Use um número maior que zero (ex.: 1, 12 ou 0,5).')
    setErro(undefined); setOcupado(true)
    try {
      await corrigirCodigo(codigo.id, { insumoId: escolhido.id, fator, descricao: desc })
      salvo(`Código ${codigo.codigo} corrigido: agora é “${escolhido.nome}”.`)
    } catch (e) { setErro(erroTxt(e)) } finally { setOcupado(false) }
  }

  return (
    <div className="cod-overlay" role="dialog" aria-modal="true" aria-labelledby="cod-corrigir-t" onKeyDown={(e) => { if (e.key === 'Escape') fechar() }}>
      <div className="cod-modal">
        <header>
          <div>
            <h3 id="cod-corrigir-t">Corrigir código</h3>
            <p>Código <b className="num">{codigo.codigo}</b></p>
          </div>
          <button className="btn ghost" onClick={fechar} aria-label="Fechar">Fechar</button>
        </header>
        <div className="cod-modal-corpo">
          {escolhido ? (
            <p className="cod-escolhido"><span>Insumo: <b>{escolhido.nome}</b></span> <button type="button" className="btn ghost" onClick={() => setEscolhido(null)}>Trocar</button></p>
          ) : (
            <>
              <label className="field"><span>Qual é o insumo certo?</span>
                <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" />
              </label>
              {!opcoes.length ? <p className="cod-dica">Nenhum insumo ativo com esse nome.</p> : (
                <ul className="cod-opcoes">
                  {opcoes.map((i) => (
                    <li key={i.id}><button type="button" onClick={() => { setEscolhido(i); setErro(undefined) }}><b>{i.nome}</b><small>{i.unidadeCompra}</small></button></li>
                  ))}
                </ul>
              )}
            </>
          )}
          <label className="field"><span>Quantos {escolhido ? `“${escolhido.unidadeCompra}”` : 'unidades de compra'} vêm em cada embalagem com este código?</span>
            <input inputMode="decimal" value={fatorTxt} onChange={(e) => setFatorTxt(e.target.value)} aria-invalid={fator == null} />
          </label>
          <p className="cod-dica">Normalmente 1. Exemplo: se o insumo é contado em “lata” e este código é do fardo com 12, ponha 12.</p>
          <label className="field"><span>Embalagem / marca (opcional)</span>
            <input value={desc} maxLength={80} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: fardo 12 latas, marca X" />
          </label>
          {erro && <p className="cod-aviso red" role="alert">{erro}</p>}
        </div>
        <footer>
          <button className="btn" disabled={!escolhido || ocupado} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar correção'}</button>
          <button className="btn ghost" onClick={fechar} disabled={ocupado}>Cancelar</button>
        </footer>
      </div>
    </div>
  )
}
