import type { AppModule } from '../../app/types'
import { PageHead, Empty } from '../../ui/components'

const Placeholder = ({ t }: { t: string }) => (
  <>
    <PageHead title={t} sub="Em construção." />
    <Empty>Esta tela está sendo construída.</Empty>
  </>
)

const mod: AppModule = {
  id: 'diagnostico',
  section: 'Diagnóstico',
  order: 0,
  routes: [{ path: "", label: "Diagnóstico financeiro", element: <Placeholder t="Diagnóstico financeiro" /> }],
}
export default mod
