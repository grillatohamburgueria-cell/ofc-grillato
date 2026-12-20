import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Card, Empty, Notice, PageHead } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { dateBR, money, today } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import * as api from './api'
import { acharLinhaNoTexto, formatarLinha, lerBoleto, SEGMENTOS, somenteDigitos, type BoletoLido } from './boleto'
import { FORMAS, type Conta } from './regras'
import { acharFornecedor, montarContas, RASCUNHO_VAZIO, type Rascunho } from './rascunho'

type Jeito = 'linha' | 'arquivo' | 'rapido'

export default function NovoBoleto() {
  const demo = isDemo()
  const hoje = today()
  const nav = useNavigate()
  const { data } = useAsync(api.carregarFornecedores, [])
  const fornecedores = useMemo(() => data ?? [], [data])

  const [jeito, setJeito] = useState<Jeito>('linha')
  const [r, setR] = useState<Rascunho>(RASCUNHO_VAZIO)
  const [lido, setLido] = useState<BoletoLido | null>(null)
  const [duplicada, setDuplicada] = useState<Conta | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erroSalvar, setErroSalvar] = useState<string>()
  const [tentouSalvar, setTentouSalvar] = useState(false)
  const set = (p: Partial<Rascunho>) => setR((x) => ({ ...x, ...p }))

  /** Preenche o rascunho com o que foi lido do boleto (sem apagar o que o usuário já digitou). */
  function aplicarLeitura(b: BoletoLido, origem: Rascunho['origem'], extra?: { valor?: number | null; vencimento?: string | null; beneficiario?: string | null }) {
    setLido(b)
    const valor = b.valor ?? extra?.valor ?? null
    const venc = b.vencimento ?? extra?.vencimento ?? null
    setR((x) => ({
      ...x, linha: b.linha, origem, parcelas: '1',
      valorTxt: valor != null ? String(valor).replace('.', ',') : x.valorTxt,
      vencimento: venc ?? x.vencimento,
      fornecedorTexto: x.fornecedorTexto || extra?.beneficiario || '',
      descricao: x.descricao || (b.tipo === 'convenio' && b.segmento ? SEGMENTOS[b.segmento] ?? '' : ''),
    }))
  }
  function limparLeitura() {
    setLido(null)
    setDuplicada(null)
    setR((x) => ({ ...x, linha: null, origem: 'manual' }))
  }

  // Avisa se o boleto já está cadastrado.
  useEffect(() => {
    let vivo = true
    setDuplicada(null)
    if (r.linha) api.buscarPorLinha(r.linha).then((c) => vivo && setDuplicada(c)).catch(() => {})
    return () => { vivo = false }
  }, [r.linha])

  const montado = useMemo(() => montarContas(r, fornecedores), [r, fornecedores])
  const forn = acharFornecedor(fornecedores, r.fornecedorTexto)

  async function salvar() {
    setTentouSalvar(true)
    if (!montado.ok || duplicada) return
    setSalvando(true)
    setErroSalvar(undefined)
    try {
      if (r.linha && (await api.buscarPorLinha(r.linha))) throw new Error('Esse boleto já está cadastrado.')
      await api.salvarNovas(montado.contas)
      nav('/financeiro/boletos')
    } catch (e) {
      setErroSalvar((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="ct">
      <PageHead
        title="Novo boleto"
        sub="Cole a linha digitável, envie a foto ou o PDF, ou cadastre à mão. Confira os dados antes de salvar."
        actions={<Link className="btn ghost" to="/financeiro/boletos">← Voltar para boletos</Link>}
      />
      {demo && <Notice tone="info">Modo demonstração: dá para testar tudo, mas nada é gravado no banco.</Notice>}

      <div className="tabs ct-tabs" role="tablist">
        {([['linha', 'Linha digitável'], ['arquivo', 'Foto ou PDF'], ['rapido', 'Cadastro rápido']] as [Jeito, string][]).map(([j, t]) => (
          <button key={j} role="tab" aria-selected={jeito === j} onClick={() => setJeito(j)}>{t}</button>
        ))}
      </div>

      <div className="ct-novo">
        <div className="ct-col">
          {jeito === 'linha' && <PorLinha hoje={hoje} onLido={(b) => aplicarLeitura(b, 'linha_digitavel')} onLimpar={limparLeitura} />}
          {jeito === 'arquivo' && (
            <PorArquivo hoje={hoje} fornecedores={fornecedores} onColar={() => setJeito('linha')}
              onLido={(b, origem, extra) => aplicarLeitura(b, origem, extra)}
              onSemLinha={(origem, extra) => {
                setLido(null)
                setR((x) => ({
                  ...x, origem, linha: null,
                  valorTxt: extra.valor != null ? String(extra.valor).replace('.', ',') : x.valorTxt,
                  vencimento: extra.vencimento ?? x.vencimento,
                  fornecedorTexto: x.fornecedorTexto || extra.beneficiario || '',
                }))
              }}
            />
          )}

          <Card title={jeito === 'rapido' ? 'Dados da conta' : 'Conferir os dados'} sub={jeito === 'rapido' ? 'Para contas sem boleto em mãos: Pix, débito automático, cartão, carnê.' : 'Preenchido com o que foi lido. Complete o que faltar.'}>
            <div className="ct-campos">
              <label className="field ct-largo">Fornecedor
                <input list="ct-fornecedores" value={r.fornecedorTexto} onChange={(e) => set({ fornecedorTexto: e.target.value })} placeholder="Busque ou digite o nome" autoComplete="off" />
                <datalist id="ct-fornecedores">{fornecedores.map((f) => <option key={f.id} value={f.nome} />)}</datalist>
                <span className="ct-ajuda">{r.fornecedorTexto.trim() ? (forn ? <Badge tone="ok">Fornecedor cadastrado</Badge> : 'Não cadastrado: o nome vai junto na descrição.') : ' '}</span>
              </label>
              <label className="field ct-largo">Descrição<input value={r.descricao} onChange={(e) => set({ descricao: e.target.value })} placeholder="Ex.: carne da semana, conta de luz" /></label>
              <label className="field">Valor (R$){r.linha && lido?.valor != null ? ' — lido do boleto' : ''}
                <input inputMode="decimal" value={r.valorTxt} onChange={(e) => set({ valorTxt: e.target.value })} placeholder="0,00" />
              </label>
              <label className="field">Vencimento{r.linha && lido?.vencimento ? ' — lido do boleto' : ''}
                <input type="date" value={r.vencimento} onChange={(e) => set({ vencimento: e.target.value })} />
              </label>
              <label className="field">Forma de pagamento
                <select value={r.forma} onChange={(e) => set({ forma: e.target.value })}>{FORMAS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
              {!r.linha && (
                <label className="field">Parcelas (uma conta por mês)
                  <input type="number" min={1} max={60} value={r.parcelas} onChange={(e) => set({ parcelas: e.target.value })} />
                </label>
              )}
            </div>
            {r.linha && (
              <div className="ct-linha"><code>{formatarLinha(r.linha)}</code><button className="btn ghost ct-mini" onClick={limparLeitura}>Tirar linha</button></div>
            )}
          </Card>
        </div>

        <Card title="Pré-visualização" sub="O que vai entrar em contas a pagar" className="ct-previa">
          {duplicada && (
            <Notice tone="red">
              Esse boleto já está cadastrado: <b>{duplicada.descricao}</b>, {money(duplicada.valor)}, vence {dateBR(duplicada.data_vencimento)} ({duplicada.status}).
              {' '}<Link to="/financeiro/boletos">Ver na lista</Link>
            </Notice>
          )}
          {montado.ok ? (
            <>
              <ul className="ct-prev-lista">
                {montado.contas.map((c, i) => (
                  <li key={i}>
                    <div><b>{c.descricao}</b><span>{c.forma_pagamento === 'cartao_credito' ? 'Cartão de crédito' : c.forma_pagamento} · vence {dateBR(c.data_vencimento)}{c.data_vencimento < hoje ? ' (já vencida)' : ''}</span></div>
                    <span className="num">{money(c.valor)}</span>
                  </li>
                ))}
              </ul>
              {montado.contas.length > 1 && <p className="ct-total">{montado.contas.length} parcelas · total {money(montado.contas.reduce((s, c) => s + c.valor, 0))}</p>}
            </>
          ) : (
            <>
              <Empty>Preencha os dados para ver a conta aqui.</Empty>
              {tentouSalvar && <Notice tone="red"><ul className="ct-prob">{montado.problemas.map((p) => <li key={p}>{p}</li>)}</ul></Notice>}
            </>
          )}
          {erroSalvar && <Notice tone="red">Não foi possível salvar: {erroSalvar}</Notice>}
          <button className="btn ct-salvar" onClick={salvar} disabled={salvando || !!duplicada}>
            {salvando ? 'Salvando…' : montado.ok && montado.contas.length > 1 ? `Salvar ${montado.contas.length} contas` : 'Salvar conta'}
          </button>
        </Card>
      </div>
    </div>
  )
}

function ResumoLido({ b }: { b: BoletoLido }) {
  return (
    <Notice tone="ok">
      <b>{b.tipo === 'bancario' ? `Boleto bancário · banco ${b.banco}` : `Conta de consumo / tributo${b.segmento && SEGMENTOS[b.segmento] ? ` · ${SEGMENTOS[b.segmento]}` : ''}`}</b>
      <div>Valor: <b>{money(b.valor)}</b> · Vencimento: <b>{dateBR(b.vencimento)}</b></div>
      {b.avisos.map((a) => <div key={a} className="ct-aviso">{a}</div>)}
    </Notice>
  )
}

function PorLinha({ hoje, onLido, onLimpar }: { hoje: string; onLido: (b: BoletoLido) => void; onLimpar: () => void }) {
  const [txt, setTxt] = useState('')
  const [tocado, setTocado] = useState(false)
  const digitos = somenteDigitos(txt)
  const res = useMemo(() => (digitos ? lerBoleto(txt, hoje) : null), [txt, digitos, hoje])
  const ultima = useRef<string | null>(null)
  useEffect(() => {
    const linha = res?.ok ? res.boleto.linha : null
    if (linha === ultima.current) return
    ultima.current = linha
    if (res?.ok) onLido(res.boleto)
    else onLimpar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res])
  const mostrarErro = res && !res.ok && (tocado || digitos.length >= 47)
  return (
    <Card title="Linha digitável ou código de barras" sub="Copie do aplicativo do banco ou do e-mail e cole aqui. Pode ter pontos e espaços.">
      <label className="field">Linha digitável
        <textarea rows={2} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => setTocado(true)} inputMode="numeric"
          placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000" className="ct-mono" />
        <span className="ct-ajuda">{digitos.length ? `${digitos.length} dígitos (boleto: 47 · conta de consumo: 48)` : 'Boleto bancário tem 47 dígitos; conta de luz, água ou tributo tem 48 e começa com 8.'}</span>
      </label>
      {res?.ok && <ResumoLido b={res.boleto} />}
      {mostrarErro && !res.ok && <Notice tone="red">{res.erro}</Notice>}
    </Card>
  )
}

type Extra = { valor?: number | null; vencimento?: string | null; beneficiario?: string | null }

function PorArquivo({ hoje, fornecedores, onLido, onSemLinha, onColar }: {
  hoje: string; fornecedores: api.Fornecedor[]
  onLido: (b: BoletoLido, origem: Rascunho['origem'], extra?: Extra) => void
  onSemLinha: (origem: Rascunho['origem'], extra: Extra) => void
  onColar: () => void
}) {
  const [estado, setEstado] = useState<'parado' | 'lendo' | 'ok' | 'sem_linha' | 'indisponivel' | 'erro'>('parado')
  const [msg, setMsg] = useState('')
  const [lido, setLido] = useState<BoletoLido | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [ia, setIa] = useState<api.LidoPelaIA | null>(null)

  async function lerIA(f: File, origem: Rascunho['origem']) {
    const { arquivoParaBase64 } = await import('./pdf')
    const { base64, mime } = await arquivoParaBase64(f)
    const r = await api.lerComIA(base64, mime)
    setIa(r)
    const forn = acharFornecedor(fornecedores, r.beneficiario ?? '', r.cnpj_beneficiario)
    const extra: Extra = { valor: r.valor, vencimento: r.vencimento, beneficiario: forn?.nome ?? r.beneficiario }
    const b = r.linha_digitavel ? lerBoleto(r.linha_digitavel, hoje) : null
    if (b?.ok) {
      setLido(b.boleto)
      onLido(b.boleto, origem, extra)
      setEstado('ok')
    } else {
      onSemLinha(origem, extra)
      setEstado('sem_linha')
      setMsg(r.linha_digitavel
        ? `A linha lida na imagem não passou na conferência (${b && !b.ok ? b.erro : 'formato inválido'}). Os outros dados foram preenchidos: confira com o boleto.`
        : 'Não deu para ler a linha digitável na imagem. Os outros dados foram preenchidos: confira com o boleto.')
    }
  }

  async function escolher(f: File | undefined) {
    if (!f) return
    setArquivo(f)
    setLido(null)
    setIa(null)
    setEstado('lendo')
    setMsg('')
    const ehPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    try {
      if (ehPdf) {
        const { textoDoPdf } = await import('./pdf')
        const texto = await textoDoPdf(f)
        const b = acharLinhaNoTexto(texto, hoje)
        if (b) {
          setLido(b)
          onLido(b, 'boleto_pdf')
          setEstado('ok')
        } else {
          setEstado('sem_linha')
          setMsg(texto.trim().length < 20
            ? 'Este PDF parece ser uma imagem escaneada (não tem texto). Tente a leitura por inteligência artificial ou cole a linha digitável.'
            : 'Não achei uma linha digitável válida no PDF. Tente a leitura por inteligência artificial ou cole a linha digitável.')
        }
      } else {
        await lerIA(f, 'boleto_foto')
      }
    } catch (e) {
      if (e instanceof api.FuncaoIndisponivel) { setEstado('indisponivel'); setMsg(e.message) }
      else { setEstado('erro'); setMsg((e as Error).message) }
    }
  }

  async function tentarIA() {
    if (!arquivo) return
    setEstado('lendo')
    try { await lerIA(arquivo, 'boleto_pdf') } catch (e) {
      if (e instanceof api.FuncaoIndisponivel) { setEstado('indisponivel'); setMsg(e.message) }
      else { setEstado('erro'); setMsg((e as Error).message) }
    }
  }

  return (
    <Card title="Foto ou PDF do boleto" sub="PDF: a linha é lida aqui mesmo, no seu aparelho. Foto: é lida por inteligência artificial no servidor.">
      <label className="ct-arquivo">
        <input type="file" accept="image/*,application/pdf,.pdf" onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = '' }} />
        <span className="btn">Tirar foto ou escolher arquivo</span>
        <span className="ct-ajuda">{arquivo ? arquivo.name : 'JPG, PNG ou PDF'}</span>
      </label>
      {estado === 'lendo' && <Notice tone="info">Lendo o boleto…</Notice>}
      {estado === 'ok' && lido && <ResumoLido b={lido} />}
      {estado === 'ok' && ia?.beneficiario && <p className="ct-ajuda">Beneficiário lido: {ia.beneficiario}{ia.cnpj_beneficiario ? ` (${ia.cnpj_beneficiario})` : ''}</p>}
      {estado === 'sem_linha' && (
        <Notice>
          {msg}
          <div className="ct-acoes">
            {arquivo && /pdf/i.test(arquivo.type || arquivo.name) && !ia && <button className="btn ghost ct-mini" onClick={tentarIA}>Ler com inteligência artificial</button>}
            <button className="btn ghost ct-mini" onClick={onColar}>Colar a linha digitável</button>
          </div>
        </Notice>
      )}
      {estado === 'indisponivel' && (
        <Notice tone="info">
          {msg} Enquanto isso, abra o boleto no aplicativo do banco, copie a linha digitável e cole aqui — é o jeito mais seguro.
          <div className="ct-acoes"><button className="btn ct-mini" onClick={onColar}>Colar a linha digitável</button></div>
        </Notice>
      )}
      {estado === 'erro' && (
        <Notice tone="red">
          Não foi possível ler: {msg}
          <div className="ct-acoes"><button className="btn ghost ct-mini" onClick={onColar}>Colar a linha digitável</button></div>
        </Notice>
      )}
    </Card>
  )
}
