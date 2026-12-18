/** Anatomy prompts → the solid catalog model that must be the centre of the scene (shared by server prompt + host check). */
export const ORGAN_ASSETS: [RegExp, string, string][] = [
  [/\b(lung|lungs|respirat\w*|breath\w*|alveol\w*|gas exchange)\b/i, "lungs3d", "lungs"],
  [/\b(heart|cardiac|cardio\w*|blood circulation|circulatory)\b/i, "heart3d", "heart"],
  [/\b(brain|cerebr\w*|neuro ?anatomy|lobes of the brain)\b/i, "brain3d", "brain"],
  [/\b(eye|eyes|eyeball|retina|cornea|vision|myopia|hypermetropia)\b/i, "eye3d", "eye"],
  [/\b(skull|cranium)\b/i, "skull", "skull"],
  [/\b(kidney|nephron|renal)\b/i, "kidneyModel", "kidney"],
  [/\b(liver|hepat\w*)\b/i, "liverModel", "liver"],
  [/\b(stomach|gastric)\b/i, "stomach", "stomach"],
];
export function organFor(prompt: string): { asset: string; id: string } | null {
  for (const [re, asset, id] of ORGAN_ASSETS) if (re.test(prompt)) return { asset, id };
  return null;
}
