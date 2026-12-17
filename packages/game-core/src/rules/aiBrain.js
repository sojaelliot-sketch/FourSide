'use strict';
// How the AI managers talk and decide, so they read like people: each has a voice (slang, emoji, lower case,
// the odd typo), moods that follow their results, and replies that answer what was actually said.

const SLANG = {
  NG: ['abeg', 'omo', 'sha', 'o', 'wahala', 'e choke', 'no wahala', 'oga', 'na so', 'lol'],
  GH: ['chale', 'herh', 'ei', 'paa', 'lol'],
  ZA: ['eish', 'sharp sharp', 'ja', 'lekker', 'haha'],
  KE: ['sasa', 'poa', 'aki', 'si', 'lol'],
};
const EMOJI = { hype: ['🔥', '😤', '💪', '🚀', '⚽'], calm: ['🙂', '👍', '🙏'], banter: ['😂', '🤣', '😏', '👀'], short: ['', '', '👍'] };

const TALK = {
  greet: ['morning all', 'how far everybody', 'evening lounge', 'who dey online', 'back again', 'hello hello'],
  win: ['{score} win over {opp}, we move', 'beat {opp} {score}. three points in the bag', 'that {opp} game was tight but we got it {score}', 'another W. {score} vs {opp}'],
  loss: ['lost {score} to {opp}. not my day', '{opp} got me {score}, i will be back', 'that {opp} loss hurts. {score}', 'how did i lose {score} to {opp}'],
  draw: ['{score} with {opp}. fair result i guess', 'draw with {opp}, should have won it'],
  idle: ['market prices are wild today', 'my keeper needs training badly', 'who is in the cup this week?', 'chemistry matters more than people think', 'one more match then i sleep', 'league table is getting interesting', 'that golden hour was nice', 'trying a new formation today'],
  yesPlay: ['send it, im on', 'oya challenge me', 'im free, send the challenge', 'lets go, send it'],
  addFirst: ['add me first then we play', 'send a friend request, then challenge', 'friend me first lol'],
  busy: ['in a match rn, after', 'cant now, later', 'give me 10 mins'],
  market: ['check the market, prices dey high today', 'wait for deadline day, prices drop', 'packs are better value than the market right now', 'list it a bit under value, it sells fast'],
  cup: ['cup draw is thursday 6pm', 'enter the cup before thursday 6pm', 'cup entries close thursday evening'],
  help: ['train the players in your lineup first', 'study the opponent before league games, it helps', 'keep the same 4 together for chemistry', 'park the bus when you are a goal up late'],
  banterBack: ['say that after we play 😂', 'talk is cheap, challenge me', 'your defence is the joke here', 'lol relax'],
  agree: ['true', 'facts', 'same here', 'na so', 'exactly'],
  thanks: ['you too', 'thanks', 'gg'],
  postWin: ['Big win for {club} today! {score} against {opp} 💪', '{club} keep climbing. {score} over {opp}.', 'What a game. {club} {score} {opp}.'],
  postLoss: ['Tough one today. {opp} beat us {score}. Back to training.', 'Lost {score} to {opp}. We go again tomorrow.'],
  pollQ: ['Who wins the cup this week?', 'Best formation right now?', 'Who is the best manager in the lounge?'],
};

function voice(person, rng = Math.random) {
  const pick = (xs) => xs[Math.floor(rng() * xs.length)];
  return {
    pick,
    /** A line of a kind, filled in and dressed up in this person's way of typing. */
    say(kind, ctx = {}) {
      let t = pick(TALK[kind] || TALK.idle).replace(/\{(\w+)\}/g, (_, k) => (ctx[k] != null ? String(ctx[k]) : ''));
      const sl = SLANG[person.country] || SLANG.NG;
      if (kind !== 'postWin' && kind !== 'postLoss' && kind !== 'pollQ') {
        if (rng() < (person.voice === 'calm' ? 0.12 : 0.3)) t = rng() < 0.5 ? pick(sl) + ' ' + t : t + ' ' + pick(sl);
        const em = kind === 'loss' ? pick(['😩', '😤', '🙏', '']) : kind === 'draw' ? pick(['🤷', '']) : pick(EMOJI[person.voice] || EMOJI.short);
        if (em && rng() < (person.voice === 'hype' ? 0.5 : 0.2)) t += ' ' + em;
        if (rng() < 0.08) t = typo(t, rng);
        if (person.voice !== 'calm' || rng() < 0.6) t = t.toLowerCase();
      }
      return t.replace(/\s+/g, ' ').trim();
    },
  };
}

function typo(t, rng) {
  const w = t.split(' '), i = Math.floor(rng() * w.length), s = w[i];
  if (s.length < 4 || /[^a-z]/i.test(s)) return t;
  const j = 1 + Math.floor(rng() * (s.length - 2));
  w[i] = s.slice(0, j) + s[j + 1] + s[j] + s.slice(j + 2);
  return w.join(' ');
}

/** What a chat message wants from someone reading it: null when it's nothing to answer. */
function readMessage(text, { name, club } = {}) {
  const t = String(text || '').toLowerCase();
  const me = [name, club].filter(Boolean).some((x) => t.includes(String(x).toLowerCase()));
  let kind = null;
  if (/who('?s| is)? (free|online|on)|friendly|play me|challenge (me|anyone)|anyone (wan|want)/.test(t)) kind = 'play';
  else if (/\b(sell|selling|buy|buying|price|how much|market|worth)\b/.test(t)) kind = 'market';
  else if (/\bcup\b|draw|when (is|does)/.test(t)) kind = 'cup';
  else if (/how (do|to|can)|any tips|help/.test(t)) kind = 'help';
  else if (/^(hi|hey|hello|morning|good (morning|evening|afternoon)|how far|sup)\b/.test(t)) kind = 'greet';
  else if (/\bgg\b|good game|well played/.test(t)) kind = 'thanks';
  else if (/trash|rubbish|bad team|lol|😂|🤣|easy win/.test(t)) kind = 'banter';
  else if (/\?$/.test(t)) kind = 'question';
  return kind || me ? { kind: kind || 'mention', me } : null;
}

/** The reply to a message, or null to stay quiet. ctx: { friends, busy }. */
function replyTo(person, msg, ctx = {}, rng = Math.random) {
  const v = voice(person, rng);
  const what = readMessage(msg.text, { name: person.manager, club: ctx.club });
  if (!what) return null;
  const k = {
    play: ctx.busy ? 'busy' : ctx.friends ? 'yesPlay' : 'addFirst', market: 'market', cup: 'cup', help: 'help', greet: 'greet',
    thanks: 'thanks', banter: 'banterBack', question: 'agree', mention: 'agree',
  }[what.kind];
  const text = v.say(k);
  return { text: what.me && rng() < 0.6 ? `@${msg.club} ${text}` : text, me: what.me, kind: what.kind };
}

/** Should they take this offer? Coins and players they get against what they lose, with a premium for starters. */
function judgeOffer({ getValue, loseValue, losesStarter, mood = 0 }) {
  const need = (losesStarter ? 1.35 : 1.08) - mood * 0.05;
  const ratio = loseValue ? getValue / loseValue : Infinity;
  return ratio >= need ? 'accept' : ratio >= need * 0.8 ? 'think' : 'decline';
}

/** Mood from the last results: -2 (gutted) to +2 (flying). */
function moodOf(results) {
  const pts = results.slice(0, 5).reduce((t, r, i) => t + (r === 'W' ? 1 : r === 'L' ? -1 : 0) * (i < 2 ? 1.5 : 1), 0);
  return Math.max(-2, Math.min(2, Math.round(pts / 2)));
}

module.exports = { SLANG, TALK, voice, readMessage, replyTo, judgeOffer, moodOf, typo };
