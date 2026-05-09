import DashboardShell from "@/components/dashboard/DashboardShell"
import ChatPanel from "@/components/chat/ChatPanel"

export default function Home() {
  return (
    <DashboardShell>
      <ChatPanel />
    </DashboardShell>
  )
}
