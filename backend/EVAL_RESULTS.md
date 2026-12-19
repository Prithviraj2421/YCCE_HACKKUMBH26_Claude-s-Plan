# Evaluation results

DrishyaOS was evaluated on **10 unseen prompts across STEM**. Each app was generated live by `gemini-3.1-flash-lite` in a fresh browser session, then checked automatically by the evaluation script (`tests/eval/eval-topics.mjs`). Run on 18 Dec 2026.

## Summary

| Metric | Result |
|---|---|
| Generated a working app | **10/10 (100%)** |
| Worked without any repair | **9/10 (90%)** |
| Self-repair success | **1/1 (100%)** |
| Sliders that visibly change a reading | **27/29 (93%)** |
| App's own correctness checks passed | **16/19 (84%)**, 0 failed (3 inconclusive) |
| Median time to a working app | **14.1 s** |
| Median time to first streamed output | **6.7 s** |
| Runtime crashes or broken values after start | **0** |
| Gemini code-generation calls | **11** for 10 topics |

## Per topic

| # | Area | Topic | Time to working app | Self-repair | Sliders that work | Checks passed |
|---|---|---|---|---|---|---|
| 1 | Physics | Doppler effect | 14.1 s | — | 2/2 | 1/2 |
| 2 | Earth science | Seasons, axial tilt | 14.1 s | — | 3/3 | 2/2 |
| 3 | Chemistry | Acid–base titration | 15.0 s | — | 4/4 | 2/2 |
| 4 | Chemistry | Le Chatelier (Haber process) | 14.0 s | — | 2/2 | 2/2 |
| 5 | Biology | Enzyme kinetics | 12.0 s | — | 2/2 | 1/2 |
| 6 | Biology | Nephron filtration | 27.1 s | 1 repair, fixed | 4/4 | 2/2 |
| 7 | Mathematics | Fourier series | 12.2 s | — | 3/3 | 2/2 |
| 8 | Mathematics | Bayes spam filter | 42.6 s | — | 3/3 | 2/2 |
| 9 | Computer science | Binary search tree | 13.0 s | — | 0/2 | 1/1 |
| 10 | Engineering | Four-stroke engine | 15.5 s | — | 4/4 | 1/2 |

## How each metric is measured

- **Working app:** the generated app mounts, reports ready and stays healthy for 15 s.
- **Sliders that work:** each slider is moved to an extreme, and the change in the app's measured readings is compared with how those readings drift on their own over the same time. A slider counts only if its effect exceeds that natural drift.
- **Correctness checks:** each generated app declares its own scientific checks (for example conservation or expected ranges). Inconclusive means the check never reported a result within the observation window.
- **Times:** measured from submitting the prompt to the first streamed output, and to the app being interactive.

## Notes

- The Bayes topic was slow because Gemini took about 42 s to begin responding; the median is reported as the headline figure for this reason.
- In the binary search tree app, neither slider (insert value, animation speed) changed a measured reading.
- The Professor, voice narration, quiz, translation and situations were turned off during the run, so they are not part of these numbers.
- Frame rate is not reported, because the headless test browser throttles rendering.

## Reproduce

From `backend/`, with keys in `.env.local` and the dev server running:

```
node tests/eval/eval-topics.mjs
```

Raw results: `tests/eval/results-2026-12-18T20-*.json`. One full run costs about 11 Gemini calls.
