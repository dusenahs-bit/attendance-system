import Link from 'next/link'

export default function PageHeader({
  backHref,
  backLabel,
  title,
  meta,
  actions,
  wide = false,
}: {
  backHref: string
  backLabel: string
  title: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  wide?: boolean
}) {
  return (
    <header className="relative overflow-hidden bg-ink text-white">
      <div
        className="absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(60rem 28rem at 85% -20%, rgba(14,154,160,0.5), transparent 60%), radial-gradient(40rem 20rem at 0% 120%, rgba(14,154,160,0.22), transparent 60%)',
        }}
        aria-hidden
      />
      <div className={`relative mx-auto px-5 sm:px-8 pt-6 pb-16 ${wide ? 'max-w-7xl' : 'max-w-5xl'}`}>
        <Link
          href={backHref}
          className="rise inline-flex items-center gap-1.5 text-sm font-medium text-white/70 hover:text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white rounded"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          {backLabel}
        </Link>
        <div className="mt-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
          <div className="rise min-w-0" style={{ animationDelay: '60ms' }}>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight break-keep">{title}</h1>
            {meta && <p className="mt-2 text-base text-white/70">{meta}</p>}
          </div>
          {actions && (
            <div className="rise flex flex-wrap items-center gap-2" style={{ animationDelay: '120ms' }}>
              {actions}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
