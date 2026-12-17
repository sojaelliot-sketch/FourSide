const core = require('@volta/game-core');
// My Club, the shop and music. Every change goes through services/club.js.
// Buying sends an Idempotency-Key header so a double tap is only charged once.
module.exports = ({ club, music }) => {
  const post = (fn) => ({ limit: { key: 'club', max: 120, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body, idemKey) });
  return {
    'GET /api/club': { handler: ({ account }) => club.view(account) },
    // What every PlayStyle and behaviour does (for the player cards and the squad page)
    'GET /api/playstyles': { auth: false, handler: () => ({ playstyles: core.playstyles.PLAYSTYLES.map(({ key, name, group, about, gk }) => ({ key, name, group, about, keeper: !!gk })), plusStronger: core.playstyles.PLUS, traits: core.playstyles.TRAITS.map(({ key, name, about }) => ({ key, name, about })) }) },
    'GET /api/club/finances': { handler: ({ account }) => club.finances(account) },
    'POST /api/club/lineup': post(club.saveLineup),
    'POST /api/club/plan': post(club.savePlan),
    'POST /api/club/plan/use': post(club.usePlan),
    'POST /api/club/squads/switch': post(club.switchSquad),
    'POST /api/club/squads/rename': post(club.renameSquad),
    'POST /api/club/train': post(club.train),
    'POST /api/club/talk': post(club.talk),
    'POST /api/club/renew': post(club.renew),
    'POST /api/club/release': post(club.release),
    'POST /api/club/academy/scout': post(club.academyScout),
    'POST /api/club/academy/promote': post(club.academyPromote),
    'POST /api/club/academy/release': post(club.academyRelease),
    'POST /api/club/academy/upgrade': post(club.academyUpgrade),
    'POST /api/club/stadium/upgrade': post(club.stadiumUpgrade),
    'POST /api/club/stadium/decoration': post(club.buyDeco),
    'POST /api/club/stadium/pitch': post(club.setPitch),
    'POST /api/club/stadium/rename': post(club.renameGround),
    'POST /api/club/stadium/ultras': post(club.setUltras),
    'POST /api/club/stadium/seats': post(club.setSeats),
    'POST /api/club/kits': post(club.saveKits),
    'POST /api/club/badge': post(club.saveBadge),
    'POST /api/club/rename': post(club.renameClub),
    'POST /api/club/theme': post(club.setTheme),
    'POST /api/club/daily': post(club.claimDaily),
    'POST /api/club/spin': post(club.doSpin),
    'POST /api/club/hustle': post(club.hustle),
    'POST /api/club/missions/reroll': post(club.rerollMission),
    'POST /api/club/equip': post(club.equip),
    'GET /api/shop': { handler: ({ account }) => club.shopView(account) },
    'POST /api/shop/buy': post(club.buy),
    'GET /api/music': { handler: ({ account }) => ({ songs: music.list(), settings: music.settings(account) }) },
    'POST /api/music/settings': post((a, b) => music.saveSettings(a, b)),
    'POST /api/music/played': { limit: { key: 'played', max: 60, windowMs: 3600_000 }, handler: ({ body }) => music.played(body.songId) },
  };
};
