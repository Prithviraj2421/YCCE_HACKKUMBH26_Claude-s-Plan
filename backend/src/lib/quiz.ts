"use client";
// Post-visualization quiz + learning report (server: /api/quiz, Groq only — never Gemini).
// Questions are prepared in the background once the walkthrough finishes, so the quiz opens instantly.
import { create } from "zustand";
import { useLab } from "./store";

export interface QuizQuestion { q: string; options: string[]; correct: number; explanation: string; concept: string }
export interface QuizReport {
  topicSummary: string; keyIdeas: string[]; strengths: string[];
  improvements: { concept: string; advice: string }[]; nextSteps: string[]; verdict: string;
}
type Phase = "idle" | "loading" | "ready" | "answering" | "grading" | "report" | "error";
interface QuizState {
  appId: string | null; lang: string; phase: Phase; error: string | null; model: string | null;
  questions: QuizQuestion[]; answers: (number | null)[]; index: number; revealed: boolean;
  report: QuizReport | null; score: number; seen: boolean; ts: number;
}
const blank = { phase: "idle" as Phase, error: null, model: null, questions: [], answers: [], index: 0, revealed: false, report: null, score: 0, seen: false, ts: 0 };
export const useQuiz = create<QuizState>(() => ({ appId: null, lang: "en", ...blank }));
const Q = () => useQuiz.getState();
const set = (p: Partial<QuizState>) => useQuiz.setState(p);

/** Everything the quiz/report needs to know about the topic that was just explained (real live values). */
function topicPayload() {
  const s = useLab.getState();
  const m = s.app?.meta;
  if (!m) return null;
  return {
    title: m.title, concept: m.concept, summary: m.summary, domain: m.domain,
    explanation: [m.narration?.intro, ...Object.values(m.narration?.parameters ?? {})].filter(Boolean),
    equations: m.equations.map((e) => e.latex), assumptions: m.assumptions,
    parameters: s.specs.map((p) => ({ label: p.label, unit: p.unit, min: p.min, max: p.max, value: s.params[p.id], description: p.description })),
    measurements: Object.values(s.mspecs).map((x) => ({ label: x.label, unit: x.unit, value: s.measurements[x.id], description: x.description })),
  };
}

async function post(body: unknown) {
  const r = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.missing?.includes("GROQ_API_KEY") ? "Quiz needs GROQ_API_KEY in .env.local (it runs on Groq only)." : j.message || `Quiz service error (HTTP ${r.status})`);
  return j;
}

/** Generate questions for the current app (no-op if already prepared for this app + language). */
// Announce "quiz ready" once per generated app (not per remount / rerender / language switch).
const announced = new Set<string>();

export async function prepareQuiz(force = false) {
  const s = useLab.getState();
  const app = s.app;
  const topic = topicPayload();
  if (!app || !topic) return;
  if (!force && Q().appId === app.id && Q().lang === s.lang && Q().phase !== "error" && Q().phase !== "idle") return;
  const ts = Date.now();
  useQuiz.setState({ appId: app.id, lang: s.lang, ...blank, phase: "loading", ts });
  try {
    const j = await post({ phase: "questions", topic, lang: s.lang, count: 5 });
    if (Q().ts !== ts) return; // superseded by a newer request
    set({ phase: "ready", questions: j.questions, answers: j.questions.map(() => null), model: j.model });
    s.log("professor", `Quiz ready: ${j.questions.length} questions (${j.model})`);
    if (!announced.has(app.id)) {
      announced.add(app.id);
      useLab.getState().addMsg({ role: "system", content: "Quiz ready: open the Quiz tab for a 5-question check on this topic and a personal report." });
    }
  } catch (e) {
    if (Q().ts !== ts) return;
    set({ phase: "error", error: (e as Error).message });
  }
}

export function startQuiz() { set({ phase: "answering", index: 0, revealed: false, seen: true }); }
export function choose(i: number) {
  const { index, answers, revealed } = Q();
  if (revealed) return;
  const a = [...answers]; a[index] = i;
  set({ answers: a, revealed: true });
}
export function nextQuestion() {
  const { index, questions } = Q();
  if (index + 1 < questions.length) set({ index: index + 1, revealed: false });
  else void finishQuiz();
}

/** Score locally (exact), then ask Groq for the written report based on the real answers. */
export async function finishQuiz() {
  const { questions, answers } = Q();
  const score = questions.reduce((n, q, i) => n + (answers[i] === q.correct ? 1 : 0), 0);
  set({ phase: "grading", score });
  const topic = topicPayload();
  try {
    const j = await post({ phase: "report", topic, lang: useLab.getState().lang, results: questions.map((q, i) => ({ q: q.q, options: q.options, correct: q.correct, chosen: answers[i], concept: q.concept })) });
    set({ phase: "report", report: j.report, score: j.score });
    useLab.getState().log("professor", `Quiz report: ${j.score}/${j.total}`, j.report);
  } catch (e) {
    set({ phase: "error", error: (e as Error).message });
  }
}

export function retakeQuiz() { void prepareQuiz(true); }

/** Plain-text report the learner can download/share. */
export function reportText() {
  const { report, score, questions, answers } = Q();
  const title = useLab.getState().app?.meta.title ?? "Topic";
  if (!report) return "";
  const lines = [
    `Learning report — ${title}`, `Date: ${new Date().toLocaleString()}`, `Score: ${score}/${questions.length}`, "",
    "What was explained", report.topicSummary, "",
    "Key ideas", ...report.keyIdeas.map((x) => `- ${x}`), "",
    ...(report.strengths.length ? ["Strengths", ...report.strengths.map((x) => `- ${x}`), ""] : []),
    ...(report.improvements.length ? ["To improve", ...report.improvements.map((x) => `- ${x.concept}: ${x.advice}`), ""] : []),
    "Next steps", ...report.nextSteps.map((x) => `- ${x}`), "",
    "Answers",
    ...questions.flatMap((q, i) => [
      `${i + 1}. ${q.q}`,
      `   Your answer: ${answers[i] == null ? "(skipped)" : q.options[answers[i]!]}${answers[i] === q.correct ? " ✓" : " ✗"}`,
      ...(answers[i] === q.correct ? [] : [`   Correct: ${q.options[q.correct]}`]),
      `   Why: ${q.explanation}`,
    ]),
    "", report.verdict,
  ];
  return lines.join("\n");
}
