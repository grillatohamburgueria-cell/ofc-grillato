// Tela cheia com a câmera traseira lendo código de barras. Fecha sozinha ao ler.
// Carregada só quando o usuário toca em "Ler com a câmera" (React.lazy).
import { useEffect, useRef, useState } from 'react'
import { abrirCamera, avisarLeitura, criarDecodificador, erroCamera, lanterna, temLanterna } from './camera'

export default function Camera({ aoLer, fechar }: { aoLer: (codigo: string) => void; fechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [erro, setErro] = useState<string>()
  const [luz, setLuz] = useState(false)
  const [estado, setEstado] = useState<'abrindo' | 'lendo'>('abrindo')
  const cb = useRef(aoLer)
  cb.current = aoLer

  useEffect(() => {
    let vivo = true
    let s: MediaStream | null = null
    let timer = 0
    ;(async () => {
      try {
        const [st, dec] = await Promise.all([abrirCamera(), criarDecodificador()])
        s = st
        if (!vivo) { st.getTracks().forEach((t) => t.stop()); return }
        setStream(st)
        const v = video.current!
        v.srcObject = st
        await v.play().catch(() => undefined)
        setEstado('lendo')
        const passo = async () => {
          if (!vivo) return
          let txt: string | null = null
          try { txt = await dec.ler(v) } catch { txt = null }
          if (!vivo) return
          if (txt) { avisarLeitura(); vivo = false; cb.current(txt); return }
          timer = window.setTimeout(passo, dec.nome === 'nativo' ? 120 : 60)
        }
        void passo()
      } catch (e) {
        if (vivo) setErro(erroCamera(e))
      }
    })()
    return () => {
      vivo = false
      window.clearTimeout(timer)
      s?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  // Esc fecha; trava a rolagem da página por trás.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar() }
    document.addEventListener('keydown', k)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = antes }
  }, [fechar])

  const trocarLuz = async () => {
    if (!stream) return
    try { await lanterna(stream, !luz); setLuz(!luz) } catch { setErro('Não deu para ligar a lanterna neste aparelho.') }
  }

  return (
    <div className="cod-camera" role="dialog" aria-modal="true" aria-label="Ler código com a câmera">
      <video ref={video} playsInline muted autoPlay />
      <div className="cod-mira" aria-hidden="true"><span /></div>
      <div className="cod-camera-topo">
        <span>{erro ? 'Câmera' : estado === 'abrindo' ? 'Abrindo a câmera…' : 'Aponte para o código de barras'}</span>
        <button className="btn ghost" onClick={fechar}>Fechar</button>
      </div>
      {erro ? (
        <div className="cod-camera-erro" role="alert">
          <p>{erro}</p>
          <button className="btn" onClick={fechar}>Voltar</button>
        </div>
      ) : (
        <div className="cod-camera-base">
          <span>Segure parado, a um palmo de distância, com boa luz.</span>
          {temLanterna(stream) && <button className="btn ghost" onClick={trocarLuz} aria-pressed={luz}>{luz ? 'Desligar lanterna' : 'Ligar lanterna'}</button>}
        </div>
      )}
    </div>
  )
}
