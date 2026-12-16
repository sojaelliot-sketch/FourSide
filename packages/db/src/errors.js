'use strict';
// A mistake the player can fix (wrong password, name taken). The website shows
// `message` to the player; `code` lets the code react to it.
class GameError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; this.name = 'GameError'; }
}
module.exports = { GameError };
