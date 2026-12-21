// Leitura pela câmera do celular.
// - Android/Chrome: usa o leitor nativo do navegador (BarcodeDetector), sem baixar nada.
// - iPhone/Safari e outros: carrega a biblioteca ZXing (@zxing/library) só na hora
//   (import dinâmico: não pesa no carregamento do site).
// getUserMedia só funciona em https (o GitHub Pages é) ou em localhost.

export type Decodificador = { nome: 'nativo' | 'zxing'; ler(video: HTMLVideoElement): Promise<string | null> }

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code']

type BarcodeDetectorCtor = {
  new (o: { formats: string[] }): { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
  getSupportedFormats?: () => Promise<string[]>
}

async function nativo(): Promise<Decodificador | null> {
  const BD = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
  if (!BD) return null
  try {
    const suportados = (await BD.getSupportedFormats?.()) ?? FORMATOS
    const formats = FORMATOS.filter((f) => suportados.includes(f))
    // Sem os formatos de produto, prefere a biblioteca.
    if (!formats.includes('ean_13')) return null
    const det = new BD({ formats })
    return {
      nome: 'nativo',
      async ler(video) {
        if (video.readyState < 2) return null
        const r = await det.detect(video)
        return r.find((x) => x.rawValue)?.rawValue ?? null
      },
    }
  } catch {
    return null
  }
}

async function zxing(): Promise<Decodificador> {
  const Z = await import('@zxing/library')
  const hints = new Map<unknown, unknown>([
    [Z.DecodeHintType.POSSIBLE_FORMATS, [
      Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E,
      Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.ITF, Z.BarcodeFormat.QR_CODE,
    ]],
    [Z.DecodeHintType.TRY_HARDER, true],
  ])
  const leitor = new Z.MultiFormatReader()
  leitor.setHints(hints as Map<never, never>)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return {
    nome: 'zxing',
    async ler(video) {
      if (!ctx || video.readyState < 2 || !video.videoWidth) return null
      // Reduz o quadro para no máximo 960 px de largura: lê bem e não trava o celular.
      const esc = Math.min(1, 960 / video.videoWidth)
      const w = Math.round(video.videoWidth * esc)
      const h = Math.round(video.videoHeight * esc)
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      ctx.drawImage(video, 0, 0, w, h)
      const { data } = ctx.getImageData(0, 0, w, h)
      // RGBA → tons de cinza (luminância), o que o ZXing espera.
      const lum = new Uint8ClampedArray(w * h)
      for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
      try {
        const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, w, h)))
        return leitor.decodeWithState(bmp).getText()
      } catch {
        return null // nada no quadro (NotFound/Checksum/Format): tenta no próximo
      } finally {
        leitor.reset()
      }
    },
  }
}

export async function criarDecodificador(): Promise<Decodificador> {
  return (await nativo()) ?? (await zxing())
}

/** Mensagem em português para os erros de câmera. */
export function erroCamera(e: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'A câmera só funciona com o site em endereço seguro (https).'
  const nome = e instanceof DOMException || e instanceof Error ? e.name : ''
  switch (nome) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'O celular não deixou o site usar a câmera. Toque no cadeado (ou “aA”) ao lado do endereço e permita a Câmera. No iPhone: Ajustes → Safari → Câmera → Permitir. Depois tente de novo.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhuma câmera encontrada neste aparelho.'
    case 'NotReadableError':
    case 'AbortError':
      return 'A câmera está sendo usada por outro app (ou travou). Feche o outro app e tente de novo.'
    case 'SemSuporte':
      return 'Este navegador não deixa usar a câmera. Use o Chrome (Android) ou o Safari (iPhone) atualizados, ou um leitor USB/Bluetooth.'
    default:
      return `Não deu para abrir a câmera${e instanceof Error && e.message ? ` (${e.message})` : ''}.`
  }
}

export async function abrirCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    const e = new Error('sem getUserMedia'); e.name = window.isSecureContext ? 'SemSuporte' : 'SecurityError'; throw e
  }
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  })
}

export function temLanterna(stream: MediaStream | null): boolean {
  const t = stream?.getVideoTracks()[0]
  try { return !!(t?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch } catch { return false }
}

export async function lanterna(stream: MediaStream, ligar: boolean): Promise<void> {
  const t = stream.getVideoTracks()[0]
  await t.applyConstraints({ advanced: [{ torch: ligar } as MediaTrackConstraintSet] })
}

/** Bipe curto + vibração ao ler. */
export function avisarLeitura(ok = true) {
  try { navigator.vibrate?.(ok ? 80 : [60, 60, 60]) } catch { /* sem vibração */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = ok ? 1800 : 300
    g.gain.value = 0.06
    osc.connect(g).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (ok ? 0.09 : 0.25))
    osc.onended = () => { void ctx.close() }
  } catch { /* sem som */ }
}
