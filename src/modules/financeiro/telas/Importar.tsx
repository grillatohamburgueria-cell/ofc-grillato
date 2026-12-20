import { useState, type ChangeEvent } from 'react'
import { Card, Empty, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { dateBR, money } from '../../../lib/format'
import { isDemo } from '../../../lib/demo'
import { supabase } from '../../../lib/supabase'
import { lerArquivo, numeroBR, type Leitura } from '../importarExtrato'

type Conta = { id: string; nome: string; pluggy_account_id: string | null; pessoal: boolean }
const NOVA = '__nova__'

export default function Importar() {
  const demo = isDemo()
  const contas = useAsync(async () => {
    if (demo) return [] as Conta[]
    const { data, error } = await supabase.from('contas_bancarias').select('id, nome, pluggy_account_id, pessoal').eq('ativo', true).order('nome')
    if (error) throw new Error(error.message)
    return (data ?? []) as Conta[]
  }, [demo])
  const manuais = (contas.data ?? []).filter((c) => !c.pluggy_account_id)

  const [contaId, setContaId] = useState<string>('')
  const [nomeNova, setNomeNova] = useState('iFood Pago')
  const [arquivo, setArquivo] = useState<string>()
  const [leitura, setLeitura] = useState<Leitura>()
  const [jaExistem, setJaExistem] = useState(0)
  const [saldo, setSaldo] = useState('')
  const [status, setStatus] = useState<{ tom: 'ok' | 'red' | 'info'; texto: string }>()
  const [ocupado, setOcupado] = useState(false)

  const escolhida = contaId || (manuais[0]?.id ?? NOVA)

  async function abrir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    setStatus(undefined)
    setLeitura(undefined)
    if (!f) return
    if (/\.pdf$/i.test(f.name)) {
      setStatus({ tom: 'red', texto: 'PDF ainda não é aceito. Se o app só exporta PDF, mande o arquivo para o Claude no chat que ele prepara a leitura desse formato.' })
      return
    }
    const texto = await f.text()
    const r = lerArquivo(f.name, texto)
    setArquivo(f.name)
    setLeitura(r)
    if (r.saldoFinal != null) setSaldo(String(r.saldoFinal).replace('.', ','))
    // Quantos já foram importados antes (para não duplicar).
    if (!demo && r.movimentos.length) {
      let existentes = 0
      const ids = r.movimentos.map((m) => m.idExterno)
      for (let i = 0; i < ids.length; i += 300) {
        const { count } = await supabase.from('extrato_bancario').select('id', { count: 'exact', head: true }).in('pluggy_tx_id', ids.slice(i, i + 300))
        existentes += count ?? 0
      }
      setJaExistem(existentes)
    }
  }

  async function importar() {
    if (!leitura?.movimentos.length) return
    if (demo) { setStatus({ tom: 'info', texto: 'No modo demonstração nada é gravado.' }); return }
    setOcupado(true)
    setStatus({ tom: 'info', texto: 'Importando…' })
    try {
      let id = escolhida
      if (id === NOVA) {
        const nome = nomeNova.trim() || 'Conta importada'
        const { data, error } = await supabase.from('contas_bancarias').insert({ nome, banco: nome, tipo: 'checking_account', saldo_inicial: 0, ativo: true }).select('id').single()
        if (error || !data) throw new Error(error?.message ?? 'Não consegui criar a conta.')
        id = data.id
        setContaId(id)
      }
      const linhas = leitura.movimentos.map((m) => ({
        pluggy_tx_id: m.idExterno,
        conta_bancaria_id: id,
        data: m.data,
        descricao: m.descricao,
        valor: m.valor,
        tipo: m.valor < 0 ? 'DEBIT' : 'CREDIT',
        status: 'POSTED',
        payload: { origem: 'arquivo', arquivo, formato: leitura.formato },
      }))
      let novas = 0
      for (let i = 0; i < linhas.length; i += 300) {
        const { data, error } = await supabase.from('extrato_bancario').upsert(linhas.slice(i, i + 300), { onConflict: 'pluggy_tx_id', ignoreDuplicates: true }).select('id')
        if (error) throw new Error(error.message)
        novas += data?.length ?? 0
      }
      const s = numeroBR(saldo)
      if (s != null) {
        await supabase.from('contas_bancarias').update({ saldo_atual: s, saldo_atualizado_em: new Date().toISOString() }).eq('id', id)
      }
      const { data: cls } = await supabase.rpc('fn_classificar_extrato')
      const c = (cls ?? {}) as Record<string, number>
      setStatus({
        tom: 'ok',
        texto: `${novas} movimentação(ões) nova(s) importada(s)${linhas.length - novas ? `, ${linhas.length - novas} já existia(m)` : ''}. ` +
          `Classificação automática: ${c.transferencias ?? 0} transferência(s) entre contas casadas, ${c.sugestoes ?? 0} sugestão(ões). ` +
          'Revise em Classificar extrato.',
      })
      contas.reload()
      setJaExistem(linhas.length)
    } catch (e) {
      setStatus({ tom: 'red', texto: `Não foi possível importar: ${(e as Error).message}` })
    } finally {
      setOcupado(false)
    }
  }

  const movs = leitura?.movimentos ?? []
  const entradas = movs.filter((m) => m.valor > 0).reduce((s, m) => s + m.valor, 0)
  const saidas = movs.filter((m) => m.valor < 0).reduce((s, m) => s - m.valor, 0)
  const periodo = movs.length ? `${dateBR(movs.map((m) => m.data).sort()[0])} a ${dateBR(movs.map((m) => m.data).sort().at(-1))}` : '—'

  return (
    <>
      <PageHead title="Importar extrato" sub="Para contas sem Open Finance, como o iFood Pago: baixe o extrato no app do banco e envie aqui. Pode enviar de novo sem medo, nada é duplicado." />
      {demo && <Notice tone="info">No modo demonstração você pode testar a leitura do arquivo, mas nada é gravado.</Notice>}
      <div style={{ display: 'grid', gap: 14, marginTop: demo ? 14 : 0 }}>
        <Card title="1. Conta">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
            <label className="field" style={{ minWidth: 240, flex: '1 1 240px' }}>
              Conta que recebe as movimentações
              <select id="conta" value={escolhida} onChange={(e) => setContaId(e.target.value)}>
                {manuais.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.pessoal ? ' (pessoal)' : ''}</option>)}
                <option value={NOVA}>+ Nova conta…</option>
              </select>
            </label>
            {escolhida === NOVA && (
              <label className="field" style={{ minWidth: 220, flex: '1 1 220px' }}>
                Nome da nova conta
                <input id="nome-conta" value={nomeNova} onChange={(e) => setNomeNova(e.target.value)} />
              </label>
            )}
          </div>
        </Card>

        <Card title="2. Arquivo do extrato" sub="Formatos aceitos: OFX (o melhor) ou CSV/planilha exportada em CSV.">
          <label className="btn ghost" style={{ cursor: 'pointer', width: 'fit-content' }}>
            Escolher arquivo
            <input type="file" accept=".ofx,.csv,.txt,text/csv,application/x-ofx" onChange={abrir} style={{ display: 'none' }} />
          </label>
          {arquivo && <div className="source">Arquivo: {arquivo} · formato {leitura?.formato}</div>}
          {leitura?.avisos.map((a) => <Notice key={a}>{a}</Notice>)}
        </Card>

        {leitura && (movs.length === 0 ? (
          <Empty>Nenhuma movimentação reconhecida neste arquivo. Mande o arquivo para o Claude no chat que ele ajusta a leitura.</Empty>
        ) : (
          <Card title="3. Conferir e importar">
            <div className="grid g4">
              <Stat label="Movimentações" value={String(movs.length)} hint={periodo} />
              <Stat label="Entradas" value={money(entradas)} tone="good" />
              <Stat label="Saídas" value={money(saidas)} tone="bad" />
              <Stat label="Já importadas antes" value={String(jaExistem)} hint="não serão duplicadas" />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', marginTop: 14 }}>
              <label className="field" style={{ width: 220 }}>
                Saldo de hoje na conta (R$)
                <input id="saldo-hoje" inputMode="decimal" placeholder="ex.: 1.250,00" value={saldo} onChange={(e) => setSaldo(e.target.value)} />
              </label>
              <button className="btn" onClick={importar} disabled={ocupado}>{ocupado ? 'Importando…' : `Importar ${movs.length} movimentações`}</button>
            </div>
            <div className="scroll" style={{ marginTop: 14, maxHeight: 360 }}>
              <table>
                <thead><tr><th>Data</th><th>Descrição</th><th className="r">Valor</th></tr></thead>
                <tbody>
                  {movs.slice(0, 200).map((m) => (
                    <tr key={m.idExterno}><td>{dateBR(m.data)}</td><td>{m.descricao}</td><td className={`r ${m.valor < 0 ? 'fin-neg' : 'fin-pos'}`}>{money(m.valor)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {movs.length > 200 && <div className="source">Mostrando 200 de {movs.length}. Todas serão importadas.</div>}
          </Card>
        ))}
        {status && <Notice tone={status.tom}>{status.texto}</Notice>}
      </div>
    </>
  )
}
