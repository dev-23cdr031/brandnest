import FloatingAdminAssistant from '@/components/admin/ai-copilot/FloatingAdminAssistant'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <FloatingAdminAssistant />
    </>
  )
}