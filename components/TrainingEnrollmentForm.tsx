'use client'

import { FormEvent, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react'
import {
  TRAINING_FOCUS_OPTIONS,
  TRAINING_MODE_OPTIONS,
} from '@/lib/training-enrollment-validation'

const initialForm = {
  fullName: '',
  email: '',
  phone: '',
  college: '',
  educationArea: '',
  trainingFocus: '',
  mode: '',
  preferredCity: '',
  goals: '',
}

export function TrainingEnrollmentForm() {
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
      const response = await fetch('/api/training-enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(result.error || 'Unable to submit your enrollment. Please try again.')
        return
      }
      setReferenceId(result.referenceId || '')
      setEmailSent(result.emailSent === true)
      setSubmitted(true)
      setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    } catch {
      setError('Unable to submit your enrollment. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const fieldClass =
    'mt-2 min-h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-[15px] text-gray-950 outline-none transition placeholder:text-gray-400 focus:border-red-600 focus:ring-4 focus:ring-red-100'

  return (
    <div ref={formRef} className="scroll-mt-24">
      {submitted ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center sm:p-8"
        >
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
          <h3 className="mt-4 text-2xl text-gray-950">Enrollment received</h3>
          <p className="mx-auto mt-3 max-w-xl text-gray-700">
            Thanks, {form.fullName}. Your application has been saved.
          </p>
          <p className={`mx-auto mt-3 max-w-xl text-sm ${emailSent ? 'text-emerald-800' : 'text-amber-800'}`}>
            {emailSent
              ? 'A confirmation email has been sent to your applicant email.'
              : 'Your enrollment is saved, but we could not send the confirmation email.'}
          </p>
          {referenceId && (
            <p className="mt-5 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-gray-950">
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
            className="mt-6 min-h-11 rounded-lg border border-gray-300 bg-white px-5 text-sm font-bold text-gray-950 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Submit another response
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2" noValidate={false}>
          <div>
            <label htmlFor="fullName" className="text-sm font-bold text-gray-950">
              Full name <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="fullName"
              name="fullName"
              required
              maxLength={120}
              autoComplete="name"
              value={form.fullName}
              onChange={(event) => update('fullName', event.target.value)}
              className={fieldClass}
              placeholder="Your full name"
            />
          </div>
          <div>
            <label htmlFor="email" className="text-sm font-bold text-gray-950">
              Email <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              className={fieldClass}
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="phone" className="text-sm font-bold text-gray-950">
              Phone <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              required
              maxLength={50}
              autoComplete="tel"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              className={fieldClass}
              placeholder="Your phone number"
            />
          </div>
          <div>
            <label htmlFor="college" className="text-sm font-bold text-gray-950">
              College / institute <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="college"
              name="college"
              required
              maxLength={200}
              value={form.college}
              onChange={(event) => update('college', event.target.value)}
              className={fieldClass}
              placeholder="Institution name"
            />
          </div>
          <div>
            <label htmlFor="educationArea" className="text-sm font-bold text-gray-950">
              Education / area of study <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="educationArea"
              name="educationArea"
              required
              maxLength={200}
              value={form.educationArea}
              onChange={(event) => update('educationArea', event.target.value)}
              className={fieldClass}
              placeholder="Degree or field"
            />
          </div>
          <div>
            <label htmlFor="trainingFocus" className="text-sm font-bold text-gray-950">
              Training focus <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <select
              id="trainingFocus"
              name="trainingFocus"
              required
              value={form.trainingFocus}
              onChange={(event) => update('trainingFocus', event.target.value)}
              className={fieldClass}
            >
              <option value="" disabled>Select a focus</option>
              {TRAINING_FOCUS_OPTIONS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </div>

          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-bold text-gray-950">
              Attendance mode <span className="text-red-700" aria-hidden="true">*</span>
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {TRAINING_MODE_OPTIONS.map((option) => (
                <label
                  key={option}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 transition ${
                    form.mode === option
                      ? 'border-red-600 bg-red-50 ring-2 ring-red-100'
                      : 'border-gray-300 bg-white hover:border-gray-500'
                  }`}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={option}
                    required
                    checked={form.mode === option}
                    onChange={(event) => update('mode', event.target.value)}
                    className="h-4 w-4 accent-red-700"
                  />
                  <span className="font-bold text-gray-950">{option}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="sm:col-span-2">
            <label htmlFor="preferredCity" className="text-sm font-bold text-gray-950">
              Preferred city <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id="preferredCity"
              name="preferredCity"
              required
              maxLength={100}
              autoComplete="address-level2"
              value={form.preferredCity}
              onChange={(event) => update('preferredCity', event.target.value)}
              className={fieldClass}
              placeholder="City for offline or online coordination"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="goals" className="text-sm font-bold text-gray-950">
              Goals / notes <span className="font-normal text-gray-500">(optional)</span>
            </label>
            <textarea
              id="goals"
              name="goals"
              maxLength={2000}
              rows={5}
              value={form.goals}
              onChange={(event) => update('goals', event.target.value)}
              className={`${fieldClass} resize-y py-3`}
              placeholder="What would you like to learn or practice?"
            />
          </div>

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="sm:col-span-2 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="sm:col-span-2 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-6 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Submitting...' : 'Submit enrollment'}
            </button>
            <p className="text-xs leading-5 text-gray-500">Required fields are marked with an asterisk.</p>
          </div>
        </form>
      )}
    </div>
  )
}
