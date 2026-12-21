// Gera os ícones do app instalável (PWA) sem dependências: um hambúrguer branco sobre o vermelho da marca.
// Uso: node scripts/gerar-icones.mjs   → grava em public/icons/
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const VERMELHO = [0xe8, 0x25, 0x1a]
const BRANCO = [0xff, 0xff, 0xff]

// CRC32 para os blocos do PNG
const TABELA = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = TABELA[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function bloco(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii')
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])))
  return Buffer.concat([len, t, dados, crc])
}
function png(tamanho, pixel) {
  const linhas = Buffer.alloc((tamanho * 3 + 1) * tamanho)
  for (let y = 0; y < tamanho; y++) {
    linhas[y * (tamanho * 3 + 1)] = 0
    for (let x = 0; x < tamanho; x++) {
      const [r, g, b] = pixel(x, y)
      const o = y * (tamanho * 3 + 1) + 1 + x * 3
      linhas[o] = r; linhas[o + 1] = g; linhas[o + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(tamanho, 0); ihdr.writeUInt32BE(tamanho, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas, { level: 9 })), bloco('IEND', Buffer.alloc(0))])
}

function retArred(u, v, x0, x1, y0, y1, raio) {
  const cx = Math.min(Math.max(u, x0 + raio), x1 - raio)
  const cy = Math.min(Math.max(v, y0 + raio), y1 - raio)
  return u >= x0 && u <= x1 && v >= y0 && v <= y1 && Math.hypot(u - cx, v - cy) <= raio
}

/** O ponto (u, v) em -0,5..0,5 (v para cima) faz parte do hambúrguer? escala = tamanho do desenho. */
function dentroDoDesenho(u0, v0, escala) {
  const u = u0 / escala, v = v0 / escala
  const pao = v >= 0.06 && (u / 0.31) ** 2 + ((v - 0.06) / 0.23) ** 2 <= 1      // pão de cima
  const carne = retArred(u, v, -0.34, 0.34, -0.07, 0.02, 0.045)                 // carne
  const base = retArred(u, v, -0.31, 0.31, -0.25, -0.12, 0.05)                  // pão de baixo
  return pao || carne || base
}

function icone(tamanho, escala) {
  const S = 4 // supersampling 4x4 para bordas suaves
  return png(tamanho, (x, y) => {
    let n = 0
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const u = (x + (i + 0.5) / S) / tamanho - 0.5
      const v = 0.5 - (y + (j + 0.5) / S) / tamanho
      if (dentroDoDesenho(u, v, escala)) n++
    }
    const a = n / (S * S)
    return VERMELHO.map((c, k) => Math.round(c * (1 - a) + BRANCO[k] * a))
  })
}

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', icone(192, 1.25))
writeFileSync('public/icons/icon-512.png', icone(512, 1.25))
writeFileSync('public/icons/icon-maskable-512.png', icone(512, 0.95)) // área segura do Android (círculo de 80%)
writeFileSync('public/icons/apple-touch-icon.png', icone(180, 1.2))
console.log('Ícones gravados em public/icons/')
