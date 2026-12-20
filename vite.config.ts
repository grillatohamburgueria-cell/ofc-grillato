import { defineConfig } from 'vitest/config'
import { loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { montarCsp } from './src/lib/csp'
import { CAPTCHA, SUPABASE_URL_PADRAO } from './src/lib/seguranca.config'

/**
 * Coloca a política de segurança (CSP) no index.html gerado pelo build.
 * Só no build: o servidor de desenvolvimento usa scripts inline e websocket próprios.
 */
function politicaDeSeguranca(supabaseUrl: string): Plugin {
  const csp = montarCsp({ supabaseUrl, captcha: CAPTCHA.siteKey.trim() ? CAPTCHA.provedor : null })
  return {
    name: 'grillato-csp',
    apply: 'build',
    // Logo depois do <meta charset>, antes de qualquer script ou estilo.
    transformIndexHtml(html) {
      const meta = `<meta http-equiv="Content-Security-Policy" content="${csp.replace(/"/g, '&quot;')}" />`
      if (!html.includes('<meta charset="utf-8" />')) throw new Error('index.html sem <meta charset="utf-8" />: a CSP não foi inserida')
      return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    ${meta}`)
    },
  }
}

// O site é servido em https://grillatohamburgueria-cell.github.io/ofc-grillato/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  return {
    base: '/ofc-grillato/',
    plugins: [react(), politicaDeSeguranca(env.VITE_SUPABASE_URL || SUPABASE_URL_PADRAO)],
    // Sem mapas de código-fonte publicados.
    build: { outDir: 'dist', chunkSizeWarningLimit: 1500, sourcemap: false },
    test: { environment: 'node', passWithNoTests: true, exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] },
  }
})
