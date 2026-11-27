// Logbook: XP, credits, best scores, stars, unlocks, upgrades, current plane.
// Saved in localStorage under SAVE_KEY. Pure data, no DOM.

import { MISSIONS, PLANES, RANKS, SAVE_KEY } from './config.js';

export function freshLogbook() {
  return {
    xp: 0, credits: 0, plane: 'kestrel',
    upgrades: { engine: 0, tank: 0, hull: 0 },
    best: {}, // missionId -> { score, stars }
    done: {}, // missionId -> true
  };
}

export function loadLogbook() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshLogbook();
    const data = JSON.parse(raw);
    const book = freshLogbook();
    if (typeof data.xp === 'number') book.xp = data.xp;
    if (typeof data.credits === 'number') book.credits = data.credits;
    if (PLANES[data.plane]) book.plane = data.plane;
    if (data.upgrades) for (const k of Object.keys(book.upgrades)) {
      if (typeof data.upgrades[k] === 'number') book.upgrades[k] = Math.max(0, Math.min(3, data.upgrades[k]));
    }
    if (data.best) book.best = data.best;
    if (data.done) book.done = data.done;
    return book;
  } catch {
    return freshLogbook();
  }
}

export function saveLogbook(book) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(book)); } catch { /* storage full/blocked: play on */ }
}

// Missions unlock in order; Sky Circuit (last) is playable from the start.
export function missionUnlocked(book, index) {
  if (index === MISSIONS.length - 1) return true;
  if (index === 0) return true;
  return !!book.done[MISSIONS[index - 1].id];
}

export function planeUnlocked(book, id) {
  return book.xp >= PLANES[id].xp;
}

export function rankFor(xp) {
  let rank = RANKS[0];
  for (const r of RANKS) if (xp >= r.xp) rank = r;
  return rank;
}

export function recordResult(book, missionId, score, stars, xpEarned, creditsEarned) {
  const prev = book.best[missionId];
  if (!prev || score > prev.score) book.best[missionId] = { score, stars };
  if (stars > 0) book.done[missionId] = true;
  book.xp += xpEarned;
  book.credits += creditsEarned;
  saveLogbook(book);
}
