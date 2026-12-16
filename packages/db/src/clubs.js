'use strict';
// Clubs: the game save, kept apart from the account that signs in.
const { GameError } = require('./errors');

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cleanClubName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (n.length < 3 || n.length > 24) throw new GameError('bad_club_name', 'Club names need 3 to 24 characters.');
  if (!/^[\p{L}\p{N} .'&-]+$/u.test(n)) throw new GameError('bad_club_name', 'Club names can use letters, numbers, spaces and . \' & -');
  return n;
}

/** A fresh club with the same starting values as a new bot club. */
function newClubRecord({ name, accountId = null, whatsappId = null, refCode = null, coins = 0 }) {
  return {
    name, accountId, whatsappId, refCode, coins,
    mmr: 1000, rank: 'Bronze', wins: 0, draws: 0, losses: 0, goalsFor: 0,
    winStreak: 0, tournamentWins: 0, badges: [],
    stadium: null, fanEnergy: 100, kit: null, crest: null,
    formation: null, tactic: null, pkEnabled: false,
    warnings: 0, bannedUntil: null, role: 'player',
  };
}

function freeRefCode(tx) {
  for (let i = 0; i < 50; i++) {
    let c = '';
    for (let j = 0; j < 6; j++) c += REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)];
    if (!tx.findOne('clubs', (x) => x.refCode === c)) return c;
  }
  throw new Error('Could not find a free referral code');
}

/** What a club's owner sees (includes coins). */
function ownerView(c) {
  return {
    id: c.id, name: c.name, coins: c.coins, mmr: c.mmr, rank: c.rank,
    record: { wins: c.wins, draws: c.draws, losses: c.losses }, stadium: c.ground ? c.ground.name : 'Sunday Pitch',
    plan: c.subTier || 0, refCode: c.refCode, createdAt: c.createdAt, short: c.short || null, badge: c.badge || null, badgeChanges: c.badgeChanges || 0, renames: c.renames || 0, freeRename: !!c.freeRename,
  };
}

/** What anyone can see. No coins, email or WhatsApp. */
function publicView(c) {
  return { id: c.id, name: c.name, mmr: c.mmr, rank: c.rank, record: { wins: c.wins, draws: c.draws, losses: c.losses }, stadium: c.ground ? c.ground.name : 'Sunday Pitch', badge: c.badge || null, kit: c.kits ? c.kits.home : null, since: c.createdAt };
}

module.exports = (store) => ({
  getClub: (id) => store.get('clubs', id),
  getClubForAccount: (accountId) => store.findOne('clubs', (c) => c.accountId === accountId),
  ownerView,
  publicView,
});
Object.assign(module.exports, { cleanClubName, newClubRecord, freeRefCode, ownerView, publicView });
