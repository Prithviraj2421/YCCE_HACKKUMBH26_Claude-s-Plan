import { lazy, Suspense } from 'react'
import { Navbar } from '@/components/layout/Navbar'
import { Footer } from '@/components/layout/Footer'
import { CinematicHero } from '@/components/landing/CinematicHero'
import { useSmoothScroll } from '@/hooks/useSmoothScroll'

// Below-the-fold sections are code-split so the hero paints fast.
const ProductReveal = lazy(() => import('@/components/landing/ProductReveal'))
const StemExplorer = lazy(() => import('@/components/landing/StemExplorer'))
const Capabilities = lazy(() => import('@/components/landing/Capabilities'))
const QuestionToExperience = lazy(() => import('@/components/landing/QuestionToExperience'))
const IntelligenceArchitecture = lazy(() => import('@/components/landing/IntelligenceArchitecture'))
const StudioPreview = lazy(() => import('@/components/landing/StudioPreview'))
const FinalCTA = lazy(() => import('@/components/landing/FinalCTA'))

export default function App() {
  useSmoothScroll()
  return (
    <div className="grain relative">
      <a href="#experience" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-porcelain focus:px-4 focus:py-2 focus:text-obsidian">
        Skip to content
      </a>
      <Navbar />
      <main>
        <CinematicHero />
        <Suspense fallback={<div className="h-screen" />}>
          <ProductReveal />
          <StemExplorer />
          <Capabilities />
          <QuestionToExperience />
          <IntelligenceArchitecture />
          <StudioPreview />
          <FinalCTA />
        </Suspense>
      </main>
      <Footer />
    </div>
  )
}
