'use client'
import { REGISTRY } from './registry'

function Column({ dark }: { dark: boolean }) {
  return (
    <div className={`${dark ? 'dark ' : ''}flex min-w-0 flex-1 flex-col gap-6 bg-canvas p-6 text-fg`} data-theme-column={dark ? 'dark' : 'light'}>
      <p className="text-caption font-emphasis text-fg-muted">{dark ? 'Gelap' : 'Terang'}</p>
      {REGISTRY.map((e) => (
        <section key={e.name} data-entry={e.name} className="flex flex-col gap-3">
          <h2 className="text-body font-emphasis">{e.name}</h2>
          <div className="flex flex-wrap items-start gap-4">
            {e.cells.map((c, i) => (
              <div key={`${c.label}-${i}`} data-cell className="flex min-w-0 flex-col gap-1 rounded-panel border border-line bg-surface p-3">
                <span className="text-caption text-fg-muted">{c.label}</span>
                {c.node}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export function Gallery() {
  return (
    <main data-registry-count={REGISTRY.length} className="min-h-dvh bg-canvas text-fg">
      <h1 className="p-6 text-heading font-emphasis">Galeri primitif UI</h1>
      <div className="flex flex-col wide:flex-row">
        <Column dark={false} />
        <Column dark />
      </div>
    </main>
  )
}
