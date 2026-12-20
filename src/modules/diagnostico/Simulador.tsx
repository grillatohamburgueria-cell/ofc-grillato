import { useEffect, useMemo, useState } from 'react'
import { Bars, Card, ErrorBox, Loading, Notice, PageHead, Stat } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { money, number, percent } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import './diagnostico.css'
import { ALAVANCAS_ZERADAS, parametrosDaBase, simular, type Base, type Parametros } from './simulador'

// Dados de exemplo (inventados) para o modo demonstração.
const BASE_DEMO: Base = {
  janela: { ini: '2026-11-01', fim: '2026-12-12' },
  ifood: null,
  anotaai: { pedidos: 120, pago: 8400, desconto: 400, bruto: 8800, cmv: 2500 },
  ifood_semanal: { semanas: 5, pedidos: 220, repasse: 7100, pago: 7000, desconto: 4500, bruto: 11200, cmv: 2100 },
  custos_fixos_plano: 6200,
  mov90: { divida: 9000, entregas: 4500, sem_grupo: 0 },
  premissas: { taxa_cartao_direto: 0.025, embalagem_delivery: 0.71 },
}

const LS = 'gos-simulador-v1'
type Chave = keyof Parametros

const PRESETS: { nome: string; dica: string; mudar: Partial<Parametros> }[] = [
  { nome: 'Hoje', dica: 'Sem nenhuma mudança', mudar: { ...ALAVANCAS_ZERADAS } },
  { nome: 'Cortar promoção da loja', dica: 'Zera a promoção paga pela Grillato, perdendo 30% dos pedidos do iFood', mudar: { ...ALAVANCAS_ZERADAS, cortePromoLoja: 1, perdaPedidosSeCortarTudo: 0.3 } },
  { nome: 'Puxar clientes para o direto', dica: '20% dos pedidos do iFood passam a pedir direto com 10% de cupom', mudar: { ...ALAVANCAS_ZERADAS, migrarParaDireto: 0.2, cupomDireto: 0.1 } },
  { nome: 'Renegociar dívidas', dica: 'Parcelas 40% menores (prazo maior, juros menores)', mudar: { ...ALAVANCAS_ZERADAS, corteDividas: 0.4 } },
  { nome: 'Tudo junto', dica: 'As três ações ao mesmo tempo', mudar: { ...ALAVANCAS_ZERADAS, cortePromoLoja: 1, perdaPedidosSeCortarTudo: 0.3, migrarParaDireto: 0.2, cupomDireto: 0.1, corteDividas: 0.4 } },
]

function Deslizante({ id, rotulo, dica, valor, min, max, passo, fmt, onChange }: {
  id: string; rotulo: string; dica?: string; valor: number; min: number; max: number; passo: number; fmt: (v: number) => string; onChange: (v: number) => void
}) {
  return (
    <label className="sim-slider" htmlFor={id}>
      <span className="sim-top"><span>{rotulo}</span><b>{fmt(valor)}</b></span>
      <input id={id} type="range" min={min} max={max} step={passo} value={valor} onChange={(e) => onChange(Number(e.target.value))} />
      {dica && <span className="sim-dica">{dica}</span>}
    </label>
  )
}

function Numero({ id, rotulo, valor, onChange, prefixo = 'R$' }: { id: string; rotulo: string; valor: number; onChange: (v: number) => void; prefixo?: string }) {
  return (
    <label className="field" htmlFor={id}>
      {rotulo}
      <span className="sim-num"><span>{prefixo}</span>
        <input id={id} inputMode="decimal" value={Number.isFinite(valor) ? String(Math.round(valor * 100) / 100).replace('.', ',') : ''}
          onChange={(e) => { const n = Number(e.target.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(n)) onChange(n) }} />
      </span>
    </label>
  )
}

export default function Simulador() {
  const demo = isDemo()
  const base = useAsync(async () => {
    if (demo) return BASE_DEMO
    const { data, error } = await supabase.rpc('fn_simulador_base')
    if (error) throw new Error(error.message)
    return data as unknown as Base
  }, [demo])
  const inicial = useMemo(() => (base.data ? parametrosDaBase(base.data) : null), [base.data])
  const [p, setP] = useState<Parametros | null>(null)
  const [preset, setPreset] = useState('Hoje')

  // Começa dos números reais; ajustes manuais da base ficam salvos neste navegador.
  useEffect(() => {
    if (!inicial) return
    let salvo: Partial<Parametros> = {}
    try { salvo = JSON.parse(localStorage.getItem(LS) ?? '{}') } catch { /* sem armazenamento */ }
    setP({ ...inicial.params, ...salvo, ...ALAVANCAS_ZERADAS })
  }, [inicial])

  const set = (k: Chave, v: number) => setP((cur) => {
    if (!cur) return cur
    const novo = { ...cur, [k]: v }
    const manuais: Chave[] = ['entregasEquipe', 'custosFixos', 'dividas', 'outros', 'proLaborePorSocio', 'pctDescontoPagoPelaLoja', 'comissaoIfood']
    if (manuais.includes(k)) {
      try { const s = JSON.parse(localStorage.getItem(LS) ?? '{}'); s[k] = v; localStorage.setItem(LS, JSON.stringify(s)) } catch { /* ignora */ }
    }
    setPreset('')
    return novo
  })
  const aplicar = (nome: string, mudar: Partial<Parametros>) => { setP((cur) => (cur ? { ...cur, ...mudar } : cur)); setPreset(nome) }

  const hoje = useMemo(() => (p ? simular({ ...p, ...ALAVANCAS_ZERADAS }) : null), [p])
  const r = useMemo(() => (p ? simular(p) : null), [p])

  return (
    <>
      <PageHead title="Simulador" sub="Teste decisões antes de tomar: quanto sobra no mês e quando dá para pagar o pró-labore dos sócios." />
      {base.loading && <Loading />}
      {base.error && <ErrorBox error={base.error} />}
      {demo && <Notice tone="info">Dados de exemplo. Com login, o simulador começa dos números reais da Grillato.</Notice>}
      {p && r && hoje && inicial && (
        <div className="sim">
          <div className="sim-presets">
            {PRESETS.map((pr) => (
              <button key={pr.nome} className={`cl-chip ${preset === pr.nome ? 'sug' : ''}`} onClick={() => aplicar(pr.nome, pr.mudar)} title={pr.dica}>
                <strong>{pr.nome}</strong><span>{pr.dica}</span>
              </button>
            ))}
          </div>

          <div className="sim-grade">
            <div className="sim-resultado">
              <div className={`stat hero sim-hero ${r.sobra < 0 ? 'neg' : 'pos'}`}>
                <span className="label">{r.sobra < 0 ? 'Falta no mês (já pagando o pró-labore)' : 'Sobra no mês (já pagando o pró-labore)'}</span>
                <span className="value">{money(Math.abs(r.sobra))}</span>
                <span className="hint">
                  Hoje: {hoje.sobra < 0 ? `faltam ${money(-hoje.sobra)}` : `sobram ${money(hoje.sobra)}`} ·
                  diferença {money(r.sobra - hoje.sobra)}
                </span>
              </div>
              <div className="grid g2">
                <Stat label="Pró-labore possível por sócio" value={money(r.proLaborePossivelPorSocio)} tone={r.proLaborePossivelPorSocio >= p.proLaborePorSocio ? 'good' : 'bad'} hint={`meta: ${money(p.proLaborePorSocio)} para cada um`} />
                <Stat label="Pedidos a mais por mês para fechar" value={r.pedidosParaFechar === 0 ? 'Nenhum' : Number.isFinite(r.pedidosParaFechar) ? number(r.pedidosParaFechar) : '—'} hint={`hoje: ${number(Math.round(r.pedidosTotais))} pedidos/mês`} tone={r.pedidosParaFechar === 0 ? 'good' : 'warn'} />
              </div>
              <Card title="Para onde vai o dinheiro no mês">
                <Bars rows={[
                  { label: 'Sobra dos pedidos', value: r.contribuicao, text: money(r.contribuicao), tone: 'ok' },
                  { label: 'Custos fixos', value: r.custos.fixos, text: `− ${money(r.custos.fixos)}`, tone: 'red' },
                  { label: 'Dívidas e parcelas', value: r.custos.dividas, text: `− ${money(r.custos.dividas)}`, tone: 'red' },
                  { label: 'Motoboy e equipe', value: r.custos.entregasEquipe, text: `− ${money(r.custos.entregasEquipe)}`, tone: 'red' },
                  ...(r.custos.outros ? [{ label: 'Outros', value: r.custos.outros, text: `− ${money(r.custos.outros)}`, tone: 'red' as const }] : []),
                  { label: 'Pró-labore', value: r.proLabore, text: `− ${money(r.proLabore)}`, tone: 'warn' },
                ]} />
              </Card>
              <Card title="Quanto sobra de cada pedido" sub="Depois de comissão, antecipação, ingredientes e embalagem; antes de motoboy e contas fixas.">
                <div className="scroll">
                  <table>
                    <thead><tr><th>Canal</th><th className="r">Pedidos/mês</th><th className="r">Sobra por pedido</th><th className="r">Total</th></tr></thead>
                    <tbody>
                      <tr><td>iFood</td><td className="r">{number(Math.round(r.ifood.pedidos))}</td><td className="r">{money(r.ifood.sobraPorPedido)}</td><td className="r">{money(r.ifood.contribuicao)}</td></tr>
                      {r.migrados.pedidos > 0 && <tr><td>Ex-iFood pedindo direto</td><td className="r">{number(Math.round(r.migrados.pedidos))}</td><td className="r">{money(r.migrados.sobraPorPedido)}</td><td className="r">{money(r.migrados.contribuicao)}</td></tr>}
                      <tr><td>Direto (Anota Aí)</td><td className="r">{number(Math.round(r.direto.pedidos))}</td><td className="r">{money(r.direto.sobraPorPedido)}</td><td className="r">{money(r.direto.contribuicao)}</td></tr>
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>

            <div className="sim-controles">
              <Card title="Alavancas">
                <Deslizante id="sim-promo" rotulo="Cortar a promoção paga pela loja no iFood" valor={p.cortePromoLoja} min={0} max={1} passo={0.05} fmt={percent} onChange={(v) => set('cortePromoLoja', v)}
                  dica={`Hoje a loja paga cerca de ${money(p.ifoodDescontoPorPedido * p.pctDescontoPagoPelaLoja)} de desconto por pedido no iFood (${money(p.ifoodDescontoPorPedido * p.pctDescontoPagoPelaLoja * p.ifoodPedidos)} por mês).`} />
                <Deslizante id="sim-perda" rotulo="Pedidos do iFood perdidos se zerar a promoção" valor={p.perdaPedidosSeCortarTudo} min={0} max={0.8} passo={0.05} fmt={percent} onChange={(v) => set('perdaPedidosSeCortarTudo', v)}
                  dica="Chute de quantos clientes deixariam de pedir sem a promoção. Vale testar 20%, 40%, 60%." />
                <Deslizante id="sim-migrar" rotulo="Clientes do iFood que passam a pedir direto" valor={p.migrarParaDireto} min={0} max={0.6} passo={0.05} fmt={percent} onChange={(v) => set('migrarParaDireto', v)} />
                <Deslizante id="sim-cupom" rotulo="Cupom para quem pede direto" valor={p.cupomDireto} min={0} max={0.3} passo={0.01} fmt={percent} onChange={(v) => set('cupomDireto', v)} />
                <Deslizante id="sim-dividas" rotulo="Reduzir parcelas de dívida (renegociação)" valor={p.corteDividas} min={0} max={0.8} passo={0.05} fmt={percent} onChange={(v) => set('corteDividas', v)} />
                <Deslizante id="sim-fixos" rotulo="Reduzir custos fixos" valor={p.corteCustosFixos} min={0} max={0.5} passo={0.05} fmt={percent} onChange={(v) => set('corteCustosFixos', v)} />
                <Deslizante id="sim-cmv" rotulo="Ingredientes mais caros do que o registrado" valor={p.ajusteCmv} min={0} max={0.8} passo={0.05} fmt={percent} onChange={(v) => set('ajusteCmv', v)}
                  dica="O custo registrado hoje está abaixo do real (insumos sem custo). Teste 20% a 40% para ver o cenário mais realista." />
              </Card>
              <Card title="Números do mês" sub="Começam dos dados reais; os que você mudar ficam salvos neste aparelho.">
                <div className="sim-campos">
                  <Numero id="sim-pl" rotulo="Pró-labore por sócio" valor={p.proLaborePorSocio} onChange={(v) => set('proLaborePorSocio', v)} />
                  <Numero id="sim-fixos-v" rotulo="Custos fixos por mês" valor={p.custosFixos} onChange={(v) => set('custosFixos', v)} />
                  <Numero id="sim-div-v" rotulo="Parcelas de dívida por mês" valor={p.dividas} onChange={(v) => set('dividas', v)} />
                  <Numero id="sim-equipe" rotulo="Motoboy e equipe por mês" valor={p.entregasEquipe} onChange={(v) => set('entregasEquipe', v)} />
                  <Numero id="sim-outros" rotulo="Outros gastos por mês" valor={p.outros} onChange={(v) => set('outros', v)} />
                  <Numero id="sim-pct-loja" prefixo="%" rotulo="Parte do desconto do iFood paga pela loja" valor={p.pctDescontoPagoPelaLoja * 100} onChange={(v) => set('pctDescontoPagoPelaLoja', v / 100)} />
                </div>
                <details style={{ marginTop: 12 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 14 }}>Ver números de partida (por pedido)</summary>
                  <ul className="dg-lacunas" style={{ marginTop: 8 }}>
                    <li>iFood: {number(Math.round(p.ifoodPedidos))} pedidos/mês, preço cheio {money(p.ifoodPrecoCheioPorPedido)}, desconto {money(p.ifoodDescontoPorPedido)}, repasse {money(p.ifoodEntraPorPedido)}, ingredientes {money(p.ifoodCmvPorPedido)}</li>
                    <li>Direto: {number(Math.round(p.diretoPedidos))} pedidos/mês, entra {money(p.diretoEntraPorPedido)}, ingredientes {money(p.diretoCmvPorPedido)}</li>
                    <li>Antecipação do iFood {percent(p.taxaAntecipacao)}, comissão estimada {percent(p.comissaoIfood)}, embalagem {money(p.embalagemPorPedido)}</li>
                  </ul>
                </details>
              </Card>
              {inicial.lacunas.length > 0 && (
                <Card title="O que ainda falta para o simulador ficar exato">
                  <ul className="dg-lacunas">{inicial.lacunas.map((l) => <li key={l}>{l}</li>)}</ul>
                </Card>
              )}
            </div>
          </div>
          <div className="source">Fonte: pedidos, itens_pedido, extrato_bancario (repasses semanais do iFood Pago), plano_custos_fixos e plano_premissas. Valores mensais = média das últimas semanas convertida para 30 dias. Estimativas, não garantias.</div>
        </div>
      )}
      <style>{`
.sim { display: grid; gap: 16px; }
.cl-chip { text-align: left; display: grid; gap: 2px; padding: 10px 12px; min-height: 44px; border-radius: var(--radius-sm, 10px); border: 1px solid var(--line); background: var(--panel); cursor: pointer; color: var(--ink); transition: transform .15s, box-shadow .15s, border-color .15s; }
.cl-chip:hover { transform: translateY(-1px); border-color: rgba(232,37,26,.45); box-shadow: 0 8px 18px -10px rgba(0,0,0,.35); }
.cl-chip.sug { border-color: #e8251a; box-shadow: 0 0 0 3px rgba(232,37,26,.18); }
.cl-chip strong { font-size: 14px; } .cl-chip span { font-size: 12px; color: var(--mute); }
.sim-presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 8px; }
.sim-grade { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 1000px) { .sim-grade { grid-template-columns: minmax(0, 1fr); } }
.sim-resultado, .sim-controles { display: grid; gap: 14px; }
.sim-hero .value { font-size: clamp(36px, 6vw, 56px); }
.sim-hero.neg .value { color: #ff6a4d; }
.sim-hero.pos .value { color: #3ccf7f; }
.sim-slider { display: grid; gap: 6px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.sim-slider:last-child { border-bottom: 0; }
.sim-top { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; }
.sim-top b { font-variant-numeric: tabular-nums; }
.sim-dica { font-size: 12px; color: var(--mute); }
.sim-slider input[type=range] { width: 100%; accent-color: #e8251a; height: 28px; }
.sim-campos { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 10px; }
.sim-num { display: flex; align-items: center; gap: 6px; }
.sim-num span { color: var(--mute); font-size: 14px; }
.sim-num input { flex: 1; min-width: 0; }
      `}</style>
    </>
  )
}
