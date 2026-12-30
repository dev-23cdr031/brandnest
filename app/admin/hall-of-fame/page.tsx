import Link from 'next/link'
import Image from 'next/image'
import {
  ArrowLeft,
  Check,
  Crown,
  Medal,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react'

export default function HallOfFamePage() {
  return (
    <>
      <header className="border-b border-white/10 bg-[#080807]">
        <nav aria-label="Public navigation" className="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-sm text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            <Image
              src="/brandnest-logo.png"
              alt="Brandnest logo"
              width={40}
              height={40}
              className="h-10 w-10 rounded-full object-cover"
            />
            <span className="text-lg font-bold tracking-wide">Brandnest</span>
          </Link>
          <span className="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-amber-200/75">
            Hall of Fame
          </span>
        </nav>
      </header>
      <main className="min-h-screen overflow-hidden bg-[#080807] text-white">
      <div className="mx-auto max-w-[1440px] px-4 pb-14 pt-7 sm:px-6 sm:pt-10 lg:px-8">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.28em] text-amber-200/75">Recognition archive</p>
            <p className="mt-1 text-sm text-white/65">A record of exceptional work at Brandnest.</p>
          </div>
          <Link
            href="/services"
            aria-label="Back to Services"
            className="inline-flex items-center gap-2 border border-amber-100/20 bg-black/20 px-3 py-2 text-sm font-semibold text-white/80 transition-colors hover:border-amber-300/45 hover:bg-amber-100/[0.05] hover:text-amber-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Services</span>
          </Link>
        </div>

        <section
          aria-labelledby="winner-name"
          className="relative isolate overflow-hidden border border-amber-100/15 bg-[#12110e] shadow-[0_35px_110px_rgba(0,0,0,0.42)]"
        >
          <div
            className="pointer-events-none absolute inset-0 -z-10 opacity-90"
            style={{
              background:
                'radial-gradient(ellipse at 80% 48%, rgba(196, 146, 55, 0.18), transparent 34%), radial-gradient(ellipse at 0% 100%, rgba(154, 31, 31, 0.13), transparent 38%)',
            }}
            aria-hidden="true"
          />
          <div className="grid min-h-[430px] lg:grid-cols-[1.25fr_0.75fr]">
            <div className="relative flex flex-col justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-16">
              <div className="mb-9 inline-flex w-fit items-center gap-2 border border-amber-200/20 bg-black/25 px-3 py-2 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-amber-100">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span className="whitespace-nowrap">Season 1</span>
                <span className="text-white/50">/</span>
                <span>Individual Champion</span>
              </div>

              <div className="mb-4 flex items-center gap-3 text-amber-100/80">
                <span className="h-px w-8 bg-amber-300/50" aria-hidden="true" />
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.3em]">The season’s honoree</p>
              </div>
              <h2
                id="winner-name"
                className="max-w-3xl font-serif text-5xl font-medium leading-[0.98] tracking-[-0.045em] text-[#fffaf0] sm:text-7xl lg:text-[6.5rem]"
              >
                Ranjani <span className="text-amber-200">P</span>
              </h2>
              <p className="mt-6 max-w-md text-sm leading-6 text-[#f4ede0]/85 sm:text-base">
                Recognized as Brandnest’s verified individual winner for <span className="whitespace-nowrap">Season 1</span>.
              </p>

              <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-5">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#f4ede0]/90">
                  <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  Verified winner record
                </div>
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#f4ede0]/80">
                  <Crown className="h-4 w-4 text-amber-300/75" aria-hidden="true" />
                  Individual recognition
                </div>
              </div>
            </div>

            <div className="relative flex min-h-[260px] items-center justify-center border-t border-amber-100/10 px-6 py-9 lg:border-l lg:border-t-0">
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at center, rgba(216, 173, 90, 0.13), transparent 54%)',
                }}
                aria-hidden="true"
              />
              <div className="relative flex h-60 w-60 flex-col items-center justify-center rounded-full border border-amber-100/20 bg-[radial-gradient(circle_at_50%_35%,rgba(255,244,215,0.08),rgba(7,7,6,0.7)_68%)] shadow-[inset_0_0_45px_rgba(218,175,93,0.07),0_0_75px_rgba(202,157,72,0.08)] sm:h-72 sm:w-72">
                <div className="absolute inset-3 rounded-full border border-dashed border-amber-100/10" aria-hidden="true" />
                <Trophy className="mb-2 h-6 w-6 text-amber-200/80" strokeWidth={1.4} aria-hidden="true" />
                <p className="font-serif text-[5.8rem] font-medium leading-none tracking-[-0.08em] text-[#f5dfad] sm:text-[7rem]">
                  132
                </p>
                <p className="mt-3 text-[0.65rem] font-bold uppercase tracking-[0.34em] text-amber-100/85">Points</p>
                <span className="absolute -right-1 top-12 flex h-9 w-9 items-center justify-center rounded-full border border-amber-100/20 bg-[#17140e] text-amber-200 shadow-lg" aria-hidden="true">
                  <Medal className="h-4 w-4" />
                </span>
              </div>
            </div>
          </div>
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-200/65 to-transparent" aria-hidden="true" />
        </section>

        <section aria-labelledby="champion-records" className="mt-8">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-amber-200/55">Official archive</p>
              <h2 id="champion-records" className="mt-1 font-serif text-2xl text-[#fffaf0] sm:text-3xl">Season 1 champion records</h2>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <article className="hof-reveal hof-panel flex flex-col border border-amber-100/15 bg-[#10100e] transition-[border-color,background-color,transform] duration-300 hover:-translate-y-0.5 hover:border-amber-100/30 hover:bg-[#13120e]">
              <header className="flex items-center gap-3 border-b border-white/[0.08] px-5 py-5 sm:px-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-amber-100/15 bg-amber-100/[0.05]">
                  <Crown className="h-5 w-5 text-amber-200" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.22em] text-amber-200/65">Individual Champion</p>
                  <h3 className="mt-1 font-serif text-2xl text-white">Ranjani P</h3>
                </div>
              </header>
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">Season 1 individual champion record</caption>
                <tbody className="divide-y divide-white/[0.08]">
                  <tr>
                    <th scope="row" className="w-[42%] px-5 py-4 text-sm font-normal text-white/45 sm:px-6">Season</th>
                    <td className="px-5 py-4 text-sm font-medium text-white/90 sm:px-6">Season 1</td>
                  </tr>
                  <tr>
                    <th scope="row" className="w-[42%] px-5 py-4 text-sm font-normal text-white/45 sm:px-6">Category</th>
                    <td className="px-5 py-4 text-sm font-medium text-white/90 sm:px-6">Individual Champion</td>
                  </tr>
                  <tr>
                    <th scope="row" className="w-[42%] px-5 py-4 text-sm font-normal text-white/45 sm:px-6">Honoree</th>
                    <td className="px-5 py-4 text-sm font-medium text-white/90 sm:px-6">Ranjani P</td>
                  </tr>
                  <tr className="bg-amber-100/[0.025]">
                    <th scope="row" className="w-[42%] px-5 py-5 text-sm font-normal text-amber-100/65 sm:px-6">Score</th>
                    <td className="px-5 py-5 sm:px-6">
                      <span className="font-serif text-3xl font-medium text-[#f5dfad]">132</span>
                      <span className="ml-2 text-xs font-semibold uppercase tracking-[0.16em] text-amber-100/55">points</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <footer className="mt-auto flex items-center gap-2 border-t border-white/[0.08] px-5 py-4 text-xs font-medium text-emerald-200/75 sm:px-6">
                <Check className="h-4 w-4" aria-hidden="true" />
                Verified winner record
              </footer>
            </article>

            <article className="hof-reveal hof-delay hof-panel flex flex-col border border-amber-100/15 bg-[#10100e] transition-[border-color,background-color,transform] duration-300 hover:-translate-y-0.5 hover:border-amber-100/30 hover:bg-[#13120e]">
              <header className="flex items-center gap-3 border-b border-white/[0.08] px-5 py-5 sm:px-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-amber-100/15 bg-amber-100/[0.05]">
                  <Trophy className="h-5 w-5 text-amber-200" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.22em] text-amber-200/65">Champion Team</p>
                  <h3 className="mt-1 font-serif text-2xl text-white">Team 1</h3>
                </div>
              </header>
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">Season 1 champion team record</caption>
                <tbody className="divide-y divide-white/[0.08]">
                  <tr>
                    <th scope="row" className="w-[42%] px-5 py-4 text-sm font-normal text-white/45 sm:px-6">Season</th>
                    <td className="px-5 py-4 text-sm font-medium text-white/90 sm:px-6">Season 1</td>
                  </tr>
                  <tr>
                    <th scope="row" className="w-[42%] px-5 py-4 text-sm font-normal text-white/45 sm:px-6">Category</th>
                    <td className="px-5 py-4 text-sm font-medium text-white/90 sm:px-6">Champion Team</td>
                  </tr>
                  <tr className="bg-amber-100/[0.025]">
                    <th scope="row" className="w-[42%] px-5 py-5 text-sm font-normal text-amber-100/65 sm:px-6">Team</th>
                    <td className="px-5 py-5 sm:px-6">
                      <span className="font-serif text-3xl font-medium text-[#f5dfad]">Team 1</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <footer className="mt-auto flex items-center gap-2 border-t border-white/[0.08] px-5 py-4 text-xs font-medium text-emerald-200/75 sm:px-6">
                <Check className="h-4 w-4" aria-hidden="true" />
                Verified team record
              </footer>
            </article>
          </div>
        </section>

        <style>{`
          @keyframes hof-reveal {
            from { opacity: 0; transform: translateY(12px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .hof-reveal {
            animation: hof-reveal 600ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }
          .hof-delay {
            animation-delay: 90ms;
          }
          @media (prefers-reduced-motion: reduce) {
            .hof-reveal,
            .hof-delay,
            .hof-panel {
              animation: none !important;
              transition: none !important;
            }
            .hof-panel:hover,
            .hof-arrow {
              transform: none !important;
            }
          }
        `}</style>

      </div>
      </main>
    </>
  )
}
