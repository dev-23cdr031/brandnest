export const ADMIN_EMAILS = [
  'devdharrshans.23csd@kongu.edu',
  'divyadharshinis.23csd@kongu.edu',
  'anusreed.23csd@kongu.edu',
  'arvind.23cse@kongu.edu',
  'avaneeshr.23csd@kongu.edu',
  'ishhhu.10@gmail.com',
] as const

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false
  return (ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase())
}
