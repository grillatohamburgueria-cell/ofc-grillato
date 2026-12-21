// Escuta o leitor de código de barras "de teclado" (USB/Bluetooth) em qualquer
// lugar da tela enquanto `ativo`. Ver bipe.ts para a regra de tempo.
import { useEffect, useRef } from 'react'
import { criarDetectorBipe } from './bipe'

const editavel = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  !!el && ((el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'date', 'color'].includes(el.type)) || el instanceof HTMLTextAreaElement)

/** Digita texto no campo com foco como se fosse o usuário (o React percebe a mudança). */
function digitar(el: Element | null, texto: string) {
  if (!editavel(el) || !texto) return
  el.focus()
  if (document.execCommand?.('insertText', false, texto)) return
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  const ini = el.selectionStart ?? el.value.length
  const fim = el.selectionEnd ?? ini
  set?.call(el, el.value.slice(0, ini) + texto + el.value.slice(fim))
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Apaga do campo a primeira tecla do código, que passou antes de sabermos que era leitor. */
function apagarAnterior(el: Element | null, ch: string) {
  if (!editavel(el)) return
  let pos: number | null = null
  try { pos = el.selectionStart } catch { pos = null }
  if (pos == null || pos < 1 || el.value[pos - 1] !== ch) return
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  set?.call(el, el.value.slice(0, pos - 1) + el.value.slice(pos))
  try { el.setSelectionRange(pos - 1, pos - 1) } catch { /* campo sem seleção */ }
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

export function useLeitorTeclado(ativo: boolean, aoLer: (codigo: string) => void) {
  const cb = useRef(aoLer)
  cb.current = aoLer

  useEffect(() => {
    if (!ativo) return
    const det = criarDetectorBipe()
    // Campo onde as teclas cairiam (para devolver/apagar no lugar certo).
    let alvo: Element | null = null

    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) { det.limpar(); return }
      const a = det.tecla(e.key, e.timeStamp || performance.now())
      if (a.tipo === 'deixar') {
        if (a.devolver) digitar(alvo, a.devolver)
        alvo = document.activeElement
        return
      }
      e.preventDefault()
      e.stopPropagation()
      if (a.tipo === 'leitura') {
        apagarAnterior(alvo, a.primeira)
        alvo = null
        cb.current(a.codigo)
      }
    }
    const relogio = window.setInterval(() => {
      const devolver = det.expirar(performance.now())
      if (devolver) digitar(alvo, devolver)
    }, 60)
    document.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('keydown', tecla, true); window.clearInterval(relogio) }
  }, [ativo])
}
