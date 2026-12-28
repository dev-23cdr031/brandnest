import Link from 'next/link'
import Image from 'next/image'
import { ArrowDown, ArrowRight, BadgeCheck, BrainCircuit, Code2, FileText, Megaphone, ScrollText, Smartphone } from 'lucide-react'
import { Footer } from '@/components/Footer'
import { InternshipApplicationForm } from '@/components/InternshipApplicationForm'

export const metadata = {
  title: 'Two-Month Internship | Brandnest',
  description: 'Apply for Brandnest’s eight-week hands-on internship across full-stack development, mobile apps, digital marketing, and AI model training.',
}

const roadmap = [
  ['01', 'Week 1', 'Foundations', 'Tools, working rhythm, product thinking, and team practices.'],
  ['02-03', 'Weeks 2-3', 'Full-stack', 'Build complete web experiences from interface to data.'],
  ['04-05', 'Weeks 4-5', 'Mobile apps', 'Shape responsive product flows and cross-platform interactions.'],
  ['06', 'Week 6', 'Digital marketing', 'Plan audience, content, campaign, and performance work.'],
  ['07', 'Week 7', 'AI model training', 'Prepare data, understand evaluation, and build practical AI workflows.'],
  ['08', 'Week 8', 'Integrated showcase', 'Bring the four disciplines into one polished team capstone.'],
]

export default function InternshipPage() {
  return (
    <main className="min-h-screen bg-[#f7f3ec] text-gray-950">
      <section className="relative overflow-hidden border-b border-gray-300">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,#f7f3ec_0%,#f7f3ec_62%,#eaded1_62%,#eaded1_100%)]" aria-hidden="true" />
        <div className="absolute right-[7%] top-10 hidden h-32 w-32 rounded-full border border-red-700/20 lg:block" aria-hidden="true" />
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
        <div className="relative mx-auto grid min-h-[680px] max-w-7xl items-center gap-12 px-5 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:py-24">
          <div className="relative z-10 max-w-3xl motion-safe:animate-[slideInLeft_0.7s_ease-out]">
            <p className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.24em] text-red-700">
              <span className="h-px w-10 bg-red-700" />
              Brandnest studio internship
            </p>
            <h1 className="clear-heading mt-6 max-w-[820px] text-5xl font-black leading-[0.94] tracking-[-0.055em] text-gray-950 sm:text-7xl lg:text-[5.8rem]">
              Eight weeks.
              <span className="block text-red-700">Four disciplines.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-gray-700 sm:text-xl">
              A fully online, two-month, hands-on internship for every participant — full-stack, mobile,
              marketing, and AI, brought together in one integrated practice.
            </p>
            <aside className="mt-8 flex max-w-xl items-center gap-5 rounded-2xl border border-gray-300 bg-white/80 px-5 py-5 shadow-[10px_10px_0_rgba(216,203,183,0.72)] backdrop-blur-sm" aria-label="Complete program fee">
              <p className="shrink-0 text-4xl font-black tracking-[-0.06em] text-red-700 sm:text-5xl">₹1,200</p>
              <div className="border-l border-gray-300 pl-5">
                <p className="text-sm font-black sm:text-base">Total program fee</p>
                <p className="mt-1 text-xs leading-5 text-gray-600">Two months / eight weeks · no payment collected here</p>
              </div>
            </aside>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="#apply" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-red-700 px-6 text-sm font-bold text-white shadow-[0_10px_24px_rgba(185,28,28,0.16)] hover:-translate-y-0.5 hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600 motion-reduce:transform-none">
                Apply for the program <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#roadmap" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white/70 px-6 text-sm font-bold text-gray-950 hover:border-red-300 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600">
                View eight-week plan <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end" aria-label="Eight week internship overview">
            <div className="relative rounded-[2rem] border border-gray-950 bg-[#fbf8f2] p-5 shadow-[18px_18px_0_#cfc0ac] sm:p-7 motion-safe:animate-[slideInRight_0.7s_ease-out_0.12s_both]">
              <div className="flex items-start justify-between border-b border-gray-300 pb-5">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.24em] text-gray-500">Studio cycle</p>
                  <p className="mt-2 text-3xl font-black text-gray-950">Two months</p>
                </div>
                <div className="rounded-full bg-red-700 px-4 py-2 text-sm font-black text-white">8 weeks</div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {[
                  [Code2, 'Full-stack'],
                  [Smartphone, 'Mobile app'],
                  [Megaphone, 'Digital marketing'],
                  [BrainCircuit, 'AI model training'],
                ].map(([Icon, label], index) => (
                  <div key={String(label)} className={`rounded-xl border p-4 ${index === 3 ? 'border-red-700 bg-red-50' : 'border-gray-300 bg-white'}`}>
                    <Icon className="h-5 w-5 text-red-700" aria-hidden="true" />
                    <p className="mt-5 text-sm font-black leading-5 text-gray-950">{String(label)}</p>
                  </div>
                ))}
              </div>
              <p className="mt-5 text-xs leading-5 text-gray-600">All four subjects are combined for every candidate.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-gray-300 bg-[#fbf8f2]" aria-label="Program facts">
        <div className="mx-auto grid max-w-7xl divide-y divide-gray-300 px-5 sm:px-6 md:grid-cols-3 md:divide-x md:divide-y-0 lg:px-8">
          {[
            ['Duration', '8 weeks'],
            ['Curriculum', 'Four subjects for every participant'],
            ['Next step', 'High performers may be considered for full-time opportunities'],
          ].map(([label, value]) => (
            <article key={label} className="px-2 py-7 md:px-7">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-gray-500">{label}</p>
              <p className="mt-1 font-bold text-gray-950">{value}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="roadmap" className="scroll-mt-20 px-5 py-20 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">The eight-week arc</p>
            <h2 className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">From fundamentals to a shared showcase.</h2>
          </div>
          <div className="mt-12 grid overflow-hidden rounded-2xl border border-gray-300 bg-white/50 md:grid-cols-2 lg:grid-cols-3">
            {roadmap.map(([number, period, title, text]) => (
              <article key={period} className="relative min-h-64 border-b border-gray-300 p-6 md:p-7 lg:border-r lg:[&:nth-child(3n)]:border-r-0">
                <div className="flex items-start justify-between">
                  <span className="text-5xl font-black tracking-[-0.07em] text-red-700">{number}</span>
                  <span className="text-xs text-gray-500">{period}</span>
                </div>
                <h3 className="mt-10 text-xl text-gray-950">{title}</h3>
                <p className="mt-3 max-w-xs text-sm leading-6 text-gray-700">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-gray-300 bg-[#fbf8f2] px-5 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">What you will build</p>
          <h2 className="mt-3 max-w-2xl text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">Useful work across the whole product.</h2>
          <div className="mt-10 grid gap-px border border-gray-300 bg-gray-300 md:grid-cols-2 lg:grid-cols-4">
            {[
              [Code2, 'Full-stack', 'A functional web product with a real interface and data flow.'],
              [Smartphone, 'Mobile', 'A thoughtful app prototype and interaction system.'],
              [Megaphone, 'Marketing', 'A campaign concept with audience and performance thinking.'],
              [BrainCircuit, 'AI', 'A trained or tuned AI workflow with evidence of evaluation.'],
            ].map(([Icon, title, text]) => (
              <article key={String(title)} className="min-h-52 bg-[#f7f3ec] p-6 sm:p-7">
                <Icon className="h-6 w-6 text-red-700" aria-hidden="true" />
                <h3 className="mt-8 text-xl text-gray-950">{String(title)}</h3>
                <p className="mt-3 text-sm leading-6 text-gray-700">{String(text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-gray-300 bg-[#f7f3ec] px-5 py-16 sm:px-6 sm:py-20 lg:px-8" aria-labelledby="receive-heading">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">Your takeaways</p>
            <h2 id="receive-heading" className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">
              What you receive
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-gray-300 bg-[#fbf8f2] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <FileText className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">Internship offer letter (hard copy).</h3>
            </article>

            <article className="rounded-2xl border border-gray-300 bg-[#fbf8f2] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <ScrollText className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">Letter of recommendation — hard copy.</h3>
            </article>

            <article className="rounded-2xl border border-gray-300 bg-[#fbf8f2] p-6 shadow-[8px_8px_0_#d8cbb7] transition-transform hover:-translate-y-1 motion-reduce:transform-none sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center border-l-2 border-red-700 bg-white">
                <BadgeCheck className="h-5 w-5 text-red-700" aria-hidden="true" />
              </div>
              <h3 className="mt-6 text-xl leading-7 text-gray-950">
                Internship certificate with company official seal — hard copy.
              </h3>
            </article>
          </div>
        </div>
      </section>

      <section id="apply" className="scroll-mt-20 border-t border-gray-300 bg-[#fbf8f2] px-5 py-20 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.38fr_0.62fr] lg:gap-16">
          <aside>
            <p className="text-xs font-black uppercase tracking-[0.24em] text-red-700">Application</p>
            <h2 className="mt-3 text-4xl leading-tight tracking-[-0.03em] text-gray-950 sm:text-5xl">Show us your starting point.</h2>
            <p className="mt-5 max-w-md leading-7 text-gray-700">Share a few details and tell us what you want to learn. Fields marked with * are required.</p>
            <div className="mt-8 border-l-2 border-red-700 pl-5">
              <p className="text-sm font-bold text-gray-950">Application, not a payment</p>
              <p className="mt-1 text-sm text-gray-600">Submitting this form saves your application and does not collect the fee.</p>
            </div>
            <div className="mt-6 border-t border-gray-300 pt-5">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-gray-500">Program fee</p>
              <p className="mt-1 text-3xl font-black text-gray-950">₹1,200 total</p>
              <p className="mt-2 max-w-sm text-xs leading-5 text-gray-600">Employment opportunity is not promised or guaranteed; high performers may be considered for full-time roles.</p>
            </div>
          </aside>
          <div className="rounded-3xl border border-gray-300 bg-white p-5 shadow-[12px_12px_0_#e7ded1] sm:p-8">
            <InternshipApplicationForm />
          </div>
        </div>
      </section>
      <Footer />
    </main>
  )
}
