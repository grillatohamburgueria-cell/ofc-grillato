// Formulário "Editar insumo" / "Novo insumo" (só gestor). Ao trocar o fator ou a unidade de compra
// com estoque diferente de zero, pergunta o que fazer com o saldo (que fica em unidade de compra).
import { useEffect, useRef, useState } from 'react'
import { Card, ErrorBox, Loading, Notice } from '../../ui/components'
import { money } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { carregarCadastro, salvarInsumo, validarCadastro, type CadastroInsumo, type DadosCadastro } from './api'
import { converterSaldo, formatarQtd, lerNumero, mudaSignificadoDoSaldo, precoCompra, saldoEmUso, textoConversao, UNIDADES_COMPRA, UNIDADES_USO, type DecisaoSaldo } from './conversao'

type Props = {
  insumoId: string | null
  /** Para avisar nome repetido. */
  insumos: { id: string; nome: string }[]
  /** Nome já preenchido no "Novo insumo" (ex.: o que foi digitado na busca da entrada rápida). */
  nomeInicial?: string
  /** id gravado (e o cadastro salvo) ou null se cancelou. */
  onFim: (salvouId: string | null, salvo?: CadastroInsumo) => void
}

export default function InsumoForm(p: Props) {
  const st = useAsync(() => carregarCadastro(p.insumoId), [p.insumoId])
  if (st.loading && !st.data) return <Card title={p.insumoId ? 'Editar insumo' : 'Novo insumo'}><Loading /></Card>
  if (st.error || !st.data) return <Card title="Cadastro do insumo"><ErrorBox error={st.error ?? 'Não deu para abrir o cadastro.'} /><button className="btn ghost" onClick={() => p.onFim(null)}>Fechar</button></Card>
  return <Formulario key={st.data.cadastro.id ?? 'novo'} dados={st.data} {...p} />
}

const txt = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

function Formulario({ dados, insumos, nomeInicial, onFim }: Props & { dados: DadosCadastro }) {
  const antes = dados.cadastro.id ? dados.cadastro : null
  const [f, setF] = useState({
    nome: dados.cadastro.id ? dados.cadastro.nome : (nomeInicial ?? '').trim(), categoriaId: dados.cadastro.categoriaId ?? '', unidadeCompra: dados.cadastro.unidadeCompra, unidadeUso: dados.cadastro.unidadeUso,
    fator: txt(dados.cadastro.fator), minimo: txt(dados.cadastro.estoqueMinimo), custo: txt(dados.cadastro.custo), fornecedorId: dados.cadastro.fornecedorId ?? '', ativo: dados.cadastro.ativo,
  })
  const [decisao, setDecisao] = useState<DecisaoSaldo>('manter_quantidade')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string>()
  const topo = useRef<HTMLDivElement>(null)
  useEffect(() => { topo.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) }, [])
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((x) => ({ ...x, [k]: v }))

  const fator = lerNumero(f.fator)
  const custo = lerNumero(f.custo)
  const minimo = lerNumero(f.minimo)
  const uc = f.unidadeCompra.trim() || 'unidade de compra'
  const uu = f.unidadeUso.trim() || 'unidade de uso'
  const exemplo = textoConversao(f.unidadeCompra, f.unidadeUso, fator)

  // Saldo: estoque_atual está em unidade de compra; se o fator/unidade mudar, o número muda de significado.
  const mudou = !!antes && fator != null && fator > 0 && mudaSignificadoDoSaldo(antes, { unidadeCompra: f.unidadeCompra, fator })
  const temSaldo = !!antes && antes.estoqueAtual !== 0
  const convertido = mudou && temSaldo ? converterSaldo(antes.estoqueAtual, antes.fator, fator!) : null
  const perguntar = convertido != null && convertido !== antes!.estoqueAtual
  const minimoSugerido = mudou && antes && antes.estoqueMinimo > 0 && fator !== antes.fator ? converterSaldo(antes.estoqueMinimo, antes.fator, fator!) : null

  const nomeRepetido = (() => {
    const n = f.nome.trim().toLowerCase()
    return !!n && insumos.some((i) => i.id !== antes?.id && i.nome.trim().toLowerCase() === n)
  })()
  const fornecedores = dados.fornecedores.filter((x) => x.ativo !== false || x.id === f.fornecedorId)

  const salvar = async () => {
    if (fator == null || (f.minimo.trim() && minimo == null) || (f.custo.trim() && custo == null)) return setErro('Confira os números: use só algarismos e vírgula (ex.: 10 ou 0,25).')
    if (nomeRepetido) return setErro('Já existe outro insumo com esse nome. Use um nome diferente para não confundir nas notas e fichas.')
    const c: CadastroInsumo = {
      id: antes?.id ?? null, nome: f.nome, categoriaId: f.categoriaId || null, unidadeCompra: f.unidadeCompra, unidadeUso: f.unidadeUso,
      fator, estoqueAtual: antes?.estoqueAtual ?? 0, estoqueMinimo: minimo ?? 0, custo: custo != null && custo > 0 ? custo : null,
      fornecedorId: f.fornecedorId || null, ativo: f.ativo,
    }
    const v = validarCadastro(c)
    if (v) return setErro(v)
    const novoSaldo = perguntar && decisao === 'manter_quantidade' ? convertido : null
    setSalvando(true); setErro(undefined)
    try {
      const id = await salvarInsumo(antes, c, novoSaldo)
      onFim(id, { ...c, id, nome: c.nome.trim(), unidadeCompra: c.unidadeCompra.trim(), unidadeUso: c.unidadeUso.trim(), estoqueAtual: novoSaldo ?? c.estoqueAtual })
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
      setSalvando(false)
    }
  }

  return (
    <div ref={topo} style={{ scrollMarginTop: 64 }}>
    <Card title={antes ? `Editar insumo: ${antes.nome}` : 'Novo insumo'} sub="O que muda aqui vale para fichas técnicas, notas, entradas rápidas e estoque. Toda mudança fica no histórico.">
      <div className="cmv-form">
        <label className="field cmv-largo"><span>Nome</span><input value={f.nome} onChange={(e) => set('nome')(e.target.value)} maxLength={120} placeholder="ex.: Embalagem hambúrguer G" /></label>
        {nomeRepetido && <Notice tone="red">Já existe outro insumo com esse nome.</Notice>}
        <label className="field"><span>Categoria</span>
          <select value={f.categoriaId} onChange={(e) => set('categoriaId')(e.target.value)}>
            <option value="">Sem categoria</option>
            {dados.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="field"><span>Fornecedor principal</span>
          <select value={f.fornecedorId} onChange={(e) => set('fornecedorId')(e.target.value)}>
            <option value="">Nenhum</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>

        <fieldset className="cmv-grupo cmv-largo">
          <legend>Unidades</legend>
          <label className="field"><span>Unidade de compra (como vem na nota)</span>
            <input value={f.unidadeCompra} onChange={(e) => set('unidadeCompra')(e.target.value)} list="cmv-un-compra" maxLength={20} placeholder="pct, cx, fd, kg…" autoCapitalize="none" />
            <datalist id="cmv-un-compra">{UNIDADES_COMPRA.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
          <label className="field"><span>Unidade de uso (como vai na ficha técnica)</span>
            <input value={f.unidadeUso} onChange={(e) => set('unidadeUso')(e.target.value)} list="cmv-un-uso" maxLength={20} autoCapitalize="none" />
            <datalist id="cmv-un-uso">{UNIDADES_USO.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
          <div className="cmv-chips" role="group" aria-label="Unidade de uso rápida">
            {UNIDADES_USO.map((u) => <button key={u} type="button" className={f.unidadeUso === u ? 'ativo' : ''} onClick={() => set('unidadeUso')(u)}>{u}</button>)}
          </div>
          <label className="field cmv-largo"><span>Quantas {uu} vêm em 1 {uc}?</span>
            <input inputMode="decimal" value={f.fator} onChange={(e) => set('fator')(e.target.value)} placeholder="ex.: 10" />
          </label>
          <p className={`cmv-exemplo ${exemplo ? '' : 'cmv-mute'}`} aria-live="polite">
            {exemplo ? <>Fica assim: <b>{exemplo}</b></> : 'Preencha as duas unidades e o fator para ver a conversão.'}
            {antes && fator !== antes.fator && fator != null && fator > 0 && <small className="cmv-sub">Antes: {textoConversao(antes.unidadeCompra, antes.unidadeUso, antes.fator) ?? '—'}</small>}
          </p>
        </fieldset>

        {perguntar && antes && convertido != null && (
          <fieldset className="cmv-grupo cmv-largo cmv-saldo">
            <legend>O que fazer com o estoque de agora?</legend>
            <p>O estoque é contado em unidade de compra. Hoje tem <b>{formatarQtd(antes.estoqueAtual)} {antes.unidadeCompra}</b> (= {formatarQtd(saldoEmUso(antes.estoqueAtual, antes.fator))} {antes.unidadeUso}).</p>
            <label className="cmv-opcao">
              <input type="radio" name="saldo" checked={decisao === 'manter_quantidade'} onChange={() => setDecisao('manter_quantidade')} />
              <span><b>Manter a mesma quantidade (recomendado)</b><br />O saldo passa a <b>{formatarQtd(convertido)} {uc}</b> (= {formatarQtd(saldoEmUso(convertido, fator!))} {uu}). Nada some nem aparece do nada.</span>
            </label>
            <label className="cmv-opcao">
              <input type="radio" name="saldo" checked={decisao === 'manter_numero'} onChange={() => setDecisao('manter_numero')} />
              <span><b>Manter o número {formatarQtd(antes.estoqueAtual)}</b><br />Fica {formatarQtd(antes.estoqueAtual)} {uc} (= {formatarQtd(saldoEmUso(antes.estoqueAtual, fator!))} {uu}). Só escolha se o saldo já foi contado na unidade nova.</span>
            </label>
          </fieldset>
        )}
        {mudou && temSaldo && !perguntar && antes && <Notice tone="info">O saldo continua {formatarQtd(antes.estoqueAtual)} {uc}: a quantidade não muda porque o fator é o mesmo.</Notice>}

        <label className="field"><span>Estoque mínimo (em {uc})</span>
          <input inputMode="decimal" value={f.minimo} onChange={(e) => set('minimo')(e.target.value)} placeholder="0" />
          {minimoSugerido != null && antes && minimoSugerido !== minimo && (
            <small className="cmv-sub">Era {formatarQtd(antes.estoqueMinimo)} {antes.unidadeCompra} (= {formatarQtd(saldoEmUso(antes.estoqueMinimo, antes.fator))} {antes.unidadeUso}). Na unidade nova: {formatarQtd(minimoSugerido)}. <button type="button" className="cmv-link" onClick={() => set('minimo')(txt(minimoSugerido))}>Usar {formatarQtd(minimoSugerido)}</button></small>
          )}
        </label>
        <label className="field"><span>Custo por {uu} (R$)</span>
          <input inputMode="decimal" value={f.custo} onChange={(e) => set('custo')(e.target.value)} placeholder="ex.: 0,35" />
          <small className="cmv-sub">Normalmente atualizado pelas notas e entradas rápidas.{custo != null && custo > 0 && fator != null && fator > 0 && <> 1 {uc} sai por {money(precoCompra(custo, fator))}.</>}{antes && fator !== antes.fator && antes.custo != null && <> O custo por {antes.unidadeUso} não muda com o fator.</>}</small>
        </label>
        <label className="cmv-check cmv-largo"><input type="checkbox" checked={f.ativo} onChange={(e) => set('ativo')(e.target.checked)} /> Ativo <span className="cmv-sub">(desmarque para esconder das listas sem apagar)</span></label>
      </div>
      {erro && <Notice tone="red">{erro}</Notice>}
      <div className="cmv-botoes">
        <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : antes ? 'Salvar alterações' : 'Criar insumo'}</button>
        <button className="btn ghost" onClick={() => onFim(null)} disabled={salvando}>Cancelar</button>
      </div>
    </Card>
    </div>
  )
}
