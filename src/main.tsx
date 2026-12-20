import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
// Fontes servidas pelo próprio site (sem Google Fonts: não entrega o IP de quem usa a terceiros).
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter-tight/latin-600.css'
import '@fontsource/inter-tight/latin-700.css'
import './ui/styles.css'
import './ui/acabamento.css'

const raiz = document.getElementById('root')!

// Proteção contra "clickjacking": o sistema não abre dentro de moldura (iframe) de outro site.
// (O GitHub Pages não permite o cabeçalho frame-ancestors, por isso a checagem é aqui.)
let emMoldura = true
try { emMoldura = window.top !== window.self } catch { /* acesso negado = está em moldura */ }

if (emMoldura) {
  raiz.textContent = ''
  const p = document.createElement('p')
  p.style.cssText = 'font-family:system-ui,sans-serif;padding:24px'
  const a = document.createElement('a')
  a.href = location.href
  a.target = '_top'
  a.rel = 'noopener noreferrer'
  a.textContent = 'Abrir o GRILLATO OS em uma janela própria'
  p.append('Por segurança, o GRILLATO OS não abre dentro de outro site. ', a)
  raiz.append(p)
} else {
  createRoot(raiz).render(<StrictMode><App /></StrictMode>)
}
