import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { tamanho } from './aparelho'
import * as api from './api'

export default function Copias() {
  const { demo, role } = useAuth()
  const gestor = role !== 'operador'
  const lista = useAsync(() => (gestor ? api.listarCopias() : Promise.resolve([])), [gestor])
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red' | 'info'; texto: string }>()

  async function baixar(nome: string) {
    setBusy(nome)
    setMsg(undefined)
    try {
      const url = await api.linkDownload(nome)
      // Link assinado de 5 minutos, gerado no servidor só para gestores.
      const a = document.createElement('a')
      a.href = url
      a.download = nome
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  async function agora() {
    if (!confirm('Fazer uma cópia agora? Leva até 1 minuto. São permitidas 2 por dia.')) return
    setBusy('agora')
    setMsg(undefined)
    try {
      const r = await api.copiaAgora()
      setMsg({ tom: 'ok', texto: `Cópia feita: ${r.linhas.toLocaleString('pt-BR')} registros, ${tamanho(r.bytes)}.` })
      lista.reload()
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  if (!gestor) {
    return (
      <div className="si">
        <PageHead title="Cópias de segurança" />
        <Notice tone="info">Só gestores veem e baixam as cópias de segurança.</Notice>
      </div>
    )
  }

  const copias = lista.data ?? []
  return (
    <div className="si">
      <PageHead
        title="Cópias de segurança"
        sub="Todo domingo às 4h20 o sistema guarda uma cópia dos dados do negócio. Ficam as últimas 8 semanas."
        actions={<button className="btn ghost" disabled={!!busy || demo} onClick={agora}>{busy === 'agora' ? 'Fazendo cópia…' : 'Fazer cópia agora'}</button>}
      />
      {demo && <Notice tone="info">Modo demonstração: a lista abaixo é um exemplo e não há arquivo para baixar.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}

      <Card title="Cópias guardadas">
        {lista.loading && !lista.data ? <Loading /> : lista.error ? <ErrorBox error={lista.error} /> : copias.length === 0 ? (
          <Empty>Nenhuma cópia ainda. A primeira é feita no próximo domingo às 4h20, ou toque em “Fazer cópia agora”.</Empty>
        ) : (
          <div className="scroll">
            <table>
              <thead><tr><th>Data</th><th className="r">Tamanho</th><th></th></tr></thead>
              <tbody>
                {copias.map((c) => (
                  <tr key={c.nome}>
                    <td><div>{c.data ?? c.nome}</div>{c.manual ? <Badge tone="blue">Manual</Badge> : <Badge>Semanal</Badge>}</td>
                    <td className="r">{tamanho(c.bytes)}</td>
                    <td className="r"><button className="btn ghost si-baixar" disabled={!!busy || demo} onClick={() => baixar(c.nome)}>{busy === c.nome ? 'Gerando link…' : 'Baixar'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Source>Supabase Storage, pasta privada “backups” (função backup-semanal). Download por link que vale 5 minutos.</Source>
      </Card>

      <Card title="O que esta cópia protege (e o que não protege)">
        <ul className="si-texto">
          <li><b>Protege</b> contra exclusão ou alteração por engano: dá para recuperar como os dados estavam no domingo.</li>
          <li><b>Não protege</b> contra perder o próprio projeto do Supabase (conta bloqueada, projeto apagado): a cópia fica guardada no mesmo projeto.</li>
          <li><b>Recomendação:</b> uma vez por mês, toque em <b>Baixar</b> na cópia mais nova e guarde o arquivo em outro lugar (Google Drive, pendrive ou e-mail para você mesmo).</li>
          <li>O arquivo (.json.gz) traz todas as tabelas do negócio: vendas, contas, estoque, fichas, equipe, sanitária. Ficam de fora os avisos brutos das integrações (iFood/Anota AI, notas, Foody), o chat de suporte, senhas e tokens.</li>
          <li>Os usuários e senhas de login não entram na cópia. Para restaurar dados, peça ajuda técnica: a cópia não volta sozinha para o sistema.</li>
        </ul>
      </Card>
    </div>
  )
}
