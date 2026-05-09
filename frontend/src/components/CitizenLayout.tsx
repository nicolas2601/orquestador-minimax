import Link from "next/link"

/**
 * CLARA — wrapper de página ciudadana.
 *
 * Mantiene la voz visual: max-w-2xl centrado, off-white cálido, header con
 * logo textual + tagline, footer con créditos del hackathon. Skip-link al
 * inicio para a11y AA.
 */
function CitizenLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full flex flex-col bg-clara-surface">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-clara-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-3 focus:ring-ring/40"
      >
        Saltar al contenido
      </a>

      <div className="mx-auto w-full max-w-2xl px-5 sm:px-6 py-8 sm:py-12 flex flex-col flex-1">
        <header role="banner">
          <Link
            href="/"
            className="inline-flex flex-col gap-0.5 cursor-pointer no-underline rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <span className="font-semibold text-2xl tracking-tight text-foreground">
              CLARA
            </span>
            <span className="text-sm text-clara-text-soft">
              Contratos en lenguaje real y abierto
            </span>
          </Link>
        </header>

        <main id="main" className="mt-8 sm:mt-12 flex-1">
          {children}
        </main>

        <footer
          role="contentinfo"
          className="mt-16 pt-8 border-t border-clara-border text-xs text-clara-text-soft leading-relaxed"
        >
          CLARA traduce el SECOP a lenguaje humano. Datos públicos del Estado
          colombiano vía api-ronda2.tikno.pro. Hackathon Colombia 5.0 · equipo
          Syntax Error.
        </footer>
      </div>
    </div>
  )
}

export default CitizenLayout
export { CitizenLayout }
