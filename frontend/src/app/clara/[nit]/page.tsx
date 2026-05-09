import DashboardShell from "@/components/dashboard/DashboardShell"
import ChatPanel from "@/components/chat/ChatPanel"
import { normalizeNitInput } from "@/lib/sample-nits"

interface PageProps {
  params: Promise<{ nit: string }>
}

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: PageProps) {
  const { nit } = await params
  const safe = normalizeNitInput(nit)
  return safe.length > 0
    ? {
        title: `Auditoría NIT ${safe} · CLARA`,
        description: `CLARA revisa los contratos públicos del NIT ${safe} y te explica si hay algo raro con tu plata.`,
      }
    : { title: "Auditoría · CLARA", description: "CLARA traduce el SECOP II a lenguaje ciudadano." }
}

export default async function ClaraDeeplinkPage({ params }: PageProps) {
  const { nit } = await params
  const safe = normalizeNitInput(nit)
  return (
    <DashboardShell>
      <ChatPanel initialNit={safe} />
    </DashboardShell>
  )
}
