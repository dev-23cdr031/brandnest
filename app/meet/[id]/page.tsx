import { MeetRoom } from '@/components/meet/MeetRoom'

export const metadata = { title: 'Join a meeting | Brandnest', robots: { index: false, follow: false } }

export default async function MeetRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <MeetRoom id={id} />
}
