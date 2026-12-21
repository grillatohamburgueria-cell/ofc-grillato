import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { dateBR, money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { excluir, listar, salvar, type Manutencao as ItemManut, type RegistroManutencao } from './api'
import { BadgeAlerta, erroTexto, OrigemAviso } from './comum'
import { MANUTENCOES_SUGERIDAS } from './demo'
import { alertaPrazo, PESO_ALERTA, proximaManutencao } from './regras'

async function carregar() {
  const [m, r] = await Promise.all([listar('manutencoes', [{ col: 'ativo', op: 'eq', v: true }], 'nome'), listar('manutencoes_registros', [], 'data')])
  return { itens: m.itens, registros: r.itens, origem: m.origem, bloqueado: m.bloqueado || r.bloqueado }
}

/** Situação de cada manutenção (usada aqui e no resumo). */
export function situacaoManutencoes(itens: ItemManut[], registros: RegistroManutencao[], hoje: string) {
  return itens.map((m) => {
    const hist = registros.filter((r) => r.manutencao_id === m.id).sort((a, b) => b.data.localeCompare(a.data))
    const proxima = proximaManutencao(hist[0]?.data ?? null, m.periodicidade_meses, m.primeira_data)
    return { m, hist, proxima, ...alertaPrazo(proxima, hoje, m.aviso_dias) }
  }).sort((a, b) => PESO_ALERTA[a.alerta] - PESO_ALERTA[b.alerta] || (a.proxima ?? '9').localeCompare(b.proxima ?? '9'))
}

export default function Manutencao() {
  const st = useAsync(carregar, [])
  const [editando, setEditando] = useState(false)
  const [registrando, setRegistrando] = useState<string | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState<string>()
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { itens, registros, origem, bloqueado } = st.data
  const hoje = today()
  const linhas = situacaoManutencoes(itens, registros, hoje)
  const gasto12m = registros.filter((r) => r.data >= `${Number(hoje.slice(0, 4)) - 1}${hoje.slice(4)}` && r.custo != null)

  return (
    <div className="op san">
      <PageHead title="Manutenção de equipamentos" sub="Coifa, filtros, dedetização, caixa d’água, termômetro… Quando foi feito, quanto custou, quem fez e quando é a próxima." />
      <OrigemAviso origem={origem} bloqueado={bloqueado} o_que="As manutenções" />
      {!bloqueado && (
        <Card right={<button className="btn ghost op-mini" onClick={() => setEditando(!editando)}>{editando ? 'Fechar edição' : 'Editar lista'}</button>} title="Próximas">
          {editando ? <EditorManut itens={itens} onMudou={st.reload} /> : (
            <>
              {!itens.length && (
                <Empty>
                  Nenhuma manutenção cadastrada.{' '}
                  <button className="btn op-mini" onClick={async () => { try { for (const x of MANUTENCOES_SUGERIDAS) await salvar('manutencoes', { ...x, equipamento: null, primeira_data: null, aviso_dias: 15, fornecedor: null, observacao: null, ativo: true }); st.reload() } catch (e) { setErro(erroTexto(e)) } }}>Começar com a lista sugerida</button>
                </Empty>
              )}
              <ul className="san-tarefas">
                {linhas.map(({ m, hist, proxima, alerta, dias }) => (
                  <li key={m.id} className={alerta}>
                    <div>
                      <b>{m.nome}</b>
                      <small className="op-sub">
                        {m.equipamento ? `${m.equipamento} · ` : ''}{m.periodicidade_meses ? `a cada ${m.periodicidade_meses} ${m.periodicidade_meses === 1 ? 'mês' : 'meses'}` : 'sem periodicidade'}
                        {hist[0] ? ` · última: ${dateBR(hist[0].data)}${hist[0].custo != null ? ` (${money(hist[0].custo)})` : ''}` : ' · nunca registrada'}
                        {proxima ? ` · próxima: ${dateBR(proxima)}` : ''}
                      </small>
                      {alerta === 'sem_data' && <small className="op-sub">Registre a última vez que foi feita ou marque a data da primeira (Editar lista).</small>}
                      {aberto === m.id && (
                        <ul className="op-lista compacta">
                          {!hist.length && <li>Sem histórico.</li>}
                          {hist.map((h) => (
                            <li key={h.id}><span>{dateBR(h.data)} · {h.fornecedor ?? 'sem fornecedor'}{h.observacao ? ` · ${h.observacao}` : ''}</span>
                              <span className="op-acoes"><span className="op-qtd">{money(h.custo)}</span><button className="btn ghost op-mini" onClick={async () => { if (confirm('Apagar este registro?')) { try { await excluir('manutencoes_registros', h.id); st.reload() } catch (e) { setErro(erroTexto(e)) } } }}>Apagar</button></span></li>
                          ))}
                        </ul>
                      )}
                      {registrando === m.id && <FormFeita m={m} onFim={(ok) => { setRegistrando(null); if (ok) st.reload() }} />}
                    </div>
                    <div className="san-tarefa-acoes">
                      <BadgeAlerta a={alerta} dias={dias} />
                      <button className="btn op-mini" onClick={() => setRegistrando(registrando === m.id ? null : m.id)}>Registrar feita</button>
                      <button className="btn ghost op-mini" onClick={() => setAberto(aberto === m.id ? null : m.id)}>{aberto === m.id ? 'Fechar' : 'Histórico'}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {erro && <Notice tone="red">{erro}</Notice>}
          <p className="op-legenda">Gasto registrado nos últimos 12 meses: <b>{gasto12m.length ? money(gasto12m.reduce((s, r) => s + (r.custo ?? 0), 0)) : '—'}</b>{gasto12m.length ? ` (${gasto12m.length} serviço${gasto12m.length > 1 ? 's' : ''} com valor)` : ' (nenhum serviço com valor registrado)'}.</p>
          <Source>manutencoes e manutencoes_registros. Próxima = última feita + periodicidade. As periodicidades sugeridas são um ponto de partida: confira com a vigilância da sua cidade e com o fornecedor.</Source>
        </Card>
      )}
    </div>
  )
}

function FormFeita({ m, onFim }: { m: ItemManut; onFim: (ok: boolean) => void }) {
  const [f, setF] = useState({ data: today(), custo: '', fornecedor: m.fornecedor ?? '', observacao: '' })
  const [erro, setErro] = useState<string>()
  const gravar = async () => {
    const c = f.custo.trim()
    const custo = c ? Number(c.includes(',') ? c.replace(/\./g, '').replace(',', '.') : c) : null
    if (!f.data) return setErro('Informe a data.')
    if (f.data > today()) return setErro('A data não pode ser no futuro.')
    if (custo != null && !(custo >= 0)) return setErro('Valor inválido (ex.: 180,00).')
    try {
      await salvar('manutencoes_registros', { manutencao_id: m.id, data: f.data, custo, fornecedor: f.fornecedor.trim() || null, observacao: f.observacao.trim() || null })
      onFim(true)
    } catch (e) { setErro(erroTexto(e)) }
  }
  return (
    <div className="san-subform">
      <div className="op-form">
        <label className="field"><span>Feita em</span><input type="date" value={f.data} max={today()} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label className="field"><span>Valor pago (R$)</span><input inputMode="decimal" value={f.custo} onChange={(e) => setF({ ...f, custo: e.target.value })} placeholder="opcional" /></label>
        <label className="field"><span>Quem fez (empresa)</span><input value={f.fornecedor} maxLength={80} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></label>
        <label className="field op-largo"><span>Observação</span><input value={f.observacao} maxLength={200} onChange={(e) => setF({ ...f, observacao: e.target.value })} placeholder="ex.: nº do certificado, garantia" /></label>
      </div>
      <div className="op-botoes"><button className="btn" onClick={gravar}>Salvar</button><button className="btn ghost" onClick={() => onFim(false)}>Cancelar</button></div>
      {erro && <Notice tone="red">{erro}</Notice>}
    </div>
  )
}

function EditorManut({ itens, onMudou }: { itens: ItemManut[]; onMudou: () => void }) {
  const vazio = { id: undefined as string | undefined, nome: '', equipamento: '', periodicidade: '6', primeira: '', aviso: '15', fornecedor: '' }
  const [f, setF] = useState(vazio)
  const [erro, setErro] = useState<string>()
  const gravar = async () => {
    const per = f.periodicidade.trim() ? Math.round(Number(f.periodicidade)) : null
    const aviso = Math.round(Number(f.aviso || 15))
    if (!f.nome.trim()) return setErro('Dê um nome (ex.: Limpeza da coifa).')
    if (per != null && !(per >= 1 && per <= 60)) return setErro('Periodicidade entre 1 e 60 meses.')
    if (!(aviso >= 0 && aviso <= 180)) return setErro('Aviso entre 0 e 180 dias.')
    setErro(undefined)
    try {
      await salvar('manutencoes', { ...(f.id ? { id: f.id } : { ativo: true, observacao: null }), nome: f.nome.trim(), equipamento: f.equipamento.trim() || null, periodicidade_meses: per, primeira_data: f.primeira || null, aviso_dias: aviso, fornecedor: f.fornecedor.trim() || null })
      setF(vazio); onMudou()
    } catch (e) { setErro(erroTexto(e)) }
  }
  return (
    <div>
      <ul className="op-lista">
        {itens.map((m) => (
          <li key={m.id}>
            <span><b>{m.nome}</b><small className="op-sub">{m.periodicidade_meses ? `a cada ${m.periodicidade_meses} meses` : 'sem periodicidade'} · aviso {m.aviso_dias} dias antes</small></span>
            <span className="op-acoes">
              <button className="btn ghost op-mini" onClick={() => setF({ id: m.id, nome: m.nome, equipamento: m.equipamento ?? '', periodicidade: m.periodicidade_meses ? String(m.periodicidade_meses) : '', primeira: m.primeira_data ?? '', aviso: String(m.aviso_dias), fornecedor: m.fornecedor ?? '' })}>Editar</button>
              <button className="btn ghost op-mini" onClick={async () => { if (confirm('Tirar da lista? O histórico continua guardado.')) { try { await salvar('manutencoes', { id: m.id, ativo: false }); onMudou() } catch (e) { setErro(erroTexto(e)) } } }}>Remover</button>
            </span>
          </li>
        ))}
      </ul>
      <h3 className="op-h3">{f.id ? 'Editar manutenção' : 'Nova manutenção'}</h3>
      <div className="op-form">
        <label className="field"><span>O que é</span><input value={f.nome} maxLength={80} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="ex.: Limpeza da coifa" /></label>
        <label className="field"><span>Equipamento (opcional)</span><input value={f.equipamento} maxLength={60} onChange={(e) => setF({ ...f, equipamento: e.target.value })} /></label>
        <label className="field"><span>A cada quantos meses</span><input inputMode="numeric" value={f.periodicidade} onChange={(e) => setF({ ...f, periodicidade: e.target.value })} /></label>
        <label className="field"><span>Primeira data (se nunca foi feita)</span><input type="date" value={f.primeira} onChange={(e) => setF({ ...f, primeira: e.target.value })} /></label>
        <label className="field"><span>Avisar quantos dias antes</span><input inputMode="numeric" value={f.aviso} onChange={(e) => setF({ ...f, aviso: e.target.value })} /></label>
        <label className="field"><span>Empresa de costume (opcional)</span><input value={f.fornecedor} maxLength={80} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></label>
      </div>
      <div className="op-botoes">
        <button className="btn" onClick={gravar}>{f.id ? 'Salvar' : 'Adicionar'}</button>
        {f.id && <button className="btn ghost" onClick={() => setF(vazio)}>Cancelar</button>}
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
    </div>
  )
}
