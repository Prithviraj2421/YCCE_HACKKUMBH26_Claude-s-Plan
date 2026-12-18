// Post-visualization quiz + learning report. Groq ONLY (never Gemini) to save Gemini quota.
//   POST {phase:"questions", topic, lang} → {questions:[{q, options[4], correct, explanation, concept}]}
//   POST {phase:"report", topic, lang, results:[{q, options, correct, chosen, concept}]} → report JSON
import { z } from "zod";
import { completeGroq, groqErrorResponse } from "@/lib/server/groq";
import { extractJson } from "@/lib/server/llm";
import { langInfo } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 60;

const Question = z.object({
  q: z.string().min(5),
  options: z.array(z.string().min(1)).length(4),
  correct: z.number().int().min(0).max(3),
  explanation: z.string().default(""),
  concept: z.string().default(""),
});
const Report = z.object({
  topicSummary: z.string(),
  keyIdeas: z.array(z.string()).default([]),
  strengths: z.array(z.string()).default([]),
  improvements: z.array(z.object({ concept: z.string(), advice: z.string() })).default([]),
  nextSteps: z.array(z.string()).default([]),
  verdict: z.string().default(""),
});

const langLine = (code: string) => {
  const l = langInfo(code);
  return l.code === "en" ? "Write in simple English." : `Write ALL learner-facing text in ${l.name} (${l.native}, native script). Keep numbers, units, symbols and formulas as they are. JSON keys stay in English.`;
};

const QUESTIONS_SYSTEM = (n: number, lang: string) => `You write a short quiz for a school/college learner who just watched an interactive simulation being explained.
Write exactly ${n} multiple-choice questions about THIS topic, based on the explanation and the live experiment data given.
- Mix: 2 concept checks, 1–2 cause→effect questions ("if you increase X, what happens to Y?") using the actual parameters, 1 question that uses a real number from the live measurements, 1 common-misconception trap.
- 4 options each, exactly one correct, plausible distractors, options short. Vary the position of the correct option.
- explanation: one or two sentences saying why the right answer is right. concept: 2–4 word tag for the idea tested.
- Never invent experiment values; only use numbers given in the data.
${langLine(lang)}
Return ONLY JSON: {"questions":[{"q":"","options":["","","",""],"correct":0,"explanation":"","concept":""}]}`;

const REPORT_SYSTEM = (lang: string) => `You are a kind, precise teacher writing a short learning report after a quiz on a topic the learner just explored in a simulation.
Use the topic info and the learner's actual answers (with the correct ones). Be specific to the questions they got wrong; do not invent results.
- topicSummary: 2–3 sentences recapping what the simulation explained.
- keyIdeas: 3–4 short bullet ideas the learner should remember.
- strengths: what they clearly understood (from correct answers). Empty if none.
- improvements: one item per weak concept (from wrong answers): concept + concrete advice, ideally "try this in the simulation: change <parameter> and watch <measurement>" — ONLY name parameters and measurements that are listed in the topic data; if the idea cannot be tried with them, give revision advice instead.
- nextSteps: 2–3 short suggestions (what to explore or revise next).
- verdict: one encouraging sentence matching the score.
${langLine(lang)}
Return ONLY JSON: {"topicSummary":"","keyIdeas":[],"strengths":[],"improvements":[{"concept":"","advice":""}],"nextSteps":[],"verdict":""}`;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.topic !== "object") return Response.json({ error: "bad-request" }, { status: 400 });
  const lang = String(body.lang || "en");
  const topic = JSON.stringify(body.topic).slice(0, 9000);
  try {
    if (body.phase === "questions") {
      const n = Math.min(8, Math.max(3, Number(body.count) || 5));
      let lastErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        const r = await completeGroq(QUESTIONS_SYSTEM(n, lang), `TOPIC AND LIVE EXPERIMENT:\n${topic}`, { maxOutputTokens: 3500, temperature: attempt ? 0.2 : 0.5 });
        try {
          const raw = extractJson(r.text).questions;
          const qs = z.array(Question).min(3).parse(raw).slice(0, n);
          return Response.json({ questions: qs, model: r.model });
        } catch (e) { lastErr = e; }
      }
      throw lastErr;
    }
    if (body.phase === "report") {
      const results = Array.isArray(body.results) ? body.results.slice(0, 10) : [];
      if (!results.length) return Response.json({ error: "bad-request" }, { status: 400 });
      const score = results.filter((x: any) => x.chosen === x.correct).length;
      const answers = results.map((x: any, i: number) => ({
        n: i + 1, question: String(x.q).slice(0, 400), concept: x.concept,
        correctAnswer: x.options?.[x.correct], learnerAnswer: x.chosen == null ? "(skipped)" : x.options?.[x.chosen], right: x.chosen === x.correct,
      }));
      const r = await completeGroq(REPORT_SYSTEM(lang), `TOPIC:\n${topic}\n\nSCORE: ${score}/${results.length}\nANSWERS:\n${JSON.stringify(answers)}`, { maxOutputTokens: 2500, temperature: 0.3 });
      const report = Report.parse(extractJson(r.text));
      return Response.json({ report, score, total: results.length, model: r.model });
    }
    return Response.json({ error: "bad-request" }, { status: 400 });
  } catch (e) {
    return groqErrorResponse(e);
  }
}
