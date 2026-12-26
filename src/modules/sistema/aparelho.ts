// Regras puras sobre o aparelho (testadas em aparelho.test.ts): nome amigável, se é iPhone,
// se o app está instalado na Tela de Início e o que a pessoa precisa fazer para ativar os alertas.

export type InfoAparelho = {
  ua: string
  toques: number            // navigator.maxTouchPoints
  instalado: boolean        // aberto pelo ícone da Tela de Início (display-mode standalone)
  temPush: boolean          // serviceWorker + PushManager + Notification existem
  permissao: 'default' | 'granted' | 'denied' | null
}

export const ehIOS = (i: Pick<InfoAparelho, 'ua' | 'toques'>) =>
  /iPhone|iPad|iPod/.test(i.ua) || (/Macintosh/.test(i.ua) && i.toques > 1) // iPad "modo computador"

/** Versão do iOS ([16, 4]) ou null. */
export function versaoIOS(ua: string): [number, number] | null {
  const m = ua.match(/OS (\d+)[_.](\d+)/) ?? ua.match(/Version\/(\d+)\.(\d+).*Mobile/)
  return m ? [Number(m[1]), Number(m[2])] : null
}

export type Situacao =
  | 'ios_antigo'      // iPhone com iOS abaixo de 16.4: não recebe alertas de site
  | 'ios_instalar'    // iPhone: precisa "Adicionar à Tela de Início" e abrir pelo ícone
  | 'sem_suporte'     // navegador sem Web Push
  | 'bloqueado'       // a pessoa negou a permissão de notificações
  | 'pode'            // pode ativar

export function situacao(i: InfoAparelho): Situacao {
  if (ehIOS(i)) {
    const v = versaoIOS(i.ua)
    if (v && (v[0] < 16 || (v[0] === 16 && v[1] < 4))) return 'ios_antigo'
    if (!i.instalado) return 'ios_instalar'
  }
  if (!i.temPush) return 'sem_suporte'
  if (i.permissao === 'denied') return 'bloqueado'
  return 'pode'
}

/** Nome sugerido para a lista de aparelhos: "iPhone", "Android · Chrome", "Windows · Edge"... */
export function nomeDoAparelho(ua: string, toques = 0): string {
  let sistema = 'Computador'
  if (/iPhone/.test(ua)) sistema = 'iPhone'
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && toques > 1)) sistema = 'iPad'
  else if (/Android/.test(ua)) sistema = /Mobile/.test(ua) ? 'Android' : 'Tablet Android'
  else if (/Windows/.test(ua)) sistema = 'Windows'
  else if (/Macintosh|Mac OS X/.test(ua)) sistema = 'Mac'
  else if (/Linux/.test(ua)) sistema = 'Linux'
  if (sistema === 'iPhone' || sistema === 'iPad') return sistema
  let nav = ''
  if (/Edg\//.test(ua)) nav = 'Edge'
  else if (/SamsungBrowser/.test(ua)) nav = 'Samsung Internet'
  else if (/Firefox\//.test(ua)) nav = 'Firefox'
  else if (/OPR\//.test(ua)) nav = 'Opera'
  else if (/Chrome\//.test(ua)) nav = 'Chrome'
  else if (/Safari\//.test(ua)) nav = 'Safari'
  return nav ? `${sistema} · ${nav}` : sistema
}

// ───────────── Tipos de alerta (mesmos de supabase/functions/alertas/regras.ts) ─────────────

export type TipoAlerta = 'boletos' | 'boleto_novo' | 'caixa' | 'temperatura' | 'limpeza' | 'documentos' | 'estoque' | 'ifood'
export type Prefs = Partial<Record<TipoAlerta, boolean>>

export const OPCOES: { tipo: TipoAlerta; nome: string; quando: string; cozinha: boolean }[] = [
  { tipo: 'temperatura', nome: 'Temperatura', quando: 'Geladeira ou freezer fora da faixa, ou leitura atrasada. Conferido de hora em hora, das 10h às 23h.', cozinha: true },
  { tipo: 'limpeza', nome: 'Limpeza', quando: 'Tarefa de limpeza atrasada (e as do dia, às 18h10).', cozinha: true },
  { tipo: 'boletos', nome: 'Contas a pagar', quando: 'Contas que vencem hoje ou amanhã e contas atrasadas. Às 8h10 e 18h10.', cozinha: false },
  { tipo: 'boleto_novo', nome: 'Boleto novo no CNPJ', quando: 'Boleto que chegou hoje pelo DDA (e-mail do banco).', cozinha: false },
  { tipo: 'caixa', nome: 'Caixa dos próximos 7 dias', quando: 'Quando o saldo das contas menos as contas a pagar pode ficar negativo.', cozinha: false },
  { tipo: 'documentos', nome: 'Documentos vencendo', quando: 'Alvará, licença, dedetização, ASO… em 30, 15, 7, 3 e 1 dia antes.', cozinha: false },
  { tipo: 'estoque', nome: 'Contagem de estoque', quando: 'Mais de 8 dias sem finalizar uma contagem.', cozinha: false },
  { tipo: 'ifood', nome: 'Relatório do iFood', quando: 'Do dia 1 ao 7 de cada mês, se o relatório do mês anterior ainda não foi enviado.', cozinha: false },
]

/** Opções que esta pessoa pode ligar (operador só recebe os da cozinha). */
export const opcoesDoPapel = (papel: string | null) => OPCOES.filter((o) => o.cozinha || papel !== 'operador')

/** Ligado, a não ser que a pessoa tenha desligado. */
export const ligado = (prefs: Prefs | null | undefined, t: TipoAlerta) => (prefs ?? {})[t] !== false

/** "há 3 min", "há 2 h", "há 5 dias", "nunca". */
export function haQuanto(iso: string | null, agora = Date.now()): string {
  if (!iso) return 'nunca'
  const min = Math.max(0, Math.round((agora - Date.parse(iso)) / 60_000))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.round(h / 24)
  return `há ${d} dia${d === 1 ? '' : 's'}`
}

/** "1,2 MB", "830 KB". */
export function tamanho(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
