import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { isDemo } from '../../lib/demo'
import { Notice } from '../../ui/components'

type Estado = { tipo: 'ok' | 'erro' | 'info'; texto: string } | null

async function chamar(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('pluggy', { body })
  if (error) {
    // A função devolve { erro } no corpo; tenta mostrar a mensagem dela.
    let msg = error.message
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).erro ?? msg } catch { /* mantém */ }
    throw new Error(msg)
  }
  if (data?.erro) throw new Error(data.erro)
  return data
}

function resumo(r: { contas?: number; transacoes?: number; erros?: string[] }) {
  const base = `${r.contas ?? 0} conta(s) e ${r.transacoes ?? 0} movimentação(ões) do extrato atualizadas.`
  return r.erros?.length ? `${base} Avisos: ${r.erros.join(' · ')}` : base
}

/** Botões para conectar um banco pelo Open Finance (Pluggy) e sincronizar saldos e extrato. */
export default function ConectarBanco({ conectado, onAtualizado }: { conectado: boolean; onAtualizado: () => void }) {
  const [ocupado, setOcupado] = useState(false)
  const [estado, setEstado] = useState<Estado>(null)
  const demo = isDemo()

  async function sincronizar(addItemId?: string) {
    setOcupado(true)
    setEstado({ tipo: 'info', texto: 'Buscando saldos e extrato no banco… pode levar até 1 minuto.' })
    try {
      const r = await chamar({ action: 'sync', add_item_id: addItemId })
      setEstado({ tipo: r.erros?.length ? 'info' : 'ok', texto: resumo(r) })
      onAtualizado()
    } catch (e) {
      setEstado({ tipo: 'erro', texto: `Não foi possível sincronizar: ${(e as Error).message}` })
    } finally {
      setOcupado(false)
    }
  }

  async function conectar() {
    setOcupado(true)
    setEstado({ tipo: 'info', texto: 'Abrindo a janela segura da Pluggy…' })
    try {
      const { connectToken } = await chamar({ action: 'connect_token' })
      const { PluggyConnect } = await import('pluggy-connect-sdk')
      const widget = new PluggyConnect({
        connectToken,
        includeSandbox: false,
        onSuccess: (dados: { item: { id: string } }) => { void sincronizar(dados.item.id) },
        onError: (erro: { message?: string }) => {
          setEstado({ tipo: 'erro', texto: `A conexão com o banco não foi concluída: ${erro?.message ?? 'erro desconhecido'}` })
          setOcupado(false)
        },
        onClose: () => setOcupado(false),
      })
      await widget.init()
      setEstado(null)
    } catch (e) {
      setEstado({ tipo: 'erro', texto: `Não foi possível abrir a conexão: ${(e as Error).message}` })
      setOcupado(false)
    }
  }

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h3>Conexão com o banco (Open Finance)</h3>
          <p style={{ margin: '4px 0 0', color: 'var(--mute)', fontSize: 14, maxWidth: '62ch' }}>
            Você entra no seu banco por uma janela segura da Pluggy e autoriza só a leitura. O GRILLATO OS nunca vê sua senha.
            Saldos e extrato passam a ser atualizados sozinhos todo dia às 6h15.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={conectar} disabled={ocupado || demo}>{conectado ? 'Conectar outro banco' : 'Conectar banco'}</button>
          {conectado && <button className="btn ghost" onClick={() => sincronizar()} disabled={ocupado || demo}>Atualizar agora</button>}
        </div>
      </div>
      {demo && <Notice tone="info">No modo demonstração a conexão fica desligada. Entre com sua conta para conectar o banco.</Notice>}
      {estado && <Notice tone={estado.tipo === 'erro' ? 'red' : estado.tipo === 'ok' ? 'ok' : 'info'}>{estado.texto}</Notice>}
    </div>
  )
}
