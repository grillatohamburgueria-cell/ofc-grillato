import { useMemo, useState } from 'react'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../../lib/format'
import { lancamentos } from '../api'
import { AvisoDemo, Lacunas, ORIGEM_LABEL, Rodape } from '../partes'

const SEM = '__sem__'

export default function Lancamentos() {
  const hoje = today()
  const [inicio, setInicio] = useState(addDays(hoje, -30))
  const [fim, setFim] = useState(hoje)
  const [categoria, setCategoria] = useState('')
  const [tipo, setTipo] = useState<'' | 'entrada' | 'saida'>('')
  const { data, error, loading } = useAsync(() => lancamentos({ inicio, fim }), [inicio, fim])

  const itens = useMemo(() => (data?.itens ?? []).filter((m) =>
    (!categoria || (categoria === SEM ? m.categoria == null : m.categoria === categoria)) &&
    (!tipo || (tipo === 'entrada' ? m.valor > 0 : m.valor < 0))), [data, categoria, tipo])

  const ent = itens.filter((m) => m.valor > 0 && m.grupo !== 'transferencia').reduce((s, m) => s + m.valor, 0)
  const sai = itens.filter((m) => m.valor < 0 && m.grupo !== 'transferencia').reduce((s, m) => s - m.valor, 0)
  const retiradas = itens.filter((m) => m.grupo === 'retirada')
  const transf = itens.filter((m) => m.grupo === 'transferencia')
  const semCat = itens.filter((m) => m.valor < 0 && m.categoria == null)
  const dups = data ? itens.filter((m) => data.duplicados[m.id]) : []

  const preset = (d: number) => { setInicio(addDays(hoje, -d)); setFim(hoje) }

  return (
    <>
      <PageHead title="Lançamentos" sub="Entradas e saídas de dinheiro, juntando todas as fontes do banco sem contar duas vezes." />
      <AvisoDemo />
      <div className="fin-filtros" style={{ marginTop: 14 }}>
        <label className="field">De<input type="date" value={inicio} max={fim} onChange={(e) => e.target.value && setInicio(e.target.value)} /></label>
        <label className="field">Até<input type="date" value={fim} min={inicio} onChange={(e) => e.target.value && setFim(e.target.value)} /></label>
        <label className="field">Categoria
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas</option>
            <option value={SEM}>Sem categoria</option>
            {data?.categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option value="">Todos</option>
            <option value="entrada">Só entradas</option>
            <option value="saida">Só saídas</option>
          </select>
        </label>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn ghost" onClick={() => preset(7)}>7 dias</button>
          <button className="btn ghost" onClick={() => preset(30)}>30 dias</button>
          <button className="btn ghost" onClick={() => preset(90)}>90 dias</button>
        </div>
      </div>

      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && !loading && (
        <div className="fin-stack">
          <div className="grid g4">
            <Stat label="Entradas" value={itens.length ? money(ent) : '—'} tone="good" hint="sem transferências" />
            <Stat label="Saídas" value={itens.length ? money(sai) : '—'} hint="sem transferências" />
            <Stat label="Resultado de caixa" value={itens.length ? money(ent - sai) : '—'} tone={itens.length && ent - sai < 0 ? 'bad' : undefined} hint="entradas − saídas" />
            <Stat label="Retiradas do dono" value={itens.length ? money(-retiradas.reduce((s, m) => s + m.valor, 0)) : '—'} hint={`${retiradas.length} retirada(s)`} tone={retiradas.length ? 'warn' : undefined} />
          </div>

          {(dups.length > 0 || semCat.length > 0 || transf.length > 0) && (
            <div className="fin-stack">
              {dups.length > 0 && <Notice tone="red"><strong>{dups.length} lançamento(s) parecem pagamento duplicado</strong>: mesmo valor e descrição parecida em até 3 dias. Confira no extrato (linhas em vermelho).</Notice>}
              {semCat.length > 0 && <Notice><strong>{semCat.length} despesa(s) sem categoria</strong>, somando {money(-semCat.reduce((s, m) => s + m.valor, 0))}. Sem categoria não dá para saber para onde o dinheiro foi.</Notice>}
              {transf.length > 0 && <Notice tone="info"><strong>{transf.length} transferência(s) entre contas.</strong> Não são gasto nem receita e ficam fora dos totais.</Notice>}
            </div>
          )}

          <Card title={`Movimentos (${itens.length})`} sub={`${dateBR(inicio)} a ${dateBR(fim)}`}>
            {itens.length ? (
              <div className="scroll">
                <table className="fin-wide fin-resp">
                  <thead>
                    <tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Conta</th><th>Forma</th><th>Documento</th><th>Origem</th><th>Responsável</th><th className="r">Valor</th></tr>
                  </thead>
                  <tbody>
                    {itens.map((m) => {
                      const dup = data.duplicados[m.id]
                      return (
                        <tr key={m.id} className={dup ? 'fin-dup' : ''}>
                          <td className="num nw" data-l="Data">{dateBR(m.data)}</td>
                          <td className="main">
                            {m.descricao ?? '—'}
                            <span className="fin-flags">
                              {dup && <Badge tone="red">possível duplicado</Badge>}
                              {m.grupo === 'retirada' && <Badge tone="warn">retirada</Badge>}
                              {m.grupo === 'transferencia' && <Badge tone="blue">transferência</Badge>}
                              {m.valor < 0 && m.categoria == null && <Badge tone="warn">sem categoria</Badge>}
                            </span>
                          </td>
                          <td data-l="Categoria">{m.categoria ?? '—'}</td>
                          <td className="nw" data-l="Conta">{m.conta ?? '—'}</td>
                          <td className="nw fin-opt" data-l="Forma">{m.formaPagamento ?? '—'}</td>
                          <td className="fin-opt" data-l="Documento">{m.documento ?? '—'}</td>
                          <td className="fin-sub nw fin-opt" data-l="Origem">{ORIGEM_LABEL[m.origem] ?? m.origem}</td>
                          <td className="nw fin-opt" data-l="Responsável">{m.responsavel ?? '—'}</td>
                          <td className={`r ${m.valor < 0 ? 'fin-neg' : 'fin-pos'}`}>{money(m.valor)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>
                Nenhum movimento no período{categoria || tipo ? ' com esses filtros' : ''}.
                {!categoria && !tipo && <><br />Lance as entradas e saídas (ou importe o extrato do banco) para elas aparecerem aqui.</>}
              </Empty>
            )}
          </Card>

          <Lacunas itens={data.lacunas} />
          <Rodape fontes={data.fontes}>"—" quer dizer que o dado não foi registrado.</Rodape>
        </div>
      )}
    </>
  )
}
