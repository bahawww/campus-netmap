import Shell from '../shell/Shell'
import { EmptyState } from '../formwork/ui'

export default function DeviceDetail(_: { id?: string }) {
  return <Shell crumbs={[{ label: 'Jaringan kampus' }]}><EmptyState title="Segera" description="Halaman sedang dibangun." /></Shell>
}
