'use client'

import { FormEvent, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react'

const initialForm = {
  fullName: '',
  email: '',
  phone: '',
  college: '',
  educationArea: '',
  city: '',
  goals: '',
}

type TextFieldKey = Exclude<keyof typeof initialForm, 'goals'>

const textFields: ReadonlyArray<{
  key: TextFieldKey
  label: string
  type: 'text' | 'email' | 'tel'
  autoComplete: string
  maxLength: number
  placeholder: string
}> = [
  { key: 'fullName', label: 'Full name', type: 'text', autoComplete: 'name', maxLength: 120, placeholder: 'Your full name' },
  { key: 'email', label: 'Email', type: 'email', autoComplete: 'email', maxLength: 254, placeholder: 'you@example.com' },
  { key: 'phone', label: 'Phone', type: 'tel', autoComplete: 'tel', maxLength: 50, placeholder: 'Your phone number' },
  { key: 'college', label: 'College / institute', type: 'text', autoComplete: 'organization', maxLength: 200, placeholder: 'Institution name' },
  { key: 'educationArea', label: 'Current education / area of study', type: 'text', autoComplete: 'on', maxLength: 200, placeholder: 'Degree or field' },
  { key: 'city', label: 'City', type: 'text', autoComplete: 'address-level2', maxLength: 100, placeholder: 'City (optional)' },
]

export function InternshipApplicationForm() {
  const formRef = useRef<HTMLDivElement | null>(null)
  const [form, setForm] = useState(initialForm)
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [referenceId, setReferenceId] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [error, setError] = useState('')

  const update = (key: keyof typeof form, value: string) =>
    setForm((previous) => ({ ...previous, [key]: value }))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/internship-applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(result.error || 'Unable to submit your application. Please try again.')
        return
      }
      setReferenceId(result.referenceId || '')
      setEmailSent(result.emailSent === true)
      setSubmitted(true)
      setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    } catch {
      setError('Unable to submit your application. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const fieldClass =
    'mt-2 min-h-12 w-full rounded-lg border border-gray-300 bg-white px-4 text-[15px] text-gray-950 outline-none transition placeholder:text-gray-400 focus:border-red-600 focus:ring-4 focus:ring-red-100'

  return (
    <div ref={formRef} className="scroll-mt-24">
      {submitted ? (
        <div role="status" aria-live="polite" className="border border-emerald-200 bg-emerald-50 p-6 text-center sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
          <h3 className="mt-4 text-2xl text-gray-950">Application received</h3>
          <p className="mx-auto mt-3 max-w-xl text-gray-700">Thanks, {form.fullName}. Your application has been saved.</p>
          <p className={`mx-auto mt-3 max-w-xl text-sm ${emailSent ? 'text-emerald-800' : 'text-amber-800'}`}>
            {emailSent
              ? 'A submission receipt has been sent to your email.'
              : 'Your application is saved, but we could not send the confirmation email.'}
          </p>
          {referenceId && (
            <p className="mt-5 border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-gray-950">
              Reference ID: <span className="break-all text-red-700">{referenceId}</span>
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setForm(initialForm)
              setSubmitted(false)
              setReferenceId('')
              setEmailSent(false)
            }}
            className="mt-6 min-h-11 border border-gray-300 bg-white px-5 text-sm font-bold text-gray-950 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Submit another application
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2" noValidate={false}>
          {textFields.map(({ key, label, type, autoComplete, maxLength, placeholder }) => (
            <div key={key} className={key === 'educationArea' ? 'sm:col-span-2' : ''}>
              <label htmlFor={key} className="text-sm font-bold text-gray-950">
                {label} {key !== 'city' && <span className="text-red-700" aria-hidden="true">*</span>}
                {key === 'city' && <span className="font-normal text-gray-500"> (optional)</span>}
              </label>
              <input
                id={key}
                name={key}
                type={type}
                required={key !== 'city'}
                maxLength={maxLength}
                autoComplete={autoComplete}
                value={form[key]}
                onChange={(event) => update(key, event.target.value)}
                className={fieldClass}
                placeholder={placeholder}
              />
            </div>
          ))}
          <div className="sm:col-span-2">
            <label htmlFor="goals" className="text-sm font-bold text-gray-950">
              Motivation / learning goals <span className="font-normal text-gray-500">(optional)</span>
            </label>
            <textarea
              id="goals"
              name="goals"
              maxLength={2000}
              rows={5}
              value={form.goals}
              onChange={(event) => update('goals', event.target.value)}
              className={`${fieldClass} resize-y py-3`}
              placeholder="What would you like to learn or build?"
            />
          </div>
          {error && (
            <div role="alert" aria-live="assertive" className="sm:col-span-2 flex items-start gap-3 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="sm:col-span-2 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 bg-red-700 px-6 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Submitting...' : 'Submit application'}
            </button>
            <p className="text-xs leading-5 text-gray-500">Required fields are marked with an asterisk.</p>
          </div>
        </form>
      )}
    </div>
  )
}
