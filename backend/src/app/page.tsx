"use client";
import { AnimatePresence, motion } from "motion/react";
import { useLab, savedPreferences } from "@/lib/store";
import { Home } from "@/components/Home";
import { Lab } from "@/components/Lab";
import { installDevHook } from "@/lib/devhook";
import { applyTheme } from "@/components/ThemeToggle";
import { useEffect } from "react";

export default function Page() {
  useEffect(() => { installDevHook(); const pref = savedPreferences(); useLab.getState().set({ voiceOn: pref.voiceOn, lang: pref.lang }); applyTheme(pref.theme); }, []);
  const view = useLab((s) => s.view);
  const hasApp = useLab((s) => !!s.app || s.status !== "idle");
  return (
    <main className="h-full w-full">
      <AnimatePresence mode="wait">
        {view === "home" ? (
          <motion.div key="home" className="h-full" exit={{ opacity: 0, scale: 1.02, transition: { duration: 0.35 } }}><Home /></motion.div>
        ) : (
          <motion.div key="lab" className="h-full" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.4 } }}>{hasApp && <Lab />}</motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
