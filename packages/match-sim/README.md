# Match sim

The 4-a-side match engine (keeper + three outfield): steering, passing lanes, pressing, keeper reads,
through balls, crosses, headers, set pieces, fouls and cards, half-time talks, subs, penalty shootouts.

`src/engine.js` is BUILT from `design/source/match/engine/*` by `build.js` (don't edit it by hand).
It runs headless in Node, which is what the server will use for server-run matches:

```js
const sim = require('@volta/match-sim');
const m = sim.newMatch(sim.demoCfg());
while (!m.ended) { sim.use(m); if (m.htWait) m.htWait = false; sim.step(); }
console.log(m.score);
```

`npm test` plays several full matches and checks they finish sensibly.
The old first prototype is in `design/legacy/aerial-viewer-sim.js`.
