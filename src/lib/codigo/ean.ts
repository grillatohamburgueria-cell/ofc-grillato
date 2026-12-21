// Códigos de barras: limpeza, dígito verificador (EAN-8, UPC-A, EAN-13, GTIN-14)
// e equivalências (um UPC-A de 12 dígitos é o mesmo produto que o EAN-13 com 0 na frente).

/** Tira espaços, quebras e caracteres de controle que alguns leitores mandam junto. */
export function normalizarCodigo(bruto: string): string {
  // eslint-disable-next-line no-control-regex
  return bruto.replace(/[\u0000-\u001f\u007f\s]+/g, '').trim()
}

/** Tamanhos de código numérico com dígito verificador GS1. */
const TAMANHOS_GTIN = new Set([8, 12, 13, 14])

export const soDigitos = (c: string) => /^\d+$/.test(c)

/** O código tem formato de EAN/UPC/GTIN (só números, 8, 12, 13 ou 14 dígitos)? */
export const pareceGtin = (c: string) => soDigitos(c) && TAMANHOS_GTIN.has(c.length)

/** Dígito verificador GS1 para os dígitos SEM o verificador. */
export function digitoVerificador(semDigito: string): number {
  let soma = 0
  // Da direita para a esquerda: peso 3, 1, 3, 1...
  for (let i = semDigito.length - 1, p = 3; i >= 0; i--, p = p === 3 ? 1 : 3) soma += Number(semDigito[i]) * p
  return (10 - (soma % 10)) % 10
}

/** true se for EAN-8, UPC-A, EAN-13 ou GTIN-14 com dígito verificador certo. */
export function gtinValido(c: string): boolean {
  if (!pareceGtin(c)) return false
  return digitoVerificador(c.slice(0, -1)) === Number(c[c.length - 1])
}

/** Completa um código com o dígito verificador (usado para inventar códigos de exemplo). */
export const comDigito = (semDigito: string) => `${semDigito}${digitoVerificador(semDigito)}`

/** Formas equivalentes do mesmo código, para achar no cadastro (ex.: UPC-A ↔ EAN-13 com 0). */
export function variantes(c: string): string[] {
  const v = [c]
  if (soDigitos(c)) {
    if (c.length === 12) v.push(`0${c}`)
    if (c.length === 13 && c.startsWith('0')) v.push(c.slice(1))
    if (c.length === 14 && c.startsWith('0')) v.push(c.slice(1))
  }
  return v
}

/** Tipo para gravar em insumo_codigos.tipo ('ean' ou 'interno'). */
export const tipoDoCodigo = (c: string): 'ean' | 'interno' => (gtinValido(c) ? 'ean' : 'interno')

export const TAMANHO_MAX = 120
