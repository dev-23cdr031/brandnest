'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'

export function Navbar() {
  const [isOpen, setIsOpen] = useState(false)
  const pathname = usePathname()

  const navLinks = [
    { href: '/services', label: 'Services' },
    { href: '/about', label: 'About' },
    { href: '/team', label: 'Team' },
    { href: '/contact', label: 'Contact' },
    { href: '/products', label: 'Products' },
    { href: '/my-orders', label: 'My Orders' },
    { href: '/careers', label: 'Apply Now', cta: true },
    { href: '/signup', label: 'Sign Up' },
  ]

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-gray-200 bg-[#fffdfb] shadow-sm">
      <nav aria-label="Primary navigation" className="mx-auto w-full px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600"
          >
            <Image
              src="/brandnest-logo.png"
              alt="Brandnest logo"
              width={36}
              height={36}
              className="h-9 w-9 rounded-full object-cover"
            />
            <span className="gradient-text text-xl font-bold sm:text-2xl">Brandnest</span>
          </Link>

          <div className="hidden items-center gap-3 lg:flex xl:gap-5">
            {navLinks.map((link) => {
              const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`)

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={
                    link.cta
                      ? `shrink-0 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                          isActive ? 'ring-2 ring-red-300 ring-offset-2' : ''
                        }`
                      : `shrink-0 whitespace-nowrap border-b-2 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                          isActive
                            ? 'border-red-600 text-gray-950'
                            : 'border-transparent text-gray-800 hover:border-red-300 hover:text-red-700'
                        }`
                  }
                >
                  {link.label}
                </Link>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => setIsOpen((open) => !open)}
            aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isOpen}
            aria-controls="mobile-navigation"
            className="rounded-lg p-2 text-gray-900 transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 lg:hidden"
          >
            {isOpen ? <X aria-hidden="true" size={24} /> : <Menu aria-hidden="true" size={24} />}
          </button>
        </div>

        <div
          id="mobile-navigation"
          className={`absolute inset-x-0 top-16 max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-gray-200 bg-[#fffdfb] px-4 py-3 shadow-lg sm:px-6 lg:hidden ${
            isOpen ? '' : 'hidden'
          }`}
        >
          <div className="flex flex-col items-start gap-1">
            {navLinks.map((link) => {
              const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`)

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setIsOpen(false)}
                  className={
                    link.cta
                      ? `mt-1 inline-flex min-h-11 items-center rounded-full bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                          isActive ? 'ring-2 ring-red-300 ring-offset-2' : ''
                        }`
                      : `inline-flex min-h-11 items-center border-b-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                          isActive
                            ? 'border-red-600 text-gray-950'
                            : 'border-transparent text-gray-800 hover:border-red-300 hover:text-red-700'
                        }`
                  }
                >
                  {link.label}
                </Link>
              )
            })}
          </div>
        </div>
      </nav>
    </header>
  )
}
