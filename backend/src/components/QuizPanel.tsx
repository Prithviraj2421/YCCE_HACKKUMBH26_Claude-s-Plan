"use client";
import { motion } from "motion/react";
import { Check, X, ListChecks, Loader2, RotateCcw, Download, ChevronRight, Trophy, Target, Lightbulb, ArrowRight } from "lucide-react";
import { useLab } from "@/lib/store";
import { useQuiz, prepareQuiz, startQuiz, choose, nextQuestion, retakeQuiz, reportText } from "@/lib/quiz";

/** Short quiz on the topic just explained, then a learning report built from the answers (Groq only). */
export function QuizPanel() {
  const app = useLab((s) => s.app);
  const q = useQuiz();
  if (!app) return <Note>Generate a simulation first — a short quiz on the topic appears here once it has been explained.</Note>;

  if (q.phase === "idle" || q.appId !== app.id)
    return (
      <Center>
        <ListChecks className="size-8 text-cyan" />
        <p className="text-xs text-slate2">A 5-question check on <b className="text-ink">{app.meta.title}</b>, then a personal report.</p>
        <button onClick={() => void prepareQuiz(true)} className="rounded-md bg-cyan/15 px-4 py-2 text-xs font-medium text-cyan hover:bg-cyan/25">Prepare quiz</button>
      </Center>
    );
  if (q.phase === "loading") return <Center><Loader2 className="size-6 animate-spin text-cyan" /><p className="text-xs text-slate2">Writing questions about this topic…</p></Center>;
  if (q.phase === "error")
    return (
      <Center>
        <p className="max-w-[90%] text-xs text-red-300">{q.error}</p>
        <button onClick={retakeQuiz} className="rounded-md border border-line px-3 py-1.5 text-xs text-slate2 hover:border-cyan hover:text-ink"><RotateCcw className="mr-1 inline size-3" />Try again</button>
      </Center>
    );
  if (q.phase === "ready")
    return (
      <Center>
        <ListChecks className="size-8 text-cyan" />
        <div className="text-sm font-semibold text-ink">Quick check: {app.meta.title}</div>
        <p className="max-w-[85%] text-xs text-slate2">{q.questions.length} questions on what you just saw. You&apos;ll get instant feedback, then a report on what to improve.</p>
        <button data-testid="quiz-start" onClick={startQuiz} className="rounded-md bg-cyan px-5 py-2 text-xs font-semibold text-void hover:opacity-90">Start quiz <ArrowRight className="ml-1 inline size-3.5" /></button>
      </Center>
    );
  if (q.phase === "answering") return <Question />;
  if (q.phase === "grading") return <Center><Loader2 className="size-6 animate-spin text-cyan" /><p className="text-xs text-slate2">Score {q.score}/{q.questions.length} — writing your report…</p></Center>;
  return <Report />;
}

function Question() {
  const { questions, index, answers, revealed } = useQuiz();
  const item = questions[index];
  const chosen = answers[index];
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line px-3 py-2">
        {questions.map((qq, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < index || (i === index && revealed) ? (answers[i] === qq.correct ? "bg-emerald-400" : "bg-red-400") : i === index ? "bg-cyan" : "bg-line"}`} />
        ))}
      </div>
      <motion.div key={index} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        <div className="text-[10px] uppercase tracking-widest text-slate2">Question {index + 1} of {questions.length}{item.concept ? ` · ${item.concept}` : ""}</div>
        <div className="text-[14px] font-medium leading-snug text-ink">{item.q}</div>
        <div className="space-y-2">
          {item.options.map((o, i) => {
            const right = revealed && i === item.correct;
            const wrong = revealed && i === chosen && i !== item.correct;
            return (
              <button key={i} data-testid={`quiz-option-${i}`} disabled={revealed} onClick={() => choose(i)}
                className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${right ? "border-emerald-400 bg-emerald-400/10 text-ink" : wrong ? "border-red-400 bg-red-400/10 text-ink" : "border-line bg-panel/60 text-ink/90 hover:border-cyan"} ${revealed && !right && !wrong ? "opacity-60" : ""}`}>
                <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full border border-line text-[10px] text-slate2">{right ? <Check className="size-3 text-emerald-400" /> : wrong ? <X className="size-3 text-red-400" /> : String.fromCharCode(65 + i)}</span>
                <span>{o}</span>
              </button>
            );
          })}
        </div>
        {revealed && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={`rounded-lg border p-3 text-xs ${chosen === item.correct ? "border-emerald-400/40 bg-emerald-400/5" : "border-amber/40 bg-amber/5"}`}>
            <div className="mb-1 font-semibold text-ink">{chosen === item.correct ? "Correct!" : "Not quite."}</div>
            <div className="text-slate2">{item.explanation}</div>
          </motion.div>
        )}
      </motion.div>
      <div className="border-t border-line p-3">
        <button data-testid="quiz-next" disabled={!revealed} onClick={nextQuestion} className="w-full rounded-md bg-cyan py-2 text-xs font-semibold text-void hover:opacity-90 disabled:opacity-30">
          {index + 1 < questions.length ? <>Next question <ChevronRight className="inline size-3.5" /></> : "Finish & see my report"}
        </button>
      </div>
    </div>
  );
}

function Report() {
  const { report, score, questions, answers, model } = useQuiz();
  const title = useLab((s) => s.app?.meta.title);
  if (!report) return null;
  const pct = Math.round((score / Math.max(1, questions.length)) * 100);
  const download = () => {
    const blob = new Blob([reportText()], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `report-${(title ?? "topic").replace(/[^\w]+/g, "-").toLowerCase()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="h-full space-y-3 overflow-auto p-3" data-testid="quiz-report">
      <div className="flex items-center gap-3 rounded-lg border border-line bg-panel/60 p-3">
        <div className="relative grid size-14 shrink-0 place-items-center">
          <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--nl-line)" strokeWidth="3" /><circle cx="18" cy="18" r="15.5" fill="none" stroke={pct >= 80 ? "#34d399" : pct >= 50 ? "var(--nl-amber)" : "#f87171"} strokeWidth="3" strokeDasharray={`${pct * 0.974} 100`} strokeLinecap="round" /></svg>
          <span className="text-sm font-bold text-ink">{score}/{questions.length}</span>
        </div>
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-slate2">Learning report</div>
          <div className="truncate text-sm font-semibold text-ink">{title}</div>
          <div className="text-xs text-slate2">{report.verdict}</div>
        </div>
      </div>

      <Section icon={<Lightbulb className="size-3.5 text-cyan" />} title="What was explained"><p>{report.topicSummary}</p>
        {report.keyIdeas.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4">{report.keyIdeas.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      </Section>
      {report.strengths.length > 0 && <Section icon={<Trophy className="size-3.5 text-emerald-400" />} title="You understood"><ul className="list-disc space-y-1 pl-4">{report.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>}
      {report.improvements.length > 0 && (
        <Section icon={<Target className="size-3.5 text-amber" />} title="Where to improve">
          <div className="space-y-2">{report.improvements.map((x, i) => <div key={i}><div className="font-medium text-ink">{x.concept}</div><div>{x.advice}</div></div>)}</div>
        </Section>
      )}
      {report.nextSteps.length > 0 && <Section icon={<ArrowRight className="size-3.5 text-violet" />} title="Next steps"><ul className="list-disc space-y-1 pl-4">{report.nextSteps.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>}

      <details className="rounded-lg border border-line bg-panel/40 p-3 text-xs text-slate2">
        <summary className="cursor-pointer text-ink">Review answers</summary>
        <ol className="mt-2 space-y-2">
          {questions.map((qq, i) => (
            <li key={i}>
              <div className="text-ink">{i + 1}. {qq.q}</div>
              <div className={answers[i] === qq.correct ? "text-emerald-400" : "text-red-300"}>You: {answers[i] == null ? "(skipped)" : qq.options[answers[i]!]}</div>
              {answers[i] !== qq.correct && <div className="text-emerald-400">Correct: {qq.options[qq.correct]}</div>}
            </li>
          ))}
        </ol>
      </details>

      <div className="flex gap-2">
        <button onClick={download} className="flex-1 rounded-md bg-cyan/15 py-2 text-xs font-medium text-cyan hover:bg-cyan/25"><Download className="mr-1 inline size-3.5" />Download report</button>
        <button onClick={retakeQuiz} className="rounded-md border border-line px-3 text-xs text-slate2 hover:border-cyan hover:text-ink"><RotateCcw className="mr-1 inline size-3" />New quiz</button>
      </div>
      {model && <div className="nl-mono text-center text-[10px] text-slate2/70">questions & report by {model}</div>}
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-panel/40 p-3 text-xs leading-relaxed text-slate2">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink">{icon}{title}</div>
      {children}
    </div>
  );
}
const Center = ({ children }: { children: React.ReactNode }) => <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">{children}</div>;
const Note = ({ children }: { children: React.ReactNode }) => <div className="m-3 rounded-lg border border-line/70 bg-panel/50 p-3 text-xs text-slate2">{children}</div>;
