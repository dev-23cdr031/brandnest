import Link from 'next/link'
import Image from 'next/image'
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  FileText,
  Laptop,
  MapPin,
  Presentation,
  ScrollText,
  Users,
} from 'lucide-react'
import { Footer } from '@/components/Footer'
import { TrainingEnrollmentForm } from '@/components/TrainingEnrollmentForm'

export const metadata = {
  title: '14-Day In-Plant Training | Brandnest',
  description:
    'Learn through a 14-day guided in-plant training program with online or offline attendance and a preferred city.',
}

const phases = [
  {
    days: '1 - 3',
    title: 'Foundations',
    text: 'Understand the track, tools, working rhythm, and the practical problem you will explore.',
  },
  {
    days: '4 - 8',
    title: 'Guided practice',
    text: 'Build confidence through supported exercises, demonstrations, and hands-on learning.',
  },
  {
    days: '9 - 12',
    title: 'Project sprint',
    text: 'Apply the fundamentals to a focused project with guidance and useful checkpoints.',
  },
  {
    days: '13 - 14',
    title: 'Present & refine',
    text: 'Share the work, receive feedback, and identify clear next steps for continued practice.',
  },
]

export default function InPlantTrainingPage() {
  return (
    <main className="min-h-screen bg-[#f7f3ec] text-gray-950">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0" aria-hidden="true">
          <div className="absolute -left-28 top-20 h-72 w-72 rounded-full bg-[#efdfd1]/70 blur-3xl" />
          <div className="absolute right-[-12rem] top-[-10rem] h-[32rem] w-[32rem] rounded-full border-[74px] border-[#ead8c7]/60" />
        </div>
        <div className="absolute left-0 top-0 z-20 w-full px-5 pt-5 sm:px-6 sm:pt-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Link
              href="/"
              aria-label="Brandnest home"
              className="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600"
            >
              <Image
                src="/brandnest-logo.png"
                alt=""
                width={44}
                height={44}
                priority
                className="h-11 w-11 rounded-full object-cover shadow-sm"
              />
            </Link>
          </div>
        </div>
        <div className="relative mx-auto grid min-h-[680px] max-w-7xl items-center gap-12 px-5 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1.12fr_0.88fr] lg:px-8 lg:py-24">
          <div className="relative z-10 max-w-3xl motion-safe:animate-[slideInLeft_0.7s_ease-out]">
            <p className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.24em] text-red-700">
              <span className="h-px w-10 bg-red-700" />
              Brandnest in-plant studio
            </p>
            <h1 className="clear-heading mt-6 max-w-[760px] text-5xl font-black leading-[0.94] tracking-[-0.055em] text-gray-950 sm:text-7xl lg:text-[5.8rem]">
              Learn by
              <span className="block text-red-700">making it real.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-gray-700 sm:text-xl">
              Fourteen focused days. Guided practice, a project sprint, and a clear finish —
              online or offline.
            </p>
            <aside
              className="mt-8 flex max-w-xl items-center gap-5 border border-gray-300 bg-white/80 px-5 py-4 shadow-[10px_10px_0_rgba(216,203,183,0.72)] backdrop-blur-sm motion-reduce:animate-none"
              aria-label="Complete program fee"
            >
              <p className="shrink-0 text-4xl font-black tracking-[-0.06em] text-red-700 sm:text-5xl">₹350</p>
              <div className="border-l border-gray-300 pl-5">
                <p className="text-sm font-black text-gray-950 sm:text-base">Complete 14-day fee</p>
                <p className="mt-1 text-xs leading-5 text-gray-600">₹350 total · submission is not payment confirmation</p>
              </div>
            </aside>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="#enroll"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-red-700 px-6 text-sm font-bold text-white shadow-[0_10px_24px_rgba(185,28,28,0.16)] hover:-translate-y-0.5 hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600 motion-reduce:transform-none"
              >
                Enroll now
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#plan"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white/70 px-6 text-sm font-bold text-gray-950 hover:border-red-300 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600"
              >
                View program plan
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end" aria-label="Fourteen day training overview">
            <div className="absolute -left-5 top-8 h-44 w-44 border-l border-t border-red-700/60" aria-hidden="true" />
            <div className="relative ml-5 overflow-hidden rounded-[2rem] bg-gray-950 p-7 text-white shadow-[18px_18px_0_#ddcbb8] sm:p-9 motion-safe:animate-[slideInRight_0.7s_ease-out_0.12s_both]">
              <div className="absolute right-[-3rem] top-[-4rem] h-48 w-48 rounded-full border-[28px] border-red-700/30" aria-hidden="true" />
              <p className="relative text-xs font-black uppercase tracking-[0.28em] text-red-300">A short, serious sprint</p>
              <div className="relative mt-5 flex items-end gap-3">
                <span className="text-[8rem] font-black leading-[0.72] tracking-[-0.09em] sm:text-[10rem]">14</span>
                <span className="mb-1 text-xl font-bold leading-6">days<br />of practice</span>
              </div>
              <div className="relative mt-10 grid grid-cols-2 gap-3 border-t border-white/20 pt-6">
                <div className="rounded-xl bg-white/8 px-4 py-4">
                  <Laptop className="h-5 w-5 text-red-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold">Online</p>
                </div>
                <div className="rounded-xl border border-white/15 px-4 py-4">
                  <Users className="h-5 w-5 text-[#ddcbb8]" aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold">Offline</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-gray-300 bg-[#fbf8f2]" aria-label="Program facts">
        <div className="mx-auto grid max-w-7xl divide-y divide-gray-300 px-5 sm:px-6 md:grid-cols-3 md:divide-x md:divide-y-0 lg:px-8">
          {[
            { icon: CalendarDays, label: 'Format', value: '14 days' },
            { icon: Laptop, label: 'Attendance', value: 'Online or offline' },
            { icon: MapPin, label: 'City preference', value: 'Optional' },
          ].map((item) => (
            <article key={item.label} className="flex items-center gap-4 px-2 py-7 md:px-7">
              <item.icon className="h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-gray-500">{item.label}</p>
                <p className="mt-1 font-bold text-gray-950">{item.value}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="plan" className="scroll-mt-20 px-5 py-20 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">The 14-day arc</p>
            <h2 id="overview-heading" className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">
              From foundations to presentation.
            </h2>
          </div>

          <div className="mt-12 grid overflow-hidden rounded-2xl border border-gray-300 bg-white/50 sm:grid-cols-2 lg:grid-cols-4">
            {phases.map((phase, index) => (
              <article
                key={phase.days}
                className="relative min-h-72 border-b border-gray-300 p-6 last:border-b-0 sm:p-7 lg:border-b-0 lg:border-r lg:last:border-r-0"
              >
                <div className="flex items-start justify-between">
                  <span className="text-4xl font-black tracking-[-0.07em] text-red-700">{phase.days}</span>
                  <span className="rounded-full border border-gray-300 px-2.5 py-1 font-mono text-[10px] text-gray-500">0{index + 1}</span>
                </div>
                <div className="mt-10 h-px w-12 bg-gray-950" aria-hidden="true" />
                <h3 className="mt-5 text-xl text-gray-950">{phase.title}</h3>
                <p className="mt-3 max-w-xs text-sm leading-6 text-gray-700">{phase.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-gray-300 bg-[#fbf8f2] px-5 py-16 sm:px-6 sm:py-20 lg:px-8" aria-labelledby="benefits-heading">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">Your takeaways</p>
            <h2 id="benefits-heading" className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">
              What you will get
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-gray-300 bg-[#f7f3ec] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <FileText className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">In-plant training offer letter — hard copy.</h3>
            </article>

            <article className="rounded-2xl border border-gray-300 bg-[#f7f3ec] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <ScrollText className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">Letter of recommendation — hard copy.</h3>
            </article>

            <article className="rounded-2xl border border-gray-300 bg-[#f7f3ec] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <BadgeCheck className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">
                In-plant training certificate with company seal — hard copy.
              </h3>
            </article>
          </div>
        </div>
      </section>

      <section id="enroll" className="scroll-mt-20 border-t border-gray-300 bg-[#fbf8f2] px-5 py-20 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.38fr_0.62fr] lg:gap-16">
          <aside>
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">Enrollment</p>
            <h2 className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">
              Tell us where to start.
            </h2>
            <p className="mt-5 max-w-md leading-7 text-gray-700">
              Choose online or offline attendance and the area you want to explore. Sharing your preferred city is optional.
              Fields marked with * are required.
            </p>
            <div className="mt-8 border-l-2 border-red-700 pl-5">
              <Presentation className="h-5 w-5 text-red-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-bold text-gray-950">One focused form</p>
              <p className="mt-1 text-sm text-gray-600">Your submission is saved as a training enrollment record.</p>
            </div>
            <div className="mt-6 flex items-end justify-between border-t border-gray-300 pt-5">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-gray-500">Program fee</p>
                <p className="mt-1 text-3xl font-black text-gray-950">₹350 total</p>
                <p className="mt-1 text-xs font-bold text-gray-700">Only for all 14 days</p>
              </div>
              <p className="max-w-[180px] text-right text-xs leading-5 text-gray-500">
                Display only · no payment is collected here
              </p>
            </div>
          </aside>

          <div className="rounded-3xl border border-gray-300 bg-white p-5 shadow-[12px_12px_0_#e7ded1] sm:p-8">
            <TrainingEnrollmentForm />
          </div>
        </div>
      </section>

      <section className="px-5 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-8 border-y border-gray-300 py-10 md:grid-cols-[0.7fr_1.3fr]">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">Before you apply</p>
              <h2 className="mt-3 text-3xl tracking-[-0.03em] text-gray-950">A few clear answers.</h2>
            </div>
            <div className="divide-y divide-gray-300">
              <details className="group py-4" open>
                <summary className="cursor-pointer list-none text-base font-bold text-gray-950 marker:hidden">
                  How is the 14-day format structured?
                </summary>
                <p className="mt-3 text-sm leading-6 text-gray-700">
                  It follows four phases: foundations, guided practice, a project sprint, and presentation with feedback.
                </p>
              </details>
              <details className="group py-4">
                <summary className="cursor-pointer list-none text-base font-bold text-gray-950 marker:hidden">
                  Can I attend online or offline?
                </summary>
                <p className="mt-3 text-sm leading-6 text-gray-700">
                  Yes. Select your preferred mode and city in the enrollment form. The city is used to record your preference.
                </p>
              </details>
              <details className="group py-4">
                <summary className="cursor-pointer list-none text-base font-bold text-gray-950 marker:hidden">
                  Does submitting the form confirm enrollment?
                </summary>
                <p className="mt-3 text-sm leading-6 text-gray-700">
                  No. Submission records your enrollment interest and provides a reference identifier; it is not payment confirmation or confirmation that a seat is reserved.
                </p>
              </details>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-6 bg-gray-950 px-6 py-8 text-white sm:flex-row sm:items-center sm:px-8">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.22em] text-red-400">14 days</p>
              <h2 className="mt-2 text-2xl text-white">Choose a focus. Start with practice.</h2>
            </div>
            <Link
              href="#enroll"
              className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-lg bg-red-700 px-6 text-sm font-bold text-white hover:bg-red-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-300"
            >
              Go to enrollment
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  )
}
