import { brand, nav } from '@/config/brand'
import { Container } from '@/components/ui'
import { Logo } from './Navbar'

export function Footer() {
  return (
    <footer className="relative border-t border-hairline bg-obsidian">
      <Container className="grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-5">
          <Logo />
          <p className="max-w-[34ch] text-sm leading-relaxed text-stone">
            An interactive, visual approach to STEM learning — questions become explorable experiences.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <span className="annot">Explore</span>
          <ul className="flex flex-col gap-2.5 text-sm">
            {nav.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="text-stone transition-colors hover:text-porcelain">
                  {n.label}
                </a>
              </li>
            ))}
            <li>
              <a href={brand.studioHref} className="text-stone transition-colors hover:text-porcelain">
                Studio preview
              </a>
            </li>
          </ul>
        </div>
        <div className="flex flex-col gap-4">
          <span className="annot">Project</span>
          <ul className="flex flex-col gap-2.5 text-sm text-stone">
            <li>{brand.project.event}</li>
            <li>
              {brand.project.domain} · Problem statement {brand.project.problem}
            </li>
            <li className="text-ash">Prototype landing page — demos are scripted and run locally in your browser.</li>
          </ul>
        </div>
      </Container>
      <Container className="flex flex-col justify-between gap-3 border-t border-hairline/60 py-6 md:flex-row">
        <span className="annot text-ash">
          {brand.name} — working name · {new Date().getFullYear()}
        </span>
        <span className="annot text-ash">{brand.tagline}</span>
      </Container>
    </footer>
  )
}
