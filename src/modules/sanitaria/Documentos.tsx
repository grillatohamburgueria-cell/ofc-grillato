import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { dateBR, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { listar, salvar, type Documento } from './api'
import { BadgeAlerta, erroTexto, OrigemAviso } from './comum'
import { alertaPrazo, NOME_DOC, PESO_ALERTA, type TipoDocumento } from './regras'

export const carregarDocumentos = () => listar('documentos_validade', [{ col: 'ativo', op: 'eq', v: true }], 'validade')

export function situacaoDocumentos(docs: Documento[], hoje: string) {
  return docs.map((d) => ({ d, ...alertaPrazo(d.validade, hoje, d.aviso_dias) }))
    .sort((a, b) => PESO_ALERTA[a.alerta] - PESO_ALERTA[b.alerta] || (a.d.validade ?? '9').localeCompare(b.d.validade ?? '9'))
}
export const tituloDoc = (d: Documento) => `${d.tipo === 'outro' ? d.nome : NOME_DOC[d.tipo]}${d.pessoa ? ` — ${d.pessoa}` : ''}`

const AVISO_PADRAO: Record<TipoDocumento, number> = { alvara: 60, licenca_sanitaria: 60, dedetizacao: 15, aso: 30, caixa_dagua: 15, outro: 30 }

export default function Documentos() {
  const st = useAsync(carregarDocumentos, [])
  const vazio = { id: undefined as string | undefined, tipo: 'licenca_sanitaria' as TipoDocumento, nome: '', pessoa: '', numero: '', emissao: '', validade: '', aviso: '60', observacao: '' }
  const [f, setF] = useState(vazio)
  const [form, setForm] = useState(false)
  const [erro, setErro] = useState<string>()
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const hoje = today()
  const linhas = situacaoDocumentos(st.data.itens, hoje)

  const gravar = async () => {
    const aviso = Math.round(Number(f.aviso || 30))
    if (f.tipo === 'outro' && !f.nome.trim()) return setErro('Diga qual é o documento.')
    if (f.tipo === 'aso' && !f.pessoa.trim()) return setErro('Diga de quem é o ASO.')
    if (!f.validade) return setErro('Informe a data de validade (se não vence, escreva isso na observação e use uma data de revisão).')
    if (f.emissao && f.emissao > f.validade) return setErro('A emissão não pode ser depois da validade.')
    if (!(aviso >= 0 && aviso <= 365)) return setErro('Aviso entre 0 e 365 dias.')
    setErro(undefined)
    try {
      await salvar('documentos_validade', { ...(f.id ? { id: f.id } : { ativo: true }), tipo: f.tipo, nome: (f.tipo === 'outro' ? f.nome : NOME_DOC[f.tipo]).trim(), pessoa: f.pessoa.trim() || null, numero: f.numero.trim() || null, emissao: f.emissao || null, validade: f.validade, aviso_dias: aviso, observacao: f.observacao.trim() || null })
      setF(vazio); setForm(false); st.reload()
    } catch (e) { setErro(erroTexto(e)) }
  }
  const editar = (d: Documento) => { setF({ id: d.id, tipo: d.tipo, nome: d.nome, pessoa: d.pessoa ?? '', numero: d.numero ?? '', emissao: d.emissao ?? '', validade: d.validade ?? '', aviso: String(d.aviso_dias), observacao: d.observacao ?? '' }); setForm(true) }

  return (
    <div className="op san">
      <PageHead title="Documentos e validades" sub="Alvará, licença sanitária, certificado de dedetização, ASO dos manipuladores… O sistema avisa antes de vencer." actions={!st.data.bloqueado && <button className="btn" onClick={() => { setF(vazio); setForm(!form) }}>{form ? 'Fechar' : 'Novo documento'}</button>} />
      <OrigemAviso origem={st.data.origem} bloqueado={st.data.bloqueado} o_que="Os documentos" />
      {form && (
        <Card title={f.id ? 'Editar documento' : 'Novo documento'}>
          <div className="op-form">
            <label className="field"><span>Tipo</span>
              <select value={f.tipo} onChange={(e) => { const tipo = e.target.value as TipoDocumento; setF({ ...f, tipo, aviso: String(AVISO_PADRAO[tipo]) }) }}>
                {Object.entries(NOME_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {f.tipo === 'outro' && <label className="field"><span>Qual documento</span><input value={f.nome} maxLength={80} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>}
            {(f.tipo === 'aso' || f.tipo === 'outro') && <label className="field"><span>{f.tipo === 'aso' ? 'Funcionário' : 'De quem (opcional)'}</span><input value={f.pessoa} maxLength={60} onChange={(e) => setF({ ...f, pessoa: e.target.value })} /></label>}
            <label className="field"><span>Número (opcional)</span><input value={f.numero} maxLength={60} onChange={(e) => setF({ ...f, numero: e.target.value })} /></label>
            <label className="field"><span>Emitido em</span><input type="date" value={f.emissao} onChange={(e) => setF({ ...f, emissao: e.target.value })} /></label>
            <label className="field"><span>Vale até</span><input type="date" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} /></label>
            <label className="field"><span>Avisar quantos dias antes</span><input inputMode="numeric" value={f.aviso} onChange={(e) => setF({ ...f, aviso: e.target.value })} /></label>
            <label className="field op-largo"><span>Observação</span><input value={f.observacao} maxLength={200} onChange={(e) => setF({ ...f, observacao: e.target.value })} placeholder="ex.: onde está a via original, quem renova" /></label>
          </div>
          <div className="op-botoes"><button className="btn" onClick={gravar}>Salvar</button></div>
          {erro && <Notice tone="red">{erro}</Notice>}
          <p className="op-legenda">Não anexe nem digite dados de saúde: para o ASO basta o nome e a validade.</p>
        </Card>
      )}
      {!st.data.bloqueado && (
        <Card>
          {!linhas.length ? <Empty>Nenhum documento cadastrado. Toque em “Novo documento”.</Empty> : (
            <ul className="san-tarefas">
              {linhas.map(({ d, alerta, dias }) => (
                <li key={d.id} className={alerta}>
                  <div>
                    <b>{tituloDoc(d)}</b>
                    <small className="op-sub">{d.numero ? `nº ${d.numero} · ` : ''}{d.emissao ? `emitido em ${dateBR(d.emissao)} · ` : ''}vale até {dateBR(d.validade)}{d.observacao ? ` · ${d.observacao}` : ''}</small>
                  </div>
                  <div className="san-tarefa-acoes">
                    <BadgeAlerta a={alerta} dias={dias} />
                    <button className="btn ghost op-mini" onClick={() => editar(d)}>Editar / renovar</button>
                    <button className="btn ghost op-mini" onClick={async () => { if (confirm('Tirar este documento da lista?')) { try { await salvar('documentos_validade', { id: d.id, ativo: false }); st.reload() } catch (e) { setErro(erroTexto(e)) } } }}>Remover</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {erro && !form && <Notice tone="red">{erro}</Notice>}
          <Source>documentos_validade. Ao renovar, edite a data de validade.</Source>
        </Card>
      )}
    </div>
  )
}
