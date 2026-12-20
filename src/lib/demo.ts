// Modo demonstração: mostra o sistema com dados de exemplo, sem login.
// Ativa com ?demo na URL (ex.: .../ofc-grillato/?demo#/). Os dados de exemplo
// ficam em src/modules/<área>/demo.ts e SEMPRE aparecem marcados na tela.
const KEY = 'gos-demo'

export function isDemo(): boolean {
  try {
    if (new URLSearchParams(location.search).has('demo')) sessionStorage.setItem(KEY, '1')
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
export function exitDemo() {
  try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
  location.href = location.pathname
}
