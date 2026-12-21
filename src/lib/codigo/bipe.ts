// Detector de leitor de código de barras "de teclado" (USB ou Bluetooth).
//
// Esses leitores "digitam" o código muito rápido (5 a 40 ms entre teclas) e
// apertam Enter (alguns, Tab) no fim. Uma pessoa digitando leva 80 ms ou mais
// entre teclas. O detector só olha o tempo entre teclas: não depende de onde
// está o cursor.
//
// Como a primeira tecla de uma rajada ainda não dá para saber se é leitor, ela
// passa normalmente (pode cair num campo de texto). Da segunda em diante, se
// vierem rápidas, são seguradas (não digitam). No fim:
// - virou leitura: quem usa remove a primeira tecla do campo (`primeira`);
// - não virou (era gente digitando rápido): as teclas seguradas são devolvidas
//   (`devolver`) para o campo, na ordem.
//
// Função pura (o tempo vem de fora) para dar para testar.

export type OpcoesBipe = {
  /** Maior intervalo (ms) entre teclas de uma mesma leitura. */
  intervaloMax?: number
  /** Menor quantidade de caracteres para contar como leitura. */
  tamanhoMin?: number
}

export type AcaoBipe =
  /** Deixa a tecla seguir. Se `devolver`, digite isso ANTES (teclas seguradas que não eram leitura). */
  | { tipo: 'deixar'; devolver?: string }
  /** Segura a tecla (preventDefault): faz parte de uma rajada rápida. */
  | { tipo: 'segurar' }
  /** Leitura completa. `primeira` foi digitada normalmente e deve ser apagada do campo, se caiu num. */
  | { tipo: 'leitura'; codigo: string; primeira: string }

export type DetectorBipe = {
  tecla(tecla: string, t: number): AcaoBipe
  /** Chame de tempos em tempos: se a rajada acabou sem Enter, devolve o que foi segurado. */
  expirar(t: number): string | null
  limpar(): void
}

export const BIPE_PADRAO = { intervaloMax: 50, tamanhoMin: 4 }

export function criarDetectorBipe(op: OpcoesBipe = {}): DetectorBipe {
  const intervaloMax = op.intervaloMax ?? BIPE_PADRAO.intervaloMax
  const tamanhoMin = op.tamanhoMin ?? BIPE_PADRAO.tamanhoMin
  let buf = ''
  let segurado = ''
  let ultimo = -Infinity

  const reiniciar = () => { buf = ''; segurado = ''; ultimo = -Infinity }

  return {
    tecla(tecla, t) {
      const rapido = buf !== '' && t - ultimo <= intervaloMax
      const fim = tecla === 'Enter' || tecla === 'Tab'
      if (fim) {
        // O Enter pode vir um pouco depois (alguns leitores Bluetooth), mas tudo antes tem que ter sido rápido.
        const enterNaHora = buf !== '' && t - ultimo <= intervaloMax * 3
        if (enterNaHora && buf.length >= tamanhoMin && segurado.length === buf.length - 1) {
          const acao: AcaoBipe = { tipo: 'leitura', codigo: buf, primeira: buf[0] }
          reiniciar()
          return acao
        }
        const devolver = segurado
        reiniciar()
        return devolver ? { tipo: 'deixar', devolver } : { tipo: 'deixar' }
      }
      if (tecla.length !== 1) {
        // Seta, Backspace, Shift etc.: não é leitor. Shift sozinho é ignorado (leitor manda maiúsculas).
        if (tecla === 'Shift') return { tipo: 'deixar' }
        const devolver = segurado
        reiniciar()
        return devolver ? { tipo: 'deixar', devolver } : { tipo: 'deixar' }
      }
      if (rapido) {
        buf += tecla
        segurado += tecla
        ultimo = t
        return { tipo: 'segurar' }
      }
      // Começa uma rajada nova. Se a anterior tinha teclas seguradas, devolve antes.
      const devolver = segurado
      buf = tecla
      segurado = ''
      ultimo = t
      return devolver ? { tipo: 'deixar', devolver } : { tipo: 'deixar' }
    },
    expirar(t) {
      // Espera um pouco mais que o intervalo: o Enter de alguns leitores Bluetooth demora.
      if (buf === '' || t - ultimo <= intervaloMax * 3) return null
      const devolver = segurado
      reiniciar()
      return devolver || null
    },
    limpar: reiniciar,
  }
}

/** Filtro de leitura repetida: o mesmo código dentro da janela é ignorado. */
export function criarFiltroRepeticao(janelaMs = 1500) {
  let ultimoCodigo = ''
  let ultimoT = -Infinity
  return (codigo: string, t: number): boolean => {
    if (codigo === ultimoCodigo && t - ultimoT < janelaMs) return false
    ultimoCodigo = codigo
    ultimoT = t
    return true
  }
}
