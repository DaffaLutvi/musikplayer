import { useEffect, useState } from 'react'

type HealthStatus = 'loading' | 'connected' | 'error'

function App() {
  const [status, setStatus] = useState<HealthStatus>('loading')

  useEffect(() => {
    let active = true

    fetch('/api/health')
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Health check failed with status ${response.status}`)
        }
        return response.json()
      })
      .then(() => {
        if (active) setStatus('connected')
      })
      .catch(() => {
        if (active) setStatus('error')
      })

    return () => {
      active = false
    }
  }, [])

  const healthMessage = {
    loading: 'Menghubungkan ke server...',
    connected: 'Server aktif dan siap digunakan.',
    error: 'Tidak dapat terhubung ke server. Coba muat ulang halaman.',
  }[status]

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-background)] px-6 text-[var(--color-foreground)]">
      <section className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.03] p-8 shadow-2xl sm:p-12">
        <p className="mb-3 text-sm font-semibold tracking-[0.2em] text-[var(--color-accent)] uppercase">
          Pemutar musik lokal
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          [APP_NAME]
        </h1>
        <p className="mt-4 text-base leading-7 text-white/65">
          Perpustakaan musik pribadi Anda, langsung dari perangkat lokal.
        </p>
        <p
          className="mt-8 flex items-center gap-3 text-sm"
          role="status"
          aria-live="polite"
        >
          <span
            className={`size-2.5 rounded-full ${
              status === 'connected'
                ? 'bg-emerald-400'
                : status === 'error'
                  ? 'bg-rose-400'
                  : 'animate-pulse bg-amber-300'
            }`}
          />
          {healthMessage}
        </p>
      </section>
    </main>
  )
}

export default App
