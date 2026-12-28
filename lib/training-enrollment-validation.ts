export const TRAINING_FOCUS_OPTIONS = [
  'Web Development',
  'UI/UX Design',
  'Digital Marketing',
  'AI & Automation',
  'Other',
] as const

export const TRAINING_MODE_OPTIONS = ['Online', 'Offline'] as const

export type TrainingEnrollmentInput = {
  fullName: string
  email: string
  phone: string
  college: string
  educationArea: string
  trainingFocus: (typeof TRAINING_FOCUS_OPTIONS)[number]
  mode: (typeof TRAINING_MODE_OPTIONS)[number]
  preferredCity: string
  goals: string
}

export class TrainingEnrollmentValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrainingEnrollmentValidationError'
  }
}

export function cleanField(body: Record<string, unknown>, key: string, max: number) {
  if (typeof body[key] !== 'string') return ''
  return body[key].trim().slice(0, max)
}

export function validateTrainingEnrollment(body: unknown): TrainingEnrollmentInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TrainingEnrollmentValidationError('Please complete the enrollment form.')
  }

  const values = body as Record<string, unknown>
  const fullName = cleanField(values, 'fullName', 120)
  const email = cleanField(values, 'email', 254)
  const phone = cleanField(values, 'phone', 50)
  const college = cleanField(values, 'college', 200)
  const educationArea = cleanField(values, 'educationArea', 200)
  const trainingFocus = cleanField(values, 'trainingFocus', 50)
  const mode = cleanField(values, 'mode', 20)
  const preferredCity = cleanField(values, 'preferredCity', 100)
  const goals = cleanField(values, 'goals', 2000)

  if (
    !fullName ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !phone ||
    !college ||
    !educationArea ||
    !TRAINING_FOCUS_OPTIONS.includes(trainingFocus as (typeof TRAINING_FOCUS_OPTIONS)[number]) ||
    !TRAINING_MODE_OPTIONS.includes(mode as (typeof TRAINING_MODE_OPTIONS)[number]) ||
    !preferredCity
  ) {
    throw new TrainingEnrollmentValidationError(
      'Please provide valid contact, education, focus, mode, and preferred city details.',
    )
  }

  return {
    fullName,
    email,
    phone,
    college,
    educationArea,
    trainingFocus: trainingFocus as TrainingEnrollmentInput['trainingFocus'],
    mode: mode as TrainingEnrollmentInput['mode'],
    preferredCity,
    goals,
  }
}
