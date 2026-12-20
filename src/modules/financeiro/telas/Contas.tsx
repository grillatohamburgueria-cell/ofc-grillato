import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Stat } from '../../../ui/components'
import { useAsync } from '../../../lib/useAsync'
import { addDays, dateBR, money, today } from '../../../lib/format'
import { contasESaldos, pagarReceber } from '../api'
import { AvisoDemo, Lacunas, Rodape } from '../partes'
import type { SaldoConta } from '../../../domain/contratos'
import ConectarBanco from '../ConectarBanco'

const ORIGEM: Record<SaldoConta['origem'], { t: string; tone: 'ok' | 'blue' | 'warn' | 'mute' }> = {
  cadastro: { t: 'saldo cadastrado', tone: 'blue' },
  sync_banco: { t: 'sincronizado com o banco', tone: 'ok' },
  calculado: { t: 'calculado', tone: 'warn' },
  desconhecida: { t: 'origem desconhecida', tone: 'mute' },
}

export default function Contas() {
  const hoje = today()
  const { data, error, loading, reload } = useAsync(() => contasESaldos(hoje), [hoje])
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
                  <thead><tr><th>Conta</th><th>Origem do saldo</th><th>Atualizado em</th><th className="r">Saldo</th></tr></thead>
                  <tbody>
                    {data.saldos.map((s) => (
                      <tr key={`${s.contaId}-${s.conta}`}>
                        <td>{s.conta}</td>
                        <td><Badge tone={ORIGEM[s.origem].tone}>{ORIGEM[s.origem].t}</Badge></td>
                        <td>{dateBR(s.atualizadoEm)}</td>
                        <td className={`r ${s.saldo != null && s.saldo < 0 ? 'fin-neg' : ''}`}>{money(s.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th colSpan={3}>Consolidado</th><th className="r">{money(data.saldoConsolidado)}</th></tr></tfoot>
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
