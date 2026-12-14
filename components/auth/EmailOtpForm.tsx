'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2, MailCheck } from 'lucide-react'
import { getDashboardPath } from '@/lib/roles'
import { supabase } from '@/lib/supabase'
import { trackConversion, trackFormResult } from '@/lib/analytics/client'

type EmailOtpFormProps = {
  email: string
  flow: 'login' | 'signup'
  onChangeEmail: () => void
}

export function EmailOtpForm({ email, flow, onChangeEmail }: EmailOtpFormProps) {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)
    let result: Awaited<ReturnType<typeof supabase.auth.verifyOtp>>
    try {
      result = await supabase.auth.verifyOtp({
        email,
        token: code.trim(),
        type: 'email',
      })
    } catch {
      setLoading(false)
      trackFormResult(flow, false)
      setError('Unable to verify your code. Please try again.')
      return
    }
    const { data, error } = result
    setLoading(false)

    if (error) {
      trackFormResult(flow, false)
      setError(error.message)
      return
    }
    if (!data.session || !data.user) {
      trackFormResult(flow, false)
      setError('Verification did not create a session. Please try again.')
      return
    }
    trackFormResult(flow, true)
    trackConversion(flow === 'login' ? 'login_success' : 'signup_success')
    router.replace(getDashboardPath(data.user.email))
  }

  const resend = async () => {
    setError('')
    setMessage('')
    setLoading(true)
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    setLoading(false)
    if (error) {
      setError(error.message)
      return
    }
    setMessage('A new code has been requested. Check your inbox and spam folder.')
  }

  return (
    <form data-analytics-id={flow} onSubmit={verify} className="mt-7 space-y-4">
      <p className="text-sm leading-6 text-white/70">
        Enter the code sent to <strong className="break-all text-white">{email}</strong>. Check your spam folder if it does not arrive.
      </p>
      <label className="block">
        <span className="text-sm font-semibold text-white/75">Email verification code</span>
        <input
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]+"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Enter your code"
          className="mt-2 w-full rounded-xl border border-white/10 bg-black/35 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
        />
      </label>
      {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-green-400/30 bg-green-500/10 px-4 py-3 text-sm text-green-200">{message}</p>}
      <button
        type="submit"
        disabled={loading}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-700 to-red-500 px-5 py-3.5 font-semibold text-white shadow-[0_20px_70px_rgba(220,38,38,0.32)] transition hover:from-red-600 hover:to-red-400 disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
        {loading ? 'Please wait...' : 'Verify and continue'}
        {!loading && <ArrowRight className="h-4 w-4" />}
      </button>
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <button type="button" disabled={loading} onClick={resend} className="font-semibold text-red-300 hover:text-red-200 disabled:opacity-60">
          Resend code
        </button>
        <button type="button" disabled={loading} onClick={onChangeEmail} className="text-white/60 hover:text-white disabled:opacity-60">
          Change email
        </button>
      </div>
    </form>
  )
}
