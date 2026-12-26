import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../../lib/format'
import { contasESaldos, pagarReceber } from '../api'
import { AvisoDemo, Lacunas, Rodape } from '../partes'
import type { SaldoConta } from '../../../domain/contratos'
import ConectarBanco from '../ConectarBanco'
import { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { isDemo } from '../../../lib/demo'

/** Marca a conta como pessoal do sócio (fica fora do caixa) ou como da Grillato, e reclassifica o extrato. */
async function marcarPessoal(contaId: string, pessoal: boolean) {
  const { error } = await supabase.from('contas_bancarias').update({ pessoal }).eq('id', contaId)
  if (error) throw new Error(error.message)
  if (!pessoal) {
    // Volta a ser da empresa: libera as movimentações para nova classificação.
    await supabase.from('extrato_bancario').update({ grupo: null, categoria: null, origem_classificacao: null, confirmado: false, par_id: null })
      .eq('conta_bancaria_id', contaId).eq('origem_classificacao', 'pessoal')
  }
  await supabase.rpc('fn_classificar_extrato')
}

const ORIGEM: Record<SaldoConta['origem'], { t: string; tone: 'ok' | 'blue' | 'warn' | 'mute' }> = {
  cadastro: { t: 'saldo cadastrado', tone: 'blue' },
  sync_banco: { t: 'sincronizado com o banco', tone: 'ok' },
  calculado: { t: 'calculado', tone: 'warn' },
  desconhecida: { t: 'origem desconhecida', tone: 'mute' },
  caixa: { t: 'dinheiro em caixa', tone: 'ok' },
}

export default function Contas() {
  const hoje = today()
  const { data, error, loading, reload } = useAsync(() => contasESaldos(hoje), [hoje])
  const demo = isDemo()
  const flags = useAsync(async () => {
    if (demo) return new Map<string, boolean>()
    const { data } = await supabase.from('contas_bancarias').select('id, pessoal')
    return new Map((data ?? []).map((c) => [c.id, c.pessoal]))
  }, [demo, data])
  const [mudando, setMudando] = useState<string | null>(null)
  async function alternar(id: string, pessoal: boolean) {
    setMudando(id)
    try { await marcarPessoal(id, pessoal); reload() } finally { setMudando(null) }
  }
  const pr = useAsync(() => pagarReceber(hoje, 7), [hoje])
  const comprometido7 = pr.data
    ? [...pr.data.aPagar, ...pr.data.previstos].filter((c) => c.vencimento <= addDays(hoje, 7)).reduce((s, c) => s + c.valor, 0)
    : null
  return (
    <>
      <PageHead title="Contas e saldos" sub="Quanto dinheiro existe hoje em cada conta. Faturamento não entra aqui: só o que já está na conta." />
      <AvisoDemo />
      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (
        <div className="fin-stack" style={{ marginTop: 14 }}>
          <div className="grid g4">
            <Stat
              label="Saldo consolidado"
              value={money(data.saldoConsolidado)}
              tone={data.saldoConsolidado == null ? 'warn' : data.saldoConsolidado < 0 ? 'bad' : 'hero'}
              hint={data.saldoConsolidado == null ? 'Sem saldo de partida cadastrado' : 'Soma das contas'}
            />
            <Stat
              label="Saídas até 7 dias (com atrasadas)"
              value={money(comprometido7)}
              tone={comprometido7 != null && data.saldoConsolidado != null && comprometido7 > data.saldoConsolidado ? 'bad' : undefined}
              hint={comprometido7 == null ? 'carregando contas…' : data.saldoConsolidado == null ? 'sem saldo para comparar' : comprometido7 > data.saldoConsolidado ? `faltam ${money(comprometido7 - data.saldoConsolidado)} — veja o fluxo de caixa` : 'o saldo cobre'}
            />
            <Stat label="Contas cadastradas" value={String(data.contasCadastradas)} hint={data.contasCadastradas ? 'ativas' : 'nenhuma conta cadastrada'} tone={data.contasCadastradas ? undefined : 'warn'} />
            <Stat
              label="Conexão com o banco"
              value={data.sincronizacao && data.sincronizacao.contas > 0 ? 'Ativa' : 'Desligada'}
              hint={data.sincronizacao?.atualizadoEm ? `Última tentativa: ${dateBR(data.sincronizacao.atualizadoEm)}` : 'Open Finance não configurado'}
            />
          </div>

          <ConectarBanco conectado={data.saldos.some((s) => s.origem === 'sync_banco')} onAtualizado={reload} />

          <Card title="Saldo por conta">
            {data.saldos.length ? (
              <div className="scroll">
                <table>
                  <thead><tr><th>Conta</th><th>Origem do saldo</th><th>Atualizado em</th><th>De quem é</th><th className="r">Saldo</th></tr></thead>
                  <tbody>
                    {data.saldos.map((s) => (
                      <tr key={`${s.contaId}-${s.conta}`}>
                        <td>{s.conta}</td>
                        <td><Badge tone={ORIGEM[s.origem].tone}>{ORIGEM[s.origem].t}</Badge></td>
                        <td>{dateBR(s.atualizadoEm)}</td>
                        <td>
                          {s.contaId && flags.data?.has(s.contaId) ? (
                            <button
                              className={`btn ghost`} style={{ minHeight: 32, padding: '0 10px', fontSize: 13 }}
                              disabled={mudando === s.contaId}
                              title={flags.data.get(s.contaId) ? 'Conta pessoal: fora do caixa da Grillato. Clique para marcar como da empresa.' : 'Conta da Grillato. Clique para marcar como pessoal.'}
                              onClick={() => alternar(s.contaId!, !flags.data!.get(s.contaId!))}
                            >
                              {mudando === s.contaId ? '…' : flags.data.get(s.contaId) ? 'Pessoal' : 'Grillato'}
                            </button>
                          ) : '—'}
                        </td>
                        <td className={`r ${s.saldo != null && s.saldo < 0 ? 'fin-neg' : ''}`}>{money(s.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th colSpan={4}>Consolidado da Grillato (sem contas pessoais e faturas)</th><th className="r">{money(data.saldoConsolidado)}</th></tr></tfoot>
                </table>
              </div>
            ) : (
              <Empty>
                <strong>Nenhuma conta bancária cadastrada.</strong>
                <br />
                Sem isso o sistema não sabe quanto dinheiro a Grillato tem hoje, e a projeção de caixa fica sem ponto de partida.
                <br />
                Cadastre cada lugar onde fica dinheiro (conta do banco, conta da maquininha ou do iFood, caixa da loja) com o saldo do extrato de hoje.
              </Empty>
            )}
          </Card>

          {data.sincronizacao && data.sincronizacao.contas === 0 && (
            <Notice>
              Existe uma integração de saldo bancário (Open Finance) configurada, mas nenhum banco está conectado a ela
              ({data.sincronizacao.itensConectados} conexões). Use o botão "Conectar banco" acima.
            </Notice>
          )}

          <Lacunas itens={data.lacunas} />
          <Rodape fontes={data.fontes} />
        </div>
      )}
    </>
  )
}
