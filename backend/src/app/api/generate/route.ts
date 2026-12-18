import { streamModel } from "@/lib/server/stream";
import { GENERATION_SYSTEM } from "@/lib/server/prompts";
import { langInfo } from "@/lib/i18n";
import { organFor } from "@/lib/organs";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const { prompt, mode, equation, variables, lang, continueFrom } = await req.json().catch(() => ({}));
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return Response.json({ error: "bad-request", message: "prompt required (≤4000 chars)" }, { status: 400 });
  }
  let user = `Build an interactive scientific micro-application for:\n"""${prompt.trim()}"""`;
  if (mode === "equation" && typeof equation === "string") {
    user += `\n\nEQUATION-TO-UNIVERSE: the learner entered the equation (LaTeX) ${equation}` +
      (Array.isArray(variables) && variables.length ? `\nDetected symbols: ${variables.join(", ")}.` : "") +
      `\nPreserve the exact expression. Treat free constants as adjustable parameters (sliders). Visualize it faithfully (3D surface via lab.surface for z=f(x,y), animated curve/transform for 1-D functions, vector field arrows for vector fields, particles following the field when meaningful). Handle invalid domains (NaN/Infinity, division by zero, sqrt/log of negatives) explicitly and report the number of invalid sample points as a measurement. Explain the math in META.equations.`;
  }
  if (mode === "sketch") user += `\n\nThis came from a learner's hand-drawn sketch. Use the sketch ONLY to know WHICH apparatus/concept, its components, labels and any values written on it. Do NOT copy the drawing's rough proportions or positions: build the standard, physically correct, properly assembled textbook version of that apparatus (e.g. a pendulum = stand + arm + pivot at the arm tip + string from pivot to bob, swinging clear of the post), with correct physics.`;
  // topics that are diagrams by nature (circuits, DSA, logic, graphs, maths plots…) are taught as clean 2D
  const TWO_D = /\b(circuit|resistor|capacitor|inductor|kirchhoff|ohm'?s?|wheatstone|potentiometer|rc |rlc|lcr|diode|transistor|op-?amp|logic gate|and gate|or gate|nand|nor|xor|flip-?flop|multiplexer|truth table|boolean|karnaugh|k-map|algorithm|sort(ing)?|bubble|quick ?sort|merge ?sort|heap|binary search|linked list|stack|queue|tree|bst|avl|trie|graph|bfs|dfs|dijkstra|shortest path|minimum spanning|kruskal|prim|dynamic programming|\bdp\b|recursion|hash(ing| table)|array|matrix multiplication|big-?o|complexity|automata|dfa|nfa|turing|state machine|ray diagram|free body|vector addition|projectile path|function plot|graph of|fourier|signal|waveform|venn|probability tree|number line|geometry|triangle|circle theorem|coordinate|flowchart|punnett|food web|titration curve)(e?s)?\b/i;
  // organs & anatomy are always 3D models (the eye too — its optics are drawn as rays IN the 3D scene)
  const THREE_D = /\b(eye|eyes|eyeball|retina|cornea|heart|lung|lungs|brain|kidney|liver|stomach|skull|skeleton|bone|organ|anatomy|dissect\w*|cell|neuron|tooth|teeth|ear|nose|muscle)\b/i;
  // ML / NLP / AI / circuits / electronics are always 2D diagrams (checked first: "LSTM cell", "computer vision" are not anatomy)
  const ML_2D = /\b(machine learning|deep learning|ml|nlp|natural language|neural net\w*|perceptron|mlp|cnn|rnn|lstm|gru|transformer\w*|attention|self-attention|multi-?head|encoder|decoder|embedding\w*|word2vec|token\w*|bert|gpt|llm\w*|language model|seq2seq|softmax|backprop\w*|gradient descent|sgd|adam optimi[sz]er|loss function|overfitting|regulari[sz]ation|dropout|batch norm\w*|activation function|relu|sigmoid|convolution\w*|pooling|kernel|feature map|classifier|classification|regression|clustering|k-?means|knn|decision tree|random forest|svm|naive bayes|pca|dimensionality|reinforcement learning|q-?learning|markov|hmm|bag of words|tf-?idf|sentiment|tokeni[sz]\w*|n-?gram|beam search|positional encoding|diffusion model|gan|autoencoder|vae|computer vision|ai|artificial intelligence|circuit\w*|electronic\w*|resistor|capacitor|inductor|transistor|diode|op-?amp|logic gate\w*|kirchhoff|ohm)\b/i;
  const ml2d = ML_2D.test(prompt) && mode !== "equation";
  const organ = mode !== "equation" && !ml2d ? organFor(prompt) : null;
  if (ml2d) user += `\n\nDIMENSION: 2D ONLY. This is an ML / NLP / AI / circuit topic — build a clean 2D diagram with lab.canvas2d or lab.svg. Do NOT call lab.scene3d or lab.asset. Follow the 2D DIAGRAM RULES (ML/NLP: layers as columns of labelled boxes/nodes with arrows; tokens as a row of labelled chips; attention as a heat-map grid or weighted lines whose thickness = weight; matrices as coloured grids with numbers; training as a live loss curve; animate the data flowing step by step with the active step highlighted).`;
  else
  if (organ) user += `\n\nMAIN MODEL (mandatory): const ${organ.id} = await lab.asset('${organ.asset}'); scene.add(${organ.id}); lab.register('${organ.id}', ${organ.id}, {...}) — NO size option, keep it at the origin; it is the subject and fills the view. Show the physiology ON this model (lab.flows / lab.flowThrough, part highlights via lab.part, labels on its named parts). Do NOT build a second version of the organ from spheres, cylinders, tubes or ribbons, and nothing may be larger than it or overlap it. A zoomed detail (e.g. one alveolus, a valve, the retina) is optional: at most 1.2 units, placed at x ≈ 3.2 beside the organ, labelled "zoomed view". Build it in 3D — never a 2D diagram.`;
  else if (THREE_D.test(prompt) && mode !== "equation") user += `\n\nDIMENSION: this is anatomy — build it in 3D (lab.scene3d) around the catalog organ model; draw any light rays, flows or signals as 3D lines inside that scene. Do NOT make a 2D diagram.`;
  else if (TWO_D.test(prompt) && mode !== "equation") user += `\n\nDIMENSION: this topic is a DIAGRAM by nature — build it in clean 2D (lab.canvas2d or lab.svg), NOT lab.scene3d. Follow the 2D DIAGRAM RULES.`;
  const L = langInfo(lang);
  if (L.code !== "en") user += `\n\nNARRATION LANGUAGE: write META.narration.intro and every META.narration.parameters value in ${L.name} (${L.native}, native script), simple spoken style. Everything else (ids, labels, equations, code) stays in English.`;
  if (typeof continueFrom === "string" && continueFrom.length > 20) {
    // the previous answer was cut off: continue it exactly (only the missing remainder is generated)
    return streamModel("generation", GENERATION_SYSTEM, [
      { role: "user", content: user },
      { role: "assistant", content: continueFrom.slice(-30000) },
      { role: "user", content: "Your answer was cut off. Continue EXACTLY from the last character above — do not repeat anything, no preamble — and finish with @@END." },
    ], { maxOutputTokens: 16000, temperature: 0.2 });
  }
  // output budget includes the model's hidden thinking on Gemini 3.x: keep it generous (length is controlled by the prompt)
  return streamModel("generation", GENERATION_SYSTEM, user, { maxOutputTokens: 16000, temperature: 0.35 });
}
