export type InternshipApplicationInput = {
  fullName: string
  email: string
  phone: string
  college: string
  educationArea: string
  city: string
  goals: string
}

export class InternshipApplicationValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InternshipApplicationValidationError'
  }
}

export function cleanField(body: Record<string, unknown>, key: string, max: number) {
  if (typeof body[key] !== 'string') return ''
  return body[key].trim().slice(0, max)
}

export function validateInternshipApplication(body: unknown): InternshipApplicationInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InternshipApplicationValidationError('Please complete the application form.')
  }

  const values = body as Record<string, unknown>
  const fullName = cleanField(values, 'fullName', 120)
  const email = cleanField(values, 'email', 254)
  const phone = cleanField(values, 'phone', 50)
  const college = cleanField(values, 'college', 200)
  const educationArea = cleanField(values, 'educationArea', 200)
  const city = cleanField(values, 'city', 100)
  const goals = cleanField(values, 'goals', 2000)

  if (
    !fullName ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !phone ||
    !college ||
    !educationArea
  ) {
    throw new InternshipApplicationValidationError(
      'Please provide valid name, email, phone, college, and education details.',
    )
  }

  return { fullName, email, phone, college, educationArea, city, goals }
}
