import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { brand, nav } from '@/config/brand'
import { cx } from '@/components/ui'
import { EASE } from '@/components/motion'

export function Logo({ className }: { className?: string }) {
  return (
    <a href="#top" className={cx('group flex items-center gap-2.5', className)} aria-label={`${brand.name} — home`}>
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden className="text-porcelain">
        <circle cx="16" cy="16" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <ellipse
          cx="16"
          cy="16"
          rx="13"
          ry="4.4"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="1.1"
          transform="rotate(-28 16 16)"
          className="origin-center transition-transform duration-700 ease-[var(--ease-cinema)] group-hover:rotate-[32deg]"
        />
        <circle cx="16" cy="16" r="2" fill="currentColor" />
      </svg>
      <span className="text-[1.02rem] font-medium tracking-[-0.02em]">{brand.name}</span>
    </a>
  )
}

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.2, ease: EASE, delay: 0.4 }}
      className={cx(
        'fixed inset-x-0 top-0 z-50 transition-[background,border-color,backdrop-filter] duration-700',
        scrolled ? 'border-b border-hairline/70 bg-obsidian/70 backdrop-blur-md' : 'border-b border-transparent',
      )}
    >
      <nav className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-6 md:px-10 lg:px-14" aria-label="Primary">
        <Logo />
        <ul className="hidden items-center gap-9 md:flex">
          {nav.map((n) => (
            <li key={n.href}>
              <a
                href={n.href}
                className="relative text-[0.84rem] text-stone transition-colors duration-300 hover:text-porcelain after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-accent/70 after:transition-transform after:duration-500 hover:after:scale-x-100"
              >
                {n.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3">
          <a
            href={brand.studioHref}
            className="hidden h-9 items-center rounded-full border border-hairline px-4 text-[0.82rem] text-porcelain transition-colors duration-300 hover:border-stone/60 hover:bg-white/[0.04] md:inline-flex"
          >
            Enter Studio
          </a>
          <button
            className="flex h-9 w-9 flex-col items-center justify-center gap-[5px] md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <span className={cx('h-px w-5 bg-porcelain transition-transform duration-500', open && 'translate-y-[3px] rotate-45')} />
            <span className={cx('h-px w-5 bg-porcelain transition-transform duration-500', open && '-translate-y-[3px] -rotate-45')} />
          </button>
        </div>
      </nav>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="border-t border-hairline bg-obsidian/95 px-6 pb-8 pt-4 backdrop-blur-md md:hidden"
        >
          <ul className="flex flex-col">
            {[...nav, { label: 'Enter Studio', href: brand.studioHref }].map((n) => (
              <li key={n.href}>
                <a href={n.href} onClick={() => setOpen(false)} className="block border-b border-hairline/60 py-4 font-serif text-3xl">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </motion.div>
      )}
    </motion.header>
  )
}
