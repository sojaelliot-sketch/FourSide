// Rebuilds the clickable prototype files in design/prototype from the parts in design/source.
//   node design/build.js          writes design/prototype/Main.dc.html and MatchView.dc.html
//   node design/build.js --check  only checks that the prototype files match the parts (used by npm test)
// Edit the parts, never the built files: the parts are the source.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const check = process.argv.includes('--check');
let failed = false;

for (const dir of ['main', 'match']) {
  const base = path.join(here, 'source', dir);
  const { output, parts } = JSON.parse(fs.readFileSync(path.join(base, 'parts.json'), 'utf8'));
  const built = parts.map((p) => fs.readFileSync(path.join(base, p), 'utf8')).join('');
  const target = path.join(here, 'prototype', output);
  if (check) {
    const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (now !== built) { failed = true; console.error(`${output} does not match design/source/${dir}. Run: node design/build.js`); }
    else console.log(`${output} matches its ${parts.length} parts`);
  } else {
    fs.writeFileSync(target, built);
    console.log(`built ${output} from ${parts.length} parts`);
  }
}
// The real site's game page: the same parts, with the site's head (viewport, our fonts and scripts) in place
// of the design file's, plus the drawings it imports (Badge, Kit, StadiumView, MatchView) beside it.
{
  const base = path.join(here, 'source', 'main');
  const { parts } = JSON.parse(fs.readFileSync(path.join(base, 'parts.json'), 'utf8'));
  const site = parts.map((p) => (p === 'markup/00-document-head.html' ? 'markup/00-site-head.html' : p));
  const pub = path.join(here, '..', 'apps', 'web', 'public');
  const outputs = [['game.html', site.map((p) => fs.readFileSync(path.join(base, p), 'utf8')).join('')]];
  for (const f of ['Badge', 'Kit', 'StadiumView', 'MatchView']) outputs.push([f + '.dc.html', fs.readFileSync(path.join(here, 'prototype', f + '.dc.html'), 'utf8')]);
  for (const [name, text] of outputs) {
    const target = path.join(pub, name);
    if (check) {
      const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
      if (now !== text) { failed = true; console.error(`apps/web/public/${name} is out of date. Run: node design/build.js`); }
      else console.log(`apps/web/public/${name} is up to date`);
    } else { fs.writeFileSync(target, text); console.log(`built apps/web/public/${name}`); }
  }
}
if (failed) process.exit(1);
