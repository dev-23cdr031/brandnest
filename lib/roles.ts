// =============================================
// BrandNest Role Definitions
// =============================================

import { ADMIN_EMAILS, isAdminEmail } from './admin-email'
export { ADMIN_EMAILS, isAdminEmail }

// Primary admin email (kept for backward compatibility)
export const ADMIN_EMAIL = ADMIN_EMAILS[0]

// HR Manager emails
export const HR_EMAILS = [
  'rhear.25cse@kongu.edu',
  'brandnestcompany@gmail.com',
  'dhavanithim.23csd@kongu.edu',
  'ranjanip.25cse@kongu.edu',
] as const

// Client Relationship Manager (CRM) emails
export const CRM_EMAILS = [
  'gokulshankarm.23csd@kongu.edu',
  'pushparajnm.25cse@kongu.edu',
  'devdharrshan40@gmail.com',
] as const

// Project Tester emails
export const TESTER_EMAILS = [
  'manjusrir.24chem@kongu.edu',
  'dharrshandev666@gmail.com',
] as const

// Developer emails (re-exported from developers.ts to avoid circular deps)
import { DEVELOPER_EMAILS } from './developers'

// Video Editor emails
export const VIDEO_EDITOR_EMAILS = [
  'priyadharshinisumathi2006@gmail.com',
  'hariharank.25mech@kongu.edu',
  'supriyashri21@gmail.com',
  'brandnestdeveloper@gmail.com',
] as const

// Instagram Influencer emails
export const INFLUENCER_EMAILS = [
  'varshaakb.25eie@kongu.edu',
  'devdharrshan31@gmail.com',
] as const

export type Role = 'admin' | 'hr' | 'crm' | 'tester' | 'developer' | 'video-editor' | 'influencer' | 'customer'

export function isHREmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (HR_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

export function isCRMEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (CRM_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

export function isTesterEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (TESTER_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

export function isDeveloperEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (DEVELOPER_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

export function isVideoEditorEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (VIDEO_EDITOR_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

export function isInfluencerEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return (INFLUENCER_EMAILS as readonly string[]).includes(normalized) || isAdminEmail(normalized)
}

/**
 * Determine the role of a user based on their email.
 * Priority: admin > hr > crm > tester > developer > video-editor > influencer > customer
 */
export function getRole(email: string | null | undefined): Role {
  if (isAdminEmail(email)) return 'admin'
  if (isHREmail(email)) return 'hr'
  if (isCRMEmail(email)) return 'crm'
  if (isTesterEmail(email)) return 'tester'
  if (isDeveloperEmail(email)) return 'developer'
  if (isVideoEditorEmail(email)) return 'video-editor'
  if (isInfluencerEmail(email)) return 'influencer'
  return 'customer'
}

/**
 * Get the dashboard path for a given role.
 * Used for dynamic redirection after login.
 */
export function getDashboardPath(email: string | null | undefined): string {
  const role = getRole(email)
  switch (role) {
    case 'admin':
      return '/admin'
    case 'hr':
      return '/hr'
    case 'crm':
      return '/crm'
    case 'tester':
      return '/tester'
    case 'developer':
      return '/developer'
    case 'video-editor':
      return '/video-editor'
    case 'influencer':
      return '/instagram-influencer'
    default:
      return '/my-orders'
  }
}