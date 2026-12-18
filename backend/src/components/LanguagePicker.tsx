"use client";
import { Languages } from "lucide-react";
import { useLab } from "@/lib/store";
import { LANGS } from "@/lib/i18n";
import { narrationActive, runNarration } from "@/lib/narrator";

export function setLanguage(code: string) {
  useLab.getState().set({ lang: code });
  try { localStorage.setItem("nl-lang", code); } catch {}
  const app = useLab.getState().app;
  if (app && narrationActive()) void runNarration(app.meta, { replay: true }); // restart in the new language
}

export function LanguagePicker({ className = "" }: { className?: string }) {
  const lang = useLab((s) => s.lang);
  return (
    <label className={`relative flex shrink-0 items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[11px] text-slate2 hover:border-cyan/60 hover:text-ink ${className}`} title="Narration & explanation language">
      <Languages className="size-3.5" />
      <select
        data-testid="language-picker"
        aria-label="Language"
        value={lang}
        onChange={(e) => setLanguage(e.target.value)}
        className="cursor-pointer appearance-none bg-transparent pr-1 text-[11px] text-ink outline-none"
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code} className="bg-deep text-ink">{l.native}{l.code !== "en" ? ` · ${l.name}` : ""}</option>
        ))}
      </select>
    </label>
  );
}
