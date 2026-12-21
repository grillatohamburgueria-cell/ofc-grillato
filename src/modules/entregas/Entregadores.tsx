import { useState } from 'react'
import { addDays, dateBR, money, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead } from '../../ui/components'
import { carregarPeriodo, novoEntregador, salvarLoja, salvarRegra } from './api'
import { faixasOrdenadas, regraVigente, type ModoRegra, type RegraPagamento } from './regras'
import { erroMsg, OrigemAviso, SoGestor, useGestor } from './ui'

const NOME_MODO: Record<ModoRegra, string> = { fixo: 'Valor fixo por entrega', km: 'Por faixa de distância (km)', bairro: 'Por bairro' }

export function resumoRegra(r: RegraPagamento | null): string {
  if (!r) return 'Sem regra de pagamento'
  const partes: string[] = []
  if (r.diaria) partes.push(`diária ${money(r.diaria)}`)
  if (r.modo === 'fixo' && r.valorEntrega != null) partes.push(`${money(r.valorEntrega)} por entrega`)
  if (r.modo === 'km') partes.push(faixasOrdenadas(r.faixasKm).map((f) => `até ${f.ateKm} km ${money(f.valor)}`).join(', ') + (r.valorPadrao != null ? `; acima ${money(r.valorPadrao)}` : ''))
  if (r.modo === 'bairro') partes.push(`${r.bairros.length} bairro(s)` + (r.valorPadrao != null ? `; outros ${money(r.valorPadrao)}` : ''))
  return partes.join(' + ') || 'Regra sem valores'
}

const numOuNull = (s: string) => { const t = s.trim().replace(',', '.'); if (!t) return null; const v = Number(t); return Number.isFinite(v) && v >= 0 ? v : NaN }
const txt = (v: number | null) => (v == null ? '' : String(v).replace('.', ','))

type Form = { colaboradorId: string; modo: ModoRegra; diaria: string; valorEntrega: string; valorPadrao: string; faixas: { ateKm: string; valor: string }[]; bairros: { bairro: string; valor: string }[]; vigenteDesde: string; observacao: string }

function formDe(colaboradorId: string, r: RegraPagamento | null): Form {
  return {
    colaboradorId, modo: r?.modo ?? 'fixo', diaria: txt(r?.diaria || null), valorEntrega: txt(r?.valorEntrega ?? null), valorPadrao: txt(r?.valorPadrao ?? null),
    faixas: r?.faixasKm.length ? r.faixasKm.map((f) => ({ ateKm: txt(f.ateKm), valor: txt(f.valor) })) : [{ ateKm: '3', valor: '' }, { ateKm: '6', valor: '' }],
    bairros: r?.bairros.length ? r.bairros.map((b) => ({ bairro: b.bairro, valor: txt(b.valor) })) : [{ bairro: '', valor: '' }],
    vigenteDesde: today(), observacao: r?.observacao ?? '',
  }
}

/** Gestor: cadastro de entregadores, regra de pagamento de cada um e local da loja. */
export default function Entregadores() {
  const { gestor } = useGestor()
  const st = useAsync(() => (gestor ? carregarPeriodo(addDays(today(), -60), today()) : Promise.resolve(null)), [gestor])
  const [form, setForm] = useState<Form | null>(null)
  const [novo, setNovo] = useState({ nome: '', pix: '' })
  const [loja, setLoja] = useState<{ lat: string; lng: string } | null>(null)
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<string>()

  if (!gestor) return <div className="ent"><PageHead title="Entregadores e regras" /><SoGestor /></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, motoboys, regras, entregas } = st.data
  const bairrosVistos = [...new Set(entregas.map((e) => e.bairro?.trim()).filter((b): b is string => !!b))].sort()
  const lojaAtual = loja ?? { lat: txt(st.data.loja.lat), lng: txt(st.data.loja.lng) }

  const executar = async (fn: () => Promise<void>, ok: string) => {
    setErro(undefined); setMsg(undefined)
    try { await fn(); setMsg(ok); st.reload() } catch (e) { setErro(erroMsg(e)) }
  }

  const salvarForm = () => form && executar(async () => {
    const v = { diaria: numOuNull(form.diaria) ?? 0, ve: numOuNull(form.valorEntrega), vp: numOuNull(form.valorPadrao) }
    if ([v.diaria, v.ve, v.vp].some((x) => Number.isNaN(x))) throw new Error('Algum valor está inválido. Use números, ex.: 6,50')
    const faixas = form.faixas.map((f) => ({ ateKm: numOuNull(f.ateKm), valor: numOuNull(f.valor) })).filter((f) => f.ateKm != null && f.valor != null && !Number.isNaN(f.ateKm) && !Number.isNaN(f.valor)) as { ateKm: number; valor: number }[]
    const bairros = form.bairros.map((b) => ({ bairro: b.bairro, valor: numOuNull(b.valor) })).filter((b) => b.bairro.trim() && b.valor != null && !Number.isNaN(b.valor)) as { bairro: string; valor: number }[]
    await salvarRegra({ colaboradorId: form.colaboradorId, modo: form.modo, diaria: v.diaria as number, valorEntrega: v.ve, valorPadrao: v.vp, faixasKm: faixas, bairros, vigenteDesde: form.vigenteDesde, observacao: form.observacao })
    setForm(null)
  }, 'Regra salva. Vale para as entregas a partir da data escolhida.')

  const usarLocalizacao = () => {
    if (!navigator.geolocation) return setErro('Este aparelho não informa a localização.')
    navigator.geolocation.getCurrentPosition(
      (p) => setLoja({ lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }),
      () => setErro('Não foi possível pegar a localização. Permita o acesso ou digite os números.'),
    )
  }

  return (
    <div className="ent">
      <PageHead title="Entregadores e regras" sub="Quem entrega e como cada um recebe: por entrega, por distância ou por bairro, com ou sem diária." />
      <OrigemAviso origem={origem} />
      {erro && <Notice tone="red">{erro}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}
      {origem !== 'sem_migracao' && (
        <>
          <Card title="Entregadores" sub="Ficam na Equipe com vínculo “Motoboy”. Empresa de entrega: cadastre com o nome da empresa (o mesmo que aparece no Pix do extrato).">
            {!motoboys.length ? <Empty>Nenhum entregador cadastrado ainda.</Empty> : (
              <ul className="ent-lista">
                {motoboys.map((m) => {
                  const r = regraVigente(regras, m.id, today())
                  return (
                    <li key={m.id}>
                      <div className="ent-ped">
                        <b>{m.nome} {!m.ativo && <Badge tone="mute">inativo</Badge>}</b>
                        <span>{resumoRegra(r)}</span>
                        {r && <small>{NOME_MODO[r.modo]} · desde {dateBR(r.vigenteDesde)}</small>}
                        {!r && <small className="ent-red">Sem regra: as entregas dele ficam sem valor.</small>}
                      </div>
                      <button className="btn ghost" onClick={() => setForm(formDe(m.id, r))}>{r ? 'Mudar regra' : 'Definir regra'}</button>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="ent-form">
              <label className="field">Novo entregador (nome ou empresa)<input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} maxLength={80} /></label>
              <label className="field">Chave Pix (opcional)<input value={novo.pix} onChange={(e) => setNovo({ ...novo, pix: e.target.value })} maxLength={120} /></label>
              <div className="ent-linha"><button className="btn" disabled={!novo.nome.trim()} onClick={() => executar(async () => { await novoEntregador(novo.nome, novo.pix); setNovo({ nome: '', pix: '' }) }, 'Entregador cadastrado.')}>Cadastrar</button></div>
            </div>
          </Card>

          {form && (
            <Card title={`Regra de pagamento: ${motoboys.find((m) => m.id === form.colaboradorId)?.nome ?? ''}`} sub="Uma regra nova não muda o que já foi pago; vale a partir da data escolhida.">
              <div className="ent-form">
                <label className="field">Como recebe
                  <select value={form.modo} onChange={(e) => setForm({ ...form, modo: e.target.value as ModoRegra })}>
                    {(Object.keys(NOME_MODO) as ModoRegra[]).map((k) => <option key={k} value={k}>{NOME_MODO[k]}</option>)}
                  </select>
                </label>
                <label className="field">Diária por dia trabalhado (R$)<input inputMode="decimal" value={form.diaria} onChange={(e) => setForm({ ...form, diaria: e.target.value })} placeholder="0 = sem diária" /></label>
                {form.modo === 'fixo' && <label className="field">Valor por entrega (R$)<input inputMode="decimal" value={form.valorEntrega} onChange={(e) => setForm({ ...form, valorEntrega: e.target.value })} /></label>}
                {form.modo !== 'fixo' && <label className="field">{form.modo === 'km' ? 'Acima da última faixa (R$)' : 'Bairro fora da lista (R$)'}<input inputMode="decimal" value={form.valorPadrao} onChange={(e) => setForm({ ...form, valorPadrao: e.target.value })} placeholder="em branco = fica sem valor" /></label>}
                <label className="field">Vale a partir de<input type="date" value={form.vigenteDesde} onChange={(e) => e.target.value && setForm({ ...form, vigenteDesde: e.target.value })} /></label>
              </div>
              {form.modo === 'km' && (
                <div className="ent-tabela-edit">
                  <p className="ent-mute">Distância em linha reta da loja até o endereço (precisa do local da loja abaixo).</p>
                  {form.faixas.map((f, i) => (
                    <div className="ent-linha" key={i}>
                      <label className="field">Até (km)<input inputMode="decimal" value={f.ateKm} onChange={(e) => setForm({ ...form, faixas: form.faixas.map((x, j) => (j === i ? { ...x, ateKm: e.target.value } : x)) })} /></label>
                      <label className="field">Paga (R$)<input inputMode="decimal" value={f.valor} onChange={(e) => setForm({ ...form, faixas: form.faixas.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)) })} /></label>
                      <button className="btn ghost" aria-label="Remover faixa" onClick={() => setForm({ ...form, faixas: form.faixas.filter((_, j) => j !== i) })}>×</button>
                    </div>
                  ))}
                  <button className="btn ghost" onClick={() => setForm({ ...form, faixas: [...form.faixas, { ateKm: '', valor: '' }] })}>+ Faixa</button>
                </div>
              )}
              {form.modo === 'bairro' && (
                <div className="ent-tabela-edit">
                  <datalist id="ent-bairros">{bairrosVistos.map((b) => <option key={b} value={b} />)}</datalist>
                  {form.bairros.map((b, i) => (
                    <div className="ent-linha" key={i}>
                      <label className="field">Bairro<input list="ent-bairros" value={b.bairro} onChange={(e) => setForm({ ...form, bairros: form.bairros.map((x, j) => (j === i ? { ...x, bairro: e.target.value } : x)) })} /></label>
                      <label className="field">Paga (R$)<input inputMode="decimal" value={b.valor} onChange={(e) => setForm({ ...form, bairros: form.bairros.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)) })} /></label>
                      <button className="btn ghost" aria-label="Remover bairro" onClick={() => setForm({ ...form, bairros: form.bairros.filter((_, j) => j !== i) })}>×</button>
                    </div>
                  ))}
                  <button className="btn ghost" onClick={() => setForm({ ...form, bairros: [...form.bairros, { bairro: '', valor: '' }] })}>+ Bairro</button>
                </div>
              )}
              <label className="field">Observação<input value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} maxLength={200} /></label>
              <div className="ent-linha ent-acoes">
                <button className="btn" onClick={salvarForm}>Salvar regra</button>
                <button className="btn ghost" onClick={() => setForm(null)}>Cancelar</button>
              </div>
            </Card>
          )}

          <Card title="Local da loja" sub="Usado só para calcular a distância em linha reta até o bairro de entrega (pagamento por km e sugestão de taxa por distância). Use o celular estando na loja.">
            <div className="ent-form">
              <label className="field">Latitude<input inputMode="decimal" value={lojaAtual.lat} onChange={(e) => setLoja({ ...lojaAtual, lat: e.target.value })} /></label>
              <label className="field">Longitude<input inputMode="decimal" value={lojaAtual.lng} onChange={(e) => setLoja({ ...lojaAtual, lng: e.target.value })} /></label>
            </div>
            <div className="ent-linha ent-acoes">
              <button className="btn ghost" onClick={usarLocalizacao}>Usar a localização deste aparelho</button>
              <button className="btn" disabled={!loja} onClick={() => executar(async () => {
                const lat = numOuNullSinal(lojaAtual.lat), lng = numOuNullSinal(lojaAtual.lng)
                if (Number.isNaN(lat) || Number.isNaN(lng)) throw new Error('Latitude/longitude inválidas.')
                await salvarLoja(lat, lng); setLoja(null)
              }, 'Local da loja salvo. As próximas marcações de entrega já trazem a distância.')}>Salvar local</button>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

const numOuNullSinal = (s: string) => { const t = s.trim().replace(',', '.'); if (!t) return null; const v = Number(t); return Number.isFinite(v) ? v : NaN }
