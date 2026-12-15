import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'

const scrypt = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scryptCallback(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) => err ? reject(err) : resolve(key))
})
export const roomIdPattern = /^[a-f0-9]{48}$/
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export class InputError extends Error {}

export function newRoomId() { return randomBytes(24).toString('hex') }
export function assertNotPast(startsAt: string, now = Date.now()) {
  if (Date.parse(startsAt) < now - 5 * 60 * 1000) throw new InputError('Start time cannot be in the past')
}
export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.exec(value)
  if (!match) return false
  const [, y, m, d, h, min, sec, zone] = match
  const year = Number(y), month = Number(m), day = Number(d)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] ||
      Number(h) > 23 || Number(min) > 59 || Number(sec || 0) > 59) return false
  if (zone !== 'Z' && (Number(zone.slice(1, 3)) > 14 || Number(zone.slice(4, 6)) > 59 ||
      (Number(zone.slice(1, 3)) === 14 && zone.slice(4, 6) !== '00'))) return false
  return Number.isFinite(Date.parse(value))
}

export function meetingInput(value: unknown, allowPassword: boolean) {
  if (!isObject(value)) throw new InputError('Invalid meeting')
  const allowed = ['title', 'description', 'startsAt', 'durationMinutes', ...(allowPassword ? ['password'] : [])]
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new InputError('Unexpected field')
  const { title, description, startsAt, durationMinutes, password } = value
  if (typeof title !== 'string' || !title.trim() || title.length > 200 || /[\u0000-\u001f\u007f]/.test(title) ||
      typeof description !== 'string' || description.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(description) ||
      !validDateTime(startsAt) || typeof durationMinutes !== 'number' ||
      !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440 ||
      (password !== undefined && (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 256))) {
    throw new InputError('Invalid meeting fields')
  }
  return { title: title.trim(), description, startsAt: new Date(startsAt).toISOString(), durationMinutes, password: password as string | undefined }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scrypt(password, salt)
  return `scrypt$32768$8$3$${salt.toString('hex')}$${key.toString('hex')}`
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const match = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded)
  if (!match || typeof password !== 'string' || Buffer.byteLength(password) > 256) return false
  const expected = Buffer.from(match[2], 'hex')
  const actual = await scrypt(password, Buffer.from(match[1], 'hex'))
  return timingSafeEqual(expected, actual)
}

export function requestHash(input: ReturnType<typeof meetingInput>, key: string) {
  return createHmac('sha256', key).update(JSON.stringify(input)).digest('hex')
}

export function verifyJaasSignature(body: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret || header.length > 4096) return false
  const parts = header.split(',').map(p => p.trim())
  const timestamps = parts.filter(p => p.startsWith('t='))
  if (timestamps.length !== 1 || !/^t=\d{1,12}$/.test(timestamps[0])) return false
  const timestamp = timestamps[0].slice(2)
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`, 'utf8').digest()
  return parts.filter(p => p.startsWith('v1=')).some(p => {
    const signature = p.slice(3)
    if (!/^[A-Za-z0-9+/]{43}=$/.test(signature)) return false
    const decoded = Buffer.from(signature, 'base64')
    return decoded.length === expected.length && timingSafeEqual(decoded, expected)
  })
}

export function publicOrigin(value: string | undefined): string {
  if (!value) throw new Error('Public origin not configured')
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid public origin')
  return url.origin
}
