// Monta a Content-Security-Policy do site. O GitHub Pages não deixa configurar
// cabeçalhos, então ela vai numa <meta http-equiv> inserida no index.html só no
// build (o servidor de desenvolvimento do Vite precisa de scripts inline).
// Usado por vite.config.ts; testado em csp.test.ts.

export type OpcoesCsp = { supabaseUrl: string; captcha?: 'turnstile' | 'hcaptcha' | null }

const HOSTS_CAPTCHA = {
  turnstile: { script: ['https://challenges.cloudflare.com'], frame: ['https://challenges.cloudflare.com'], style: [], connect: [] },
  hcaptcha: {
    script: ['https://hcaptcha.com', 'https://*.hcaptcha.com'],
    frame: ['https://hcaptcha.com', 'https://*.hcaptcha.com'],
    style: ['https://hcaptcha.com', 'https://*.hcaptcha.com'],
    connect: ['https://hcaptcha.com', 'https://*.hcaptcha.com'],
  },
} as const

export function montarCsp({ supabaseUrl, captcha }: OpcoesCsp): string {
  const supa = new URL(supabaseUrl)
  const c = captcha ? HOSTS_CAPTCHA[captcha] : { script: [], frame: [], style: [], connect: [] }
  const diretivas: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...c.script],
    // 'unsafe-inline' só para estilos: a janela da Pluggy (Open Finance) injeta <style>.
    // Estilo não executa código; scripts continuam sem inline.
    'style-src': ["'self'", "'unsafe-inline'", ...c.style],
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:'],
    // Supabase (dados, login, funções e tempo real) e API da Pluggy.
    'connect-src': ["'self'", supa.origin, `wss://${supa.host}`, 'https://api.pluggy.ai', ...c.connect],
    // Janela segura da Pluggy para conectar o banco.
    'frame-src': ['https://connect.pluggy.ai', ...c.frame],
    // Leitor de PDF (pdfjs) roda num worker servido pelo próprio site.
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'manifest-src': ["'self'"],
  }
  return [...Object.entries(diretivas).map(([k, v]) => `${k} ${v.join(' ')}`), 'upgrade-insecure-requests'].join('; ')
}
