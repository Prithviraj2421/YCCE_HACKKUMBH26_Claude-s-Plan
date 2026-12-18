// Languages for narration + Professor (text and speech). English plus Hindi, Marathi and the
// most widely spoken languages of India.
export const LANGS = [
  { code: "en", name: "English", native: "English", bcp47: "en-IN" },
  { code: "hi", name: "Hindi", native: "हिन्दी", bcp47: "hi-IN" },
  { code: "mr", name: "Marathi", native: "मराठी", bcp47: "mr-IN" },
  { code: "bn", name: "Bengali", native: "বাংলা", bcp47: "bn-IN" },
  { code: "te", name: "Telugu", native: "తెలుగు", bcp47: "te-IN" },
  { code: "ta", name: "Tamil", native: "தமிழ்", bcp47: "ta-IN" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી", bcp47: "gu-IN" },
  { code: "ur", name: "Urdu", native: "اردو", bcp47: "ur-IN" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", bcp47: "kn-IN" },
  { code: "or", name: "Odia", native: "ଓଡ଼ିଆ", bcp47: "or-IN" },
  { code: "ml", name: "Malayalam", native: "മലയാളം", bcp47: "ml-IN" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", bcp47: "pa-IN" },
] as const;
export type LangCode = (typeof LANGS)[number]["code"];
export const langInfo = (code: string) => LANGS.find((l) => l.code === code) ?? LANGS[0];

/** Instruction appended to model prompts so explanations come back in the learner's language. */
export function languageInstruction(code?: string) {
  const l = langInfo(code ?? "en");
  if (l.code === "en") return "";
  return `\nLANGUAGE: Write all learner-facing explanation text in ${l.name} (${l.native}, native script). Keep equations, LaTeX, numbers, units, variable names and parameter/measurement ids exactly as they are.`;
}
