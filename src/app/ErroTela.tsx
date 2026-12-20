import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * Se uma tela quebrar, mostra um aviso simples em vez de página em branco.
 * Não mostra detalhes técnicos nem dados na tela.
 */
export default class ErroTela extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false }
  static getDerivedStateFromError() { return { quebrou: true } }
  componentDidCatch(_erro: Error, _info: ErrorInfo) { /* sem log: a mensagem pode conter dados */ }
  render() {
    if (!this.state.quebrou) return this.props.children
    return (
      <div className="card" role="alert" style={{ maxWidth: 520, margin: '40px auto', display: 'grid', gap: 12 }}>
        <h3>Algo deu errado nesta tela</h3>
        <p style={{ margin: 0, color: 'var(--mute)' }}>Seus dados não foram afetados. Tente recarregar a página. Se continuar, avise quem cuida do sistema dizendo em qual tela aconteceu.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => location.reload()}>Recarregar</button>
          <button className="btn ghost" onClick={() => { location.hash = '#/'; this.setState({ quebrou: false }) }}>Ir para o início</button>
        </div>
      </div>
    )
  }
}
