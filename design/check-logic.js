// Parses the logic inside every built page (the <script type="text/x-dc"> blocks), the way the page runtime does,
// so a slip like a name declared twice or an unescaped quote fails `npm run check` instead of breaking the live page.
const fs = require('node:fs');
const path = require('node:path');
const pub = path.resolve(__dirname, '../apps/web/public');
let bad = 0, n = 0;
for (const f of fs.readdirSync(pub).filter((x) => /\.html$/.test(x))) {
  const html = fs.readFileSync(path.join(pub, f), 'utf8');
  const re = /<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    n++;
    try { new Function('DCLogic', 'StreamableLogic', 'React', m[1]); } catch (e) { bad++; console.error(`${f}: the page logic does not parse: ${e.message}`); }
  }
}
if (bad) process.exit(1);
console.log(`page logic parses (${n} block${n === 1 ? '' : 's'})`);
