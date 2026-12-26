import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { dateBR, money, percent } from '../../../lib/format'
import { isDemo } from '../../../lib/demo'
import { sugerirPadrao } from '../regras'
import { agrupar, classificar, GRUPO, GRUPOS, GRUPOS_DESPESA_EMPRESA, lerExtrato, type Item, type Linha } from '../classificacao'

// Dados de exemplo (inventados) para o modo demonstração.
const DEMO: Linha[] = ([
  ['TRANSFERENCIA RECEBIDA|IFOOD AGENCIA DE RESTAURANTES', 1840, 'receita_vendas', 'auto'],
  ['PAGAMENTO PIX|FULANO MOTOBOY DA SILVA', -620, null, null],
  ['CARTAO DEBITO|ATACADO CENTRAL', -935.4, 'insumos', 'auto'],
  ['PAGAMENTO DE FATURA CARTAO CREDITO', -1200, 'divida', 'auto'],
  ['PAGAMENTO PIX|ZE DAS EMBALAGENS', -210, null, null],
  ['TARIFA PACOTE DE SERVICOS', -23.7, 'tarifa', 'usuario'],
] as [string, number, string | null, Linha['origem_classificacao']][]).map(([d, v, g, o], i) => ({
  id: `demo-${i}`, data: `2026-12-${String(10 + i).padStart(2, '0')}`, descricao: d, valor: v, grupo: g, origem_classificacao: o,
  confirmado: o === 'usuario', categoria_pluggy: null, conta: 'Banco principal', pessoal: false, par: false,
}))

type Filtro = 'pendentes' | 'sugeridos' | 'confirmados' | 'pessoal'

/** Nome legível da contraparte: trecho depois do último "|", sem números soltos. */
function nomeDe(it: Item): string {
  const e = it.exemplo || it.chave
  const parte = e.includes('|') ? e.slice(e.lastIndexOf('|') + 1) : e
  return parte.replace(/[0-9.\-/]{4,}/g, ' ').replace(/\s+/g, ' ').trim() || it.chave
}

export default function Classificar() {
  const demo = isDemo()
  const { data, error, loading, reload } = useAsync(() => (demo ? Promise.resolve(DEMO) : lerExtrato()), [demo])
  const [filtro, setFiltro] = useState<Filtro>('pendentes')
  const [lembrar, setLembrar] = useState(true)
  const [aberto, setAberto] = useState<string | null>(null)
  const [salvando, setSalvando] = useState<string | null>(null)
  const [erro, setErro] = useState<string>()

  const empresa = useMemo(() => (data ?? []).filter((l) => !l.pessoal), [data])
  const itens = useMemo(() => agrupar(empresa.filter((l) => l.grupo !== 'transferencia_interna' || l.origem_classificacao === 'usuario')), [empresa])
  // Conta pessoal: só as saídas que não são transferência para a empresa. O dono marca o que foi da Grillato.
  const itensPessoais = useMemo(() => agrupar((data ?? []).filter((l) => l.pessoal && !l.par && l.valor < 0)), [data])
  const bancadoSocio = (data ?? []).filter((l) => l.pessoal && l.grupo && GRUPOS_DESPESA_EMPRESA.includes(l.grupo)).reduce((s, l) => s - l.valor, 0)
  const aportes = (data ?? []).filter((l) => !l.pessoal && l.grupo === 'aporte_socio').reduce((s, l) => s + l.valor, 0)
  const linhas = empresa
  const valorTotal = linhas.filter((l) => l.grupo !== 'transferencia_interna').reduce((s, l) => s + Math.abs(l.valor), 0)
  const valorConfirmado = linhas.filter((l) => l.confirmado && l.grupo !== 'transferencia_interna').reduce((s, l) => s + Math.abs(l.valor), 0)
  const transferencias = linhas.filter((l) => l.grupo === 'transferencia_interna' && l.origem_classificacao === 'transferencia').length
  const progresso = valorTotal ? valorConfirmado / valorTotal : 0

  const visiveis = filtro === 'pessoal' ? itensPessoais : itens.filter((it) =>
    filtro === 'confirmados' ? it.status === 'confirmado' : filtro === 'sugeridos' ? it.status === 'sugerido' : it.status !== 'confirmado',
  )

  async function escolher(it: Item, grupo: string) {
    const k = `${it.sentido}|${it.chave}`
    if (demo) { setErro('No modo demonstração nada é salvo.'); return }
    setSalvando(k)
    setErro(undefined)
    try {
      await classificar(it, grupo, lembrar)
      setAberto(null)
      reload()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(null)
    }
  }

  return (
    <>
      <PageHead
        title="Classificar extrato"
        sub="Diga o que é cada movimentação do banco. Um toque classifica todas iguais e o sistema aprende para as próximas."
        actions={<Link className="btn ghost" to="/financeiro/regras">Regras automáticas (ver e editar)</Link>}
      />
      {demo && <Notice tone="info">Dados de exemplo. Com login, esta tela mostra o extrato real e salva cada escolha.</Notice>}
      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {erro && <Notice tone="red">Não foi possível salvar: {erro}</Notice>}
      {data && (
        linhas.length === 0 ? (
          <Empty>Nenhuma movimentação do banco ainda. Conecte um banco em Contas e saldos.</Empty>
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="grid g4">
              <Stat label="Dinheiro já classificado" value={percent(progresso)} tone={progresso >= 0.9 ? 'good' : 'hero'} hint={`${money(valorConfirmado)} de ${money(valorTotal)}`} />
              <Stat label="Para revisar" value={String(itens.filter((i) => i.status !== 'confirmado').length)} hint="grupos de movimentações" tone={itens.some((i) => i.status === 'sem_grupo') ? 'warn' : undefined} />
              <Stat label="Transferências entre contas" value={String(transferencias)} hint="achadas sozinhas e tiradas do cálculo" />
              <Stat label="Movimentações no extrato" value={String(linhas.length)} hint={`desde ${dateBR(linhas.at(-1)?.data)}`} />
            </div>

            <div className="cl-barra" aria-hidden="true"><span style={{ width: `${Math.round(progresso * 100)}%` }} /></div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="tabs" role="tablist" style={{ margin: 0 }}>
                {([['pendentes', 'Para revisar'], ['sugeridos', 'Só sugestões'], ['confirmados', 'Já classificados'], ['pessoal', 'Conta pessoal']] as [Filtro, string][]).map(([f, t]) => (
                  <button key={f} role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)}>{t}</button>
                ))}
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} style={{ width: 18, height: 18 }} />
                Lembrar para as próximas movimentações iguais
              </label>
            </div>

            {filtro === 'pessoal' && (
              <Notice tone="info">
                Conta pessoal: fica fora do saldo da Grillato. Marque aqui o que você pagou <b>para a empresa</b> com o seu dinheiro
                (fornecedor, boleto, motoboy…): entra no diagnóstico como despesa bancada pelo sócio.
                Até agora: {money(bancadoSocio)} em despesas da empresa pagas pela conta pessoal e {money(aportes)} transferidos da conta pessoal para a empresa.
              </Notice>
            )}
            {visiveis.length === 0 ? (
              <Empty>{filtro === 'confirmados' ? 'Nada confirmado ainda.' : 'Tudo classificado. O diagnóstico já está usando esses grupos.'}</Empty>
            ) : (
              <div className="cl-lista">
                {visiveis.map((it) => {
                  const k = `${it.sentido}|${it.chave}`
                  const sug = it.sugestao ? GRUPO[it.sugestao] : null
                  const pessoalAqui = filtro === 'pessoal'
                  const opcoes = pessoalAqui
                    ? GRUPOS.filter((g) => g.id === 'conta_pessoal' || GRUPOS_DESPESA_EMPRESA.includes(g.id))
                    : GRUPOS.filter((g) => (g.sentido === 'ambos' || g.sentido === it.sentido) && g.id !== 'conta_pessoal')
                  const abertoAqui = aberto === k || (!pessoalAqui && it.status === 'sem_grupo' && aberto === null && visiveis.indexOf(it) === 0)
                  return (
                    <Card key={k} className={`cl-item ${it.status}`}>
                      <div className="cl-topo">
                        <div style={{ minWidth: 0 }}>
                          <div className="cl-nome">{nomeDe(it)}</div>
                          <div className="cl-meta">
                            {it.linhas.length} movimentaç{it.linhas.length > 1 ? 'ões' : 'ão'} · última em {dateBR(it.ultima)}
                            {it.linhas[0]?.conta ? ` · ${it.linhas[0].conta}` : ''}
                          </div>
                          <div className="cl-exemplo" title={it.exemplo}>{it.exemplo}</div>
                        </div>
                        <div className={`cl-valor ${it.total < 0 ? 'neg' : 'pos'}`}>{money(it.total)}</div>
                      </div>
                      <div className="cl-acoes">
                        {pessoalAqui && sug && (
                          <Badge tone={sug.id === 'conta_pessoal' ? 'mute' : 'warn'}>{sug.id === 'conta_pessoal' ? 'Pessoal' : `Da Grillato: ${sug.nome}`}</Badge>
                        )}
                        {!pessoalAqui && sug && it.status !== 'confirmado' && (
                          <button className="btn" disabled={salvando === k} onClick={() => escolher(it, sug.id)}>
                            {salvando === k ? 'Salvando…' : `Confirmar: ${sug.nome}`}
                          </button>
                        )}
                        {!pessoalAqui && it.status === 'confirmado' && sug && <Badge tone={sug.tom}>{sug.nome}</Badge>}
                        <button className="btn ghost" onClick={() => setAberto(abertoAqui ? '' : k)} disabled={salvando === k}>
                          {pessoalAqui ? 'Foi da Grillato?' : it.status === 'sem_grupo' ? 'Escolher grupo' : 'Trocar'}
                        </button>
                        {!pessoalAqui && it.status !== 'confirmado' && (
                          <Link className="btn ghost" to={`/financeiro/regras?padrao=${encodeURIComponent(sugerirPadrao(it.exemplo))}&sentido=${it.sentido}`}>
                            Criar regra a partir desta linha
                          </Link>
                        )}
                      </div>
                      {abertoAqui && (
                        <div className="cl-grupos">
                          {opcoes.map((g) => (
                            <button key={g.id} className={`cl-chip ${it.sugestao === g.id ? 'sug' : ''}`} disabled={salvando === k} onClick={() => escolher(it, g.id)} title={g.dica}>
                              <strong>{g.nome}</strong>
                              <span>{g.dica}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </Card>
                  )
                })}
              </div>
            )}
            <div className="source">Fonte: extrato_bancario (Open Finance), regras_extrato. As transferências entre contas da Grillato ficam fora dos cálculos.</div>
          </div>
        )
      )}
      <style>{`
.cl-barra { height: 10px; border-radius: 99px; background: var(--panel-2); overflow: hidden; box-shadow: inset 0 1px 2px rgba(0,0,0,.08); }
.cl-barra span { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #3ccf7f, #0f7b3c); transition: width .6s var(--ease, ease); }
.cl-lista { display: grid; gap: 10px; }
.cl-item { padding: 14px 16px; }
.cl-item.sem_grupo { box-shadow: var(--shadow), inset 3px 0 0 var(--warn); }
.cl-item.sugerido { box-shadow: var(--shadow), inset 3px 0 0 var(--blue); }
.cl-item.confirmado { box-shadow: var(--shadow), inset 3px 0 0 var(--ok); }
.cl-topo { display: flex; justify-content: space-between; gap: 12px; align-items: start; }
.cl-nome { font-family: var(--font-head); font-weight: 700; font-size: 16px; overflow-wrap: anywhere; }
.cl-meta { font-size: 13px; color: var(--mute); margin-top: 2px; }
.cl-exemplo { font-size: 12px; color: var(--mute); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 60ch; }
.cl-valor { font-family: var(--font-head); font-weight: 700; font-size: 18px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.cl-valor.neg { color: var(--red); } .cl-valor.pos { color: var(--ok); }
.cl-acoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
.cl-grupos { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: 8px; margin-top: 12px; }
.cl-chip { text-align: left; display: grid; gap: 2px; padding: 10px 12px; min-height: 44px; border-radius: var(--radius-sm, 10px); border: 1px solid var(--line); background: var(--panel); cursor: pointer; transition: transform .15s, box-shadow .15s, border-color .15s; }
.cl-chip:hover:not(:disabled) { transform: translateY(-1px); border-color: rgba(232,37,26,.45); box-shadow: 0 8px 18px -10px rgba(0,0,0,.35); }
.cl-chip.sug { border-color: var(--blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 18%, transparent); }
.cl-chip strong { font-size: 14px; } .cl-chip span { font-size: 12px; color: var(--mute); }
      `}</style>
    </>
  )
}
