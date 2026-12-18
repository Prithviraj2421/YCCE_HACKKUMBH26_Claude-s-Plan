# Printed-card AR (optional, off by default)

1. Print `public/vendor/mindar/cards/card1.png` and `card2.png` (any size; ~8–10 cm wide works well), flat, matte paper.
2. Open an experiment, click **Cards** (bottom-right of the viewport). The camera starts once; the experiment is drawn over the live camera view.
3. In the Cards panel bind **Card 1** / **Card 2** to registered objects (e.g. Cart 1 / Cart 2), show the cards, press **link** to attach. Moving a card moves its object through the same capture path as a hand (the simulation decides the constraint). Press **unlink** to release it to physics. **recentre** re-anchors the scene on the visible cards.
4. If an attached card disappears, the simulation pauses and resumes when it is seen again. Clicking **Cards** again restores the normal viewport and stops the camera (unless Hands is also on).

Rebuild targets with your own images: put two PNGs in `public/vendor/mindar/cards/`, run the dev server, then in the browser console:
```js
const { Compiler } = await import('/vendor/mindar/mindar-image.prod.js');
const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
const c = new Compiler(); await c.compileImageTargets([await load('/vendor/mindar/cards/card1.png'), await load('/vendor/mindar/cards/card2.png')], () => {});
const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await c.exportData()])); a.download = 'cards.mind'; a.click();
```
and save the download as `public/vendor/mindar/cards.mind`.
