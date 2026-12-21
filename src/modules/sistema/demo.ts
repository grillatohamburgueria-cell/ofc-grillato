// Dados de EXEMPLO (modo demonstração). Nada aqui é real.
import type { Aparelho, Copia } from './api'

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

export const DEMO_APARELHOS = (): Aparelho[] => [
  { id: 'demo-ap-1', endpoint: 'https://push.exemplo/demo-1', aparelho: 'iPhone do dono', prefs: {}, created_at: horasAtras(24 * 12), last_ok: horasAtras(2), ultimo_erro: null },
  { id: 'demo-ap-2', endpoint: 'https://push.exemplo/demo-2', aparelho: 'Tablet da cozinha', prefs: { boletos: false, caixa: false, boleto_novo: false, documentos: false, estoque: false }, created_at: horasAtras(24 * 30), last_ok: horasAtras(26), ultimo_erro: null },
]

/** Últimos 8 domingos às 04:20, como a rotina faria. */
export const DEMO_COPIAS = (): Copia[] => {
  const d = new Date()
  d.setDate(d.getDate() - d.getDay())
  return Array.from({ length: 8 }, (_, i) => {
    const x = new Date(d)
    x.setDate(d.getDate() - i * 7)
    const ymd = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
    return {
      nome: `copia-${ymd}-0420.json.gz`,
      data: `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)} 04:20`,
      manual: false,
      bytes: Math.round((900 - i * 35) * 1024),
      criado_em: `${ymd}T07:20:00Z`,
    }
  })
}
