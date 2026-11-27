// Menus: title, mission board, hangar (planes + upgrades), briefing, debrief,
// crash and pause screens. All DOM, no canvas. Callbacks come from main.js.

import { MISSIONS, PLANES, RANKS, UPGRADES } from './config.js';
import { missionUnlocked, planeUnlocked, rankFor } from './progress.js';

export class Ui {
  constructor(menuEl) {
    this.menu = menuEl;
  }

  _set(html) {
    this.menu.innerHTML = html;
    this.menu.style.display = 'flex';
  }

  hide() { this.menu.style.display = 'none'; this.menu.innerHTML = ''; }

  _stars(n) { return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n)); }

  showTitle(book, cb) {
    const rank = rankFor(book.xp);
    const next = RANKS.find((r) => r.xp > book.xp);
    this._set(`
      <div class="card">
        <h1>🛩️ Kestrel Coast</h1>
        <p class="sub">An island flying career. Thread the rings, mind the fuel, grease the landing.</p>
        <p>Rank <b>${rank.name}</b> · XP <b>${book.xp}</b>${next ? ` · ${next.xp - book.xp} XP to ${next.name}` : ' · top rank'} · Credits <b>${book.credits}</b></p>
        <p class="sub">W/S pitch · A/D roll · Q/E rudder · Shift/Ctrl throttle · G gear · F flaps · B brake · C camera · P pause · R restart · M mute</p>
        <button class="btn" id="u-fly">Fly a mission</button>
        <button class="btn ghost" id="u-hangar">Hangar</button>
        <button class="btn ghost" id="u-how">How to fly</button>
      </div>`);
    document.getElementById('u-fly').onclick = () => { cb.click(); cb.board(); };
    document.getElementById('u-hangar').onclick = () => { cb.click(); cb.hangar(); };
    document.getElementById('u-how').onclick = () => { cb.click(); this.showHow(book, cb); };
  }

  showHow(book, cb) {
    this._set(`
      <div class="card">
        <h1>How to fly</h1>
        <p>Take off from the runway: full throttle, pull up gently past rotation speed.
        Rings pay 100 points, dead centre 160. Chain rings within 22 seconds and the
        combo multiplier grows to ×3. Land softly — under 1 m/s sink is a Butter landing.</p>
        <p>Watch the fuel gauge. Empty tanks mean a glider, and a glider needs a runway.
        Gear up costs you a belly landing; a nose-first or wingtip touchdown ends the sortie.</p>
        <p>Finish missions to earn XP and credits. XP unlocks faster planes; credits buy
        engine, tank and airframe upgrades in the hangar.</p>
        <button class="btn" id="u-back">Back</button>
      </div>`);
    document.getElementById('u-back').onclick = () => { cb.click(); this.showTitle(book, cb); };
  }

  showBoard(book, cb) {
    const cards = MISSIONS.map((m, i) => {
      const locked = !missionUnlocked(book, i);
      const best = book.best[m.id];
      return `<div class="card2 ${locked ? 'locked' : ''}" data-i="${i}">
        <h3>${i + 1}. ${m.name}</h3>
        <p>${m.blurb}</p>
        <p class="sub">${m.weather} · ${m.kind === 'rings' ? `${m.rings} rings` : m.kind === 'sprint' ? 'timed sprint' : m.kind === 'haul' ? 'beacons + drums' : 'endless'} · par ${m.par ? `${m.par}s` : '—'}</p>
        <p>${best ? `<span class="stars">${this._stars(best.stars)}</span> best ${best.score}` : (locked ? '🔒 Complete the previous mission' : 'Not flown yet')}</p>
      </div>`;
    }).join('');
    this._set(`
      <div class="card">
        <h1>Mission board</h1>
        <p class="sub">Missions unlock in order. Sky Circuit is always open. ${book.credits} credits · ${book.xp} XP</p>
        <div class="row">${cards}</div>
        <button class="btn ghost" id="u-back">Back</button>
      </div>`);
    document.getElementById('u-back').onclick = () => { cb.click(); this.showTitle(book, cb); };
    this.menu.querySelectorAll('.card2').forEach((el) => {
      el.onclick = () => {
        const i = Number(el.dataset.i);
        if (!missionUnlocked(book, i)) return;
        cb.click(); cb.briefing(MISSIONS[i]);
      };
    });
  }

  showHangar(book, cb) {
    const planes = Object.entries(PLANES).map(([id, p]) => {
      const unlocked = planeUnlocked(book, id);
      const cur = book.plane === id;
      return `<div class="card2 ${unlocked ? '' : 'locked'}" data-plane="${id}">
        <h3>${p.name} ${cur ? '· in use' : ''}</h3>
        <p>${p.role} · thrust ${p.thrust} N · fuel ${p.fuel} L · hull ${p.hull}</p>
        <p class="sub">${unlocked ? (cur ? 'Current aircraft' : 'Click to select') : `🔒 Needs ${p.xp} XP (you have ${book.xp})`}</p>
      </div>`;
    }).join('');
    const ups = Object.entries(UPGRADES).map(([id, u]) => {
      const lvl = book.upgrades[id];
      const cost = lvl < 3 ? u.costs[lvl] : null;
      return `<div class="card2" data-up="${id}">
        <h3>${u.name} · Lv ${lvl}/3</h3>
        <p>${u.desc}</p>
        <p class="sub">${cost === null ? 'Maxed out' : `Next level: ${cost} credits (you have ${book.credits})`}</p>
      </div>`;
    }).join('');
    this._set(`
      <div class="card">
        <h1>Hangar</h1>
        <p class="sub">Credits <b>${book.credits}</b> · XP <b>${book.xp}</b></p>
        <h2>Aircraft</h2>
        <div class="row">${planes}</div>
        <h2>Upgrades</h2>
        <div class="row">${ups}</div>
        <button class="btn ghost" id="u-back">Back</button>
      </div>`);
    document.getElementById('u-back').onclick = () => { cb.click(); this.showTitle(book, cb); };
    this.menu.querySelectorAll('[data-plane]').forEach((el) => {
      el.onclick = () => {
        if (!planeUnlocked(book, el.dataset.plane)) return;
        cb.selectPlane(el.dataset.plane);
      };
    });
    this.menu.querySelectorAll('[data-up]').forEach((el) => {
      el.onclick = () => { cb.buyUpgrade(el.dataset.up); };
    });
  }

  showBriefing(mission, book, cb) {
    const best = book.best[mission.id];
    this._set(`
      <div class="card">
        <h1>${mission.name}</h1>
        <p>${mission.blurb}</p>
        <p>Weather: <b>${mission.weather}</b> · Aircraft: <b>${PLANES[book.plane].name}</b> · Fuel: <b>${Math.round((mission.fuel || 1) * PLANES[book.plane].fuel)} L</b></p>
        <p class="sub">2★ at ${mission.twoStar} · 3★ at ${mission.threeStar}${mission.par ? ` · par ${mission.par}s` : ''}</p>
        ${best ? `<p>Best so far: <span class="stars">${this._stars(best.stars)}</span> ${best.score}</p>` : ''}
        <button class="btn" id="u-go">Take off</button>
        <button class="btn ghost" id="u-back">Back to board</button>
      </div>`);
    document.getElementById('u-go').onclick = () => { cb.click(); cb.start(mission); };
    document.getElementById('u-back').onclick = () => { cb.click(); this.showBoard(book, cb); };
  }

  showDebrief(result, mission, book, cb) {
    const xp = Math.round(result.score / 10) + result.stars * 50;
    const credits = Math.round(result.score * 0.1);
    const rows = [
      ['Rings', `${result.ringsHit} hit · ${result.missed} missed`],
      ['Best combo', `×${result.comboBest.toFixed(2)}`],
      ['Beacons / drums', `${result.beacons} / ${result.drums}`],
      ['Landing bonus', `+${result.landingBonus || 0}`],
      ['Time', `${Math.round(result.time)}s${mission.par ? ` (par ${mission.par}s)` : ''}`],
    ];
    this._set(`
      <div class="card">
        <h1>${result.stars > 0 ? 'Mission complete' : 'Sortie over'}</h1>
        <p><span class="stars" style="font-size:26px">${this._stars(result.stars)}</span></p>
        <p style="font-size:28px">Score <b>${result.score}</b></p>
        <table class="score">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
        <p>XP <b>+$xp</b> · Credits <b>+$credits</b></p>
        <button class="btn" id="u-again">Fly again (R)</button>
        <button class="btn ghost" id="u-board">Mission board</button>
        <button class="btn ghost" id="u-title">Main menu</button>
      </div>`);
    document.getElementById('u-again').onclick = () => { cb.click(); cb.briefing(mission); };
    document.getElementById('u-board').onclick = () => { cb.click(); this.showBoard(book, cb); };
    document.getElementById('u-title').onclick = () => { cb.click(); this.showTitle(book, cb); };
  }

  showCrash(why, mission, book, cb) {
    this._set(`
      <div class="card">
        <h1>💥 Crashed</h1>
        <p>${why}. The airframe is a write-off, but the pilot walked away — the logbook keeps the lesson.</p>
        <p class="sub">Tip: keep the speed above stall, gear down before touchdown, and never let the sink rate run away on final.</p>
        <button class="btn" id="u-again">Try again (R)</button>
        <button class="btn ghost" id="u-board">Mission board</button>
      </div>`);
    document.getElementById('u-again').onclick = () => { cb.click(); cb.briefing(mission); };
    document.getElementById('u-board').onclick = () => { cb.click(); this.showBoard(book, cb); };
  }

  showPause(cb) {
    this._set(`
      <div class="card">
        <h1>Paused</h1>
        <p>Take a breath. The island will wait.</p>
        <button class="btn" id="u-resume">Resume (P)</button>
        <button class="btn ghost" id="u-quit">Quit to menu (Esc)</button>
      </div>`);
    document.getElementById('u-resume').onclick = () => { cb.click(); cb.resume(); };
    document.getElementById('u-quit').onclick = () => { cb.click(); cb.quit(); };
  }
}
