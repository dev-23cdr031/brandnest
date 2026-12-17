'use client'

import { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  BarChart3,
  Search,
  Slash,
  Square,
  Users,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'
import { TeamMemberAvatar } from '@/components/TeamMemberAvatar'
import { cn } from '@/lib/utils'

type Employee = {
  order: number
  name: string
  position: string
  employeeId: string
  department: string
}

const EMPLOYEES: Employee[] = [
  { order: 1, name: 'Dev Dharrshan', position: 'Founder & CEO & Director', employeeId: 'BN-CEO-001', department: 'Leadership' },
  { order: 2, name: 'Ranjani', position: 'CCO & Director', employeeId: 'BN-CCO-002', department: 'Leadership' },
  { order: 3, name: 'Ridhesha', position: 'CMO', employeeId: 'BN-CMO-003', department: 'Leadership' },
  { order: 4, name: 'Priyanka', position: 'CAO', employeeId: 'BN-CAO-004', department: 'Leadership' },
  { order: 5, name: 'Manju Sri', position: 'CFO', employeeId: 'BN-CFO-005', department: 'Leadership' },
  { order: 6, name: 'Ranjith', position: 'Full Stack Developer', employeeId: 'BN-FSD-006', department: 'Development' },
  { order: 7, name: 'Roshini', position: 'Full Stack Developer', employeeId: 'BN-FSD-007', department: 'Development' },
  { order: 8, name: 'Prakalya', position: 'Full Stack Developer', employeeId: 'BN-FSD-008', department: 'Development' },
  { order: 9, name: 'Rhea', position: 'Full Stack Developer & HR Manager', employeeId: 'BN-HR-009', department: 'Development & HR' },
  { order: 10, name: 'Devv Sharann', position: 'Full Stack Developer', employeeId: 'BN-FSD-010', department: 'Development' },
  { order: 11, name: 'Gokul Shankar', position: 'CRM', employeeId: 'BN-CRM-011', department: 'Client Relationship' },
  { order: 12, name: 'Divya J', position: 'CRM', employeeId: 'BN-CRM-012', department: 'Client Relationship' },
  { order: 13, name: 'Dhavanithi', position: 'HR', employeeId: 'BN-HR-013', department: 'Human Resources' },
  { order: 14, name: 'Pushparajan', position: 'CRM', employeeId: 'BN-CRM-014', department: 'Client Relationship' },
  { order: 15, name: 'Nadhin', position: 'CRM', employeeId: 'BN-CRM-015', department: 'Client Relationship' },
  { order: 16, name: 'Keerthi', position: 'CRM', employeeId: 'BN-CRM-016', department: 'Client Relationship' },
  { order: 17, name: 'Priyadharshini', position: 'Video Editor', employeeId: 'BN-VE-017', department: 'Video Editing' },
  { order: 18, name: 'Hariharan', position: 'Video Editor', employeeId: 'BN-VE-018', department: 'Video Editing' },
  { order: 19, name: 'Supriya', position: 'Video Editor', employeeId: 'BN-VE-019', department: 'Video Editing' },
  { order: 20, name: 'Gokula Varshini', position: 'CRM', employeeId: 'BN-CRM-020', department: 'Client Relationship' },
  { order: 21, name: 'Dhanusha', position: 'CRM', employeeId: 'BN-CRM-021', department: 'Client Relationship' },
  { order: 22, name: 'Varsha', position: 'Insta Influencer', employeeId: 'BN-IR-022', department: 'Instagram Influencer' },
  { order: 23, name: 'Nithya Sri', position: 'Insta Influencer', employeeId: 'BN-IR-023', department: 'Instagram Influencer' },
  { order: 24, name: 'Sajjan Rathin', position: 'Video Editor', employeeId: 'BN-VE-024', department: 'Video Editing' },
  { order: 25, name: 'Ruthraeshwaran', position: 'Video Editor', employeeId: 'BN-VE-025', department: 'Video Editing' },
].sort((a, b) => a.order - b.order)

const departmentStyles: Record<string, { bg: string; border: string; text: string }> = {
  Leadership: { bg: 'bg-red-500/10', border: 'border-red-500/30', text: 'text-red-400' },
  Development: { bg: 'bg-blue-500/10', border: 'border-blue-500/30', text: 'text-blue-400' },
  'Development & HR': { bg: 'bg-purple-500/10', border: 'border-purple-500/30', text: 'text-purple-400' },
  'Client Relationship': { bg: 'bg-sky-500/10', border: 'border-sky-500/30', text: 'text-sky-400' },
  'Human Resources': { bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400' },
  'Video Editing': { bg: 'bg-violet-500/10', border: 'border-violet-500/30', text: 'text-violet-400' },
  'Instagram Influencer': { bg: 'bg-pink-500/10', border: 'border-pink-500/30', text: 'text-pink-400' },
}

export default function AdminEmployeesPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [authError, setAuthError] = useState('')
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('all')

  useEffect(() => {
    let active = true

    const checkAuth = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser()

        if (error) throw error
        if (!user || !isAdminEmail(user.email)) {
          router.replace('/login')
          return
        }

        if (active) {
          setAuthorized(true)
          setChecking(false)
        }
      } catch (error) {
        if (active) {
          setAuthError(
            error instanceof Error
              ? error.message
              : 'Unable to verify your administrator access.',
          )
          setChecking(false)
        }
      }
    }

    void checkAuth()
    return () => {
      active = false
    }
  }, [router])

  const departments = useMemo(
    () => [...new Set(EMPLOYEES.map((e) => e.department))].sort(),
    [],
  )
  const filteredEmployees = useMemo(() => {
    return EMPLOYEES.filter((e) => {
      const query = search.trim().toLowerCase()
      const matchesSearch = [
        e.name,
        e.position,
        e.department,
        e.employeeId,
        String(e.order),
      ].some((value) => value.toLowerCase().includes(query))
      const matchesDepartment =
        departmentFilter === 'all' || e.department === departmentFilter
      return matchesSearch && matchesDepartment
    })
  }, [search, departmentFilter])

  const stats = useMemo(
    () => [
      { label: 'Total Employees', value: EMPLOYEES.length, icon: Users },
      { label: 'Leadership', value: EMPLOYEES.filter((e) => e.department === 'Leadership').length, icon: Square },
      { label: 'Development', value: EMPLOYEES.filter((e) => e.department.startsWith('Development')).length, icon: BarChart3 },
      { label: 'Client Relationship', value: EMPLOYEES.filter((e) => e.department === 'Client Relationship').length, icon: Users },
      { label: 'Human Resources', value: EMPLOYEES.filter((e) => e.department === 'Human Resources' || e.department === 'Development & HR').length, icon: Users },
      { label: 'Video Editing', value: EMPLOYEES.filter((e) => e.department === 'Video Editing').length, icon: Slash },
      { label: 'Instagram Influencer', value: EMPLOYEES.filter((e) => e.department === 'Instagram Influencer').length, icon: Users },
    ],
    [],
  )
  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-white/70">
          <BarChart3 className="h-6 w-6 animate-spin text-red-400" />
          Verifying admin access...
        </div>
      </main>
    )
  }

  if (authError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] px-4 text-white">
        <section
          role="alert"
          className="max-w-lg rounded-2xl border border-red-400/30 bg-red-950/30 p-6"
        >
          <h1 className="text-lg font-bold">Admin access could not be verified</h1>
          <p className="mt-2 text-sm text-white/70">
            The employee directory is unavailable until your access can be confirmed.
          </p>
          <p className="mt-3 break-words text-xs text-red-200/80">{authError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
          >
            Try again
          </button>
        </section>
      </main>
    )
  }

  if (!authorized) return null
  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0a0a0a]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 sm:py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Image
              src="/brandnest-logo.png"
              alt="Brandnest logo"
              width={44}
              height={44}
              className="h-9 w-9 shrink-0 rounded-full object-cover shadow-[0_0_30px_rgba(220,38,38,0.35)] sm:h-11 sm:w-11"
            />
            <div className="min-w-0">
              <p className="truncate text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-red-400 sm:text-[0.65rem] sm:tracking-[0.3em]">
                Brandnest Admin
              </p>
              <h1 className="truncate text-base font-black leading-tight text-white sm:text-xl">
                Employee Directory
              </h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Link
              href="/admin"
              aria-label="Back to admin dashboard"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 sm:px-4"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back to Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Stats */}
        <div className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:rounded-3xl sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[0.65rem] font-semibold leading-tight text-white/55 sm:text-xs">{stat.label}</p>
                  <p className="text-xl font-black text-white sm:text-2xl">{stat.value}</p>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-white sm:h-9 sm:w-9 sm:rounded-xl">
                  <stat.icon className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
              </div>
            </div>
          ))}
        </div>
        {/* Search + department filter */}
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="relative flex-1 max-w-md">
            <label htmlFor="employee-search" className="sr-only">
              Search employees by name, job title, department, employee ID, or order
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -mt-2.5 h-4 w-4 text-white/50"
            />
            <input
              id="employee-search"
              aria-controls="employee-results"
              type="text"
              placeholder="Search name, title, department, ID, or order..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/40 py-2.5 pl-10 pr-4 text-sm text-white outline-none transition placeholder:text-white/40 focus-visible:border-red-400 focus-visible:ring-2 focus-visible:ring-red-400/30"
            />
          </div>
          <div
            role="group"
            aria-label="Filter employees by department"
            className="flex w-full flex-wrap gap-2 sm:w-auto lg:ml-4"
          >
            <button
              type="button"
              aria-pressed={departmentFilter === 'all'}
              onClick={() => setDepartmentFilter('all')}
              className={cn(
                'flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400',
                departmentFilter === 'all'
                  ? 'border-white bg-white text-black hover:bg-white/90'
                  : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/10',
              )}
            >
              <Users aria-hidden="true" className="h-3.5 w-3.5" /> All departments
            </button>
            {departments.map((dept) => (
              <button
                key={dept}
                type="button"
                aria-pressed={departmentFilter === dept}
                onClick={() => setDepartmentFilter(dept)}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400',
                  departmentFilter === dept
                    ? 'border-red-400/60 bg-red-500/15 text-red-200'
                    : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/10',
                )}
              >
                {dept}
              </button>
            ))}
          </div>
        </div>

        <p role="status" aria-live="polite" className="mb-4 text-sm text-white/60">
          {filteredEmployees.length === 1
            ? `Showing 1 employee of ${EMPLOYEES.length}`
            : `Showing ${filteredEmployees.length} employees of ${EMPLOYEES.length}`}
        </p>

        {filteredEmployees.length === 0 ? (
          <section
            id="employee-results"
            className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-14 text-center"
          >
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-white/35" />
            <h2 className="mt-4 text-lg font-bold text-white">No employees found</h2>
            <p className="mt-2 text-sm text-white/60">
              Try a different name, title, department, employee ID, or order number.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setDepartmentFilter('all')
              }}
              className="mt-5 rounded-lg border border-red-400/40 px-4 py-2 text-sm font-semibold text-red-200 transition hover:bg-red-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
            >
              Clear filters
            </button>
          </section>
        ) : (
          <section
            id="employee-results"
            aria-label="Employee results"
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          >
            {filteredEmployees.map((employee) => {
              const style = departmentStyles[employee.department]
              return (
                <article
                  key={employee.employeeId}
                  aria-labelledby={`employee-${employee.order}`}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition duration-200 hover:-translate-y-0.5 hover:border-red-400/30 hover:bg-white/[0.055]"
                >
                  <div className="absolute inset-y-0 left-0 w-1 bg-red-500/60 opacity-70 transition group-hover:opacity-100" />
                  <div className="flex items-start gap-4">
                    <span
                      aria-label={`Order ${employee.order}`}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-400/25 bg-red-500/10 font-mono text-lg font-bold tabular-nums text-red-200"
                    >
                      {String(employee.order).padStart(2, '0')}
                    </span>
                    <TeamMemberAvatar
                      name={employee.name}
                      className="h-12 w-12 rounded-full border border-white/10"
                    />
                    <div className="min-w-0 flex-1 pt-0.5">
                      <h2
                        id={`employee-${employee.order}`}
                        className="truncate text-base font-bold text-white"
                      >
                        {employee.name}
                      </h2>
                      <p className="mt-1 text-sm leading-5 text-white/65">
                        {employee.position}
                      </p>
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold',
                        style?.bg ?? 'bg-white/10',
                        style?.border ?? 'border-white/20',
                        style?.text ?? 'text-white/75',
                      )}
                    >
                      {employee.department}
                    </span>
                    <span className="font-mono text-xs font-medium tracking-wide text-white/55">
                      {employee.employeeId}
                    </span>
                  </div>
                </article>
              )
            })}
          </section>
        )}
      </div>
    </main>
  )
}