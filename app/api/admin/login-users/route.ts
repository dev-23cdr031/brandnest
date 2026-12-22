import { NextRequest } from 'next/server'
import { admin, db, denied, failure, json } from '@/app/api/analytics/_shared'

type LoginUser = {
  id: string
  name: string
  email: string
  phone: string
  createdAt: string
  lastLoginAt: string | null
  verified: boolean
}

export async function GET(request: NextRequest) {
  try {
    if (!await admin(request)) return denied(403)
    if (!db) throw new Error('Unavailable')

    const users: LoginUser[] = []
    const perPage = 100
    let page = 1

    while (page <= 100) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage })
      if (error) throw error

      for (const user of data.users) {
        const metadata = user.user_metadata ?? {}
        const name =
          (typeof metadata.full_name === 'string' && metadata.full_name.trim()) ||
          (typeof metadata.name === 'string' && metadata.name.trim()) ||
          (typeof metadata.display_name === 'string' && metadata.display_name.trim()) ||
          (typeof user.email === 'string' ? user.email.split('@')[0] : 'Unknown user')

        users.push({
          id: user.id,
          name,
          email: user.email || '',
          phone: user.phone || '',
          createdAt: user.created_at,
          lastLoginAt: user.last_sign_in_at || null,
          verified: Boolean(user.email_confirmed_at || user.phone_confirmed_at),
        })
      }

      if (data.users.length < perPage) break
      page += 1
    }

    const loggedIn = users.filter((user) => user.lastLoginAt).length
    return json({
      users,
      metrics: {
        total: users.length,
        loggedIn,
        neverLoggedIn: users.length - loggedIn,
      },
    })
  } catch (error) {
    return failure(error)
  }
}
