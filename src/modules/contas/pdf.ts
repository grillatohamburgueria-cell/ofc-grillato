// Extrai o texto de um PDF no próprio navegador (pdfjs-dist, carregado só quando precisa).

export async function textoDoPdf(arquivo: File, maxPaginas = 5): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  const doc = await tarefa.promise
  const partes: string[] = []
  try {
    for (let i = 1; i <= Math.min(doc.numPages, maxPaginas); i++) {
      const pagina = await doc.getPage(i)
      const conteudo = await pagina.getTextContent()
      for (const item of conteudo.items) {
        if ('str' in item) partes.push(item.str + (item.hasEOL ? '\n' : ' '))
      }
      partes.push('\n')
    }
  } finally {
    void tarefa.destroy()
  }
  return partes.join('')
}

/** Arquivo → base64 (sem o prefixo data:). Imagens grandes são reduzidas para no máximo 1800 px e viram JPEG. */
export async function arquivoParaBase64(arquivo: File): Promise<{ base64: string; mime: string }> {
  if (arquivo.type.startsWith('image/')) {
    try {
      const bmp = await createImageBitmap(arquivo)
      const escala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bmp.width * escala)
      canvas.height = Math.round(bmp.height * escala)
      canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/jpeg', 0.88)
      return { base64: url.slice(url.indexOf(',') + 1), mime: 'image/jpeg' }
    } catch {
      /* formato que o navegador não desenha (ex.: HEIC): envia o original */
    }
  }
  const buf = new Uint8Array(await arquivo.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { base64: btoa(bin), mime: arquivo.type || 'application/octet-stream' }
}
