"use client";
import { Moon, Sun } from "lucide-react";
import { useLab } from "@/lib/store";
import { runtimeHost } from "@/lib/runtime/host";

/** Applies the theme to the host UI and to the running sandbox (scene, plots, labels) without reload. */
export function applyTheme(theme: "dark" | "light") {
  const html = document.documentElement;
  html.classList.toggle("light", theme === "light");
  html.classList.toggle("dark", theme === "dark");
  useLab.getState().set({ theme });
  try { localStorage.setItem("nl-theme", theme); } catch {}
  runtimeHost.get()?.send("theme", { theme }).catch(() => {});
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useLab((s) => s.theme);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      data-testid="theme-toggle"
      onClick={() => applyTheme(next)}
      className={`flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-[11px] text-slate2 hover:border-cyan/60 hover:text-ink ${className}`}
      title={`Switch to ${next} mode`}
      aria-label={`Switch to ${next} mode`}
    >
      {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
      <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
    </button>
  );
}
