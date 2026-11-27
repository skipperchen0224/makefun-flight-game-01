// HUD: the DOM readouts (speed / altitude / heading / fuel / score / rings / combo)
// and the six lit instruments drawn on a canvas: airspeed, attitude, heading,
// altitude, vertical speed, throttle + fuel.

import { FONT } from './config.js';

const KT = 1.94384;

export class Hud {
  constructor() {
    this.el = {};
    for (const id of ['h-spd', 'h-alt', 'h-hdg', 'h-vs', 'h-fuel', 'h-gear', 'h-flap',
      'h-score', 'h-obj', 'h-combo', 'h-time', 'h-thr', 'thr-fill', 'warn', 'msg']) {
      this.el[id] = document.getElementById(id);
    }
    this.gauges = document.getElementById('gauges');
    this.g = this.gauges.getContext('2d');
    this._msgTimer = 0;
  }

  show(inGame) {
    document.getElementById('hud').style.display = inGame ? 'block' : 'none';
    document.getElementById('menu').style.display = inGame ? 'none' : 'flex';
  }

  warn(text) {
    const w = this.el.warn;
    if (!text) { w.style.display = 'none'; return; }
    w.textContent = text;
    w.style.display = 'block';
  }

  flash(text, seconds = 2.2) {
    this.el.msg.textContent = text;
    this.el.msg.style.display = 'block';
    this._msgTimer = seconds;
  }

  update(dt, flight, mission, timeLeft) {
    if (this._msgTimer > 0) {
      this._msgTimer -= dt;
      if (this._msgTimer <= 0) this.el.msg.style.display = 'none';
    }
    const kt = Math.round(flight.speed * KT);
    this.el['h-spd'].textContent = kt;
    this.el['h-alt'].textContent = Math.max(0, Math.round(flight.pos.y - flight.terrainBelow()));
    this.el['h-hdg'].textContent = String(Math.round(flight.heading)).padStart(3, '0');
    this.el['h-vs'].textContent = (flight.vspeed >= 0 ? '+' : '') + flight.vspeed.toFixed(1);
    this.el['h-fuel'].textContent = Math.round(flight.fuel);
    this.el['h-gear'].textContent = flight.gearDown ? 'GEAR DN' : 'GEAR UP';
    this.el['h-flap'].textContent = flight.flaps > 0 ? '· FLAPS' : '';
    this.el['h-score'].textContent = mission ? mission.score : 0;
    this.el['h-obj'].textContent = mission ? mission.objectiveText() : '';
    this.el['h-combo'].textContent = mission && mission.combo > 1 ? `COMBO ×${mission.combo.toFixed(2)}` : '';
    const t = Math.max(0, Math.ceil(timeLeft || 0));
    this.el['h-time'].textContent = mission && mission.mission.par > 0
      ? `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
      : (mission ? `T+${Math.floor(mission.elapsed)}s` : '');
    this.el['h-thr'].textContent = Math.round(flight.throttle * 100);
    this.el['thr-fill'].style.width = `${flight.throttle * 100}%`;
    if (flight.engineOut) this.warn('ENGINE OUT — GLIDE TO A RUNWAY');
    else if (flight.stalled) this.warn('⚠ STALL ⚠');
    else if (flight.fuel < flight.fuelMax * 0.12) this.warn('LOW FUEL');
    else this.warn(null);
    this._drawGauges(flight, mission);
  }

  _dial(cx, cy, r, label) {
    const g = this.g;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = '#0d1520'; g.fill();
    g.lineWidth = 2; g.strokeStyle = '#7ee0ff'; g.stroke();
    g.beginPath(); g.arc(cx, cy, r - 4, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(126,224,255,.35)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#7ee0ff'; g.font = `600 9px ${FONT}`; g.textAlign = 'center';
    g.fillText(label, cx, cy + r - 9);
  }

  _needle(cx, cy, r, angle, colour = '#ffd75e') {
    const g = this.g;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(angle) * (r - 8), cy - Math.cos(angle) * (r - 8));
    g.strokeStyle = colour; g.lineWidth = 2.5; g.stroke();
    g.beginPath(); g.arc(cx, cy, 3, 0, Math.PI * 2); g.fillStyle = colour; g.fill();
  }

  _drawGauges(f, mission) {
    const g = this.g;
    const W = this.gauges.width, H = this.gauges.height;
    g.clearRect(0, 0, W, H);
    const r = 30, y = 46;
    // 1. Airspeed (kt), 0..200
    this._dial(40, y, r, 'AIRSPEED');
    this._needle(40, y, r, ((f.speed * KT) / 200) * Math.PI * 1.5 - Math.PI * 0.75);
    g.fillStyle = '#eef1f5'; g.font = `700 13px ${FONT}`; g.textAlign = 'center';
    g.fillText(String(Math.round(f.speed * KT)), 40, y + 5);
    // 2. Attitude: artificial horizon.
    this._dial(110, y, r, 'ATTITUDE');
    g.save();
    g.beginPath(); g.arc(110, y, r - 2, 0, Math.PI * 2); g.clip();
    g.translate(110, y);
    g.rotate(-(f.roll * Math.PI) / 180);
    g.translate(0, (f.pitch * 1.4));
    g.fillStyle = '#2e6fb8'; g.fillRect(-r, -r, r * 2, r);
    g.fillStyle = '#8a6a3e'; g.fillRect(-r, 0, r * 2, r);
    g.fillStyle = '#eef1f5'; g.fillRect(-r, -1, r * 2, 2);
    g.restore();
    g.fillStyle = '#ffd75e';
    g.fillRect(110 - 12, y - 1, 24, 2);
    // 3. Heading compass.
    this._dial(180, y, r, 'HEADING');
    g.save();
    g.translate(180, y);
    g.rotate(-(f.heading * Math.PI) / 180);
    g.fillStyle = '#7ee0ff'; g.font = `700 10px ${FONT}`; g.textAlign = 'center';
    for (let d = 0; d < 360; d += 30) {
      const a = (d * Math.PI) / 180;
      g.fillText(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][d / 30], Math.sin(a) * (r - 10), -Math.cos(a) * (r - 10) + 3);
    }
    g.restore();
    this._needle(180, y, r, 0, '#ff5a4e');
    // 4. Altitude (m AGL), 0..600
    this._dial(250, y, r, 'ALTITUDE');
    const alt = Math.max(0, f.pos.y - f.terrainBelow());
    this._needle(250, y, r, (Math.min(alt, 600) / 600) * Math.PI * 1.5 - Math.PI * 0.75);
    g.fillStyle = '#eef1f5'; g.font = `700 12px ${FONT}`;
    g.fillText(String(Math.round(alt)), 250, y + 5);
    // 5. Vertical speed, -10..+10 m/s.
    this._dial(320, y, r, 'VERT SPD');
    this._needle(320, y, r, (Math.max(-10, Math.min(10, f.vspeed)) / 10) * Math.PI * 0.75);
    // 6. Throttle / fuel bar (bottom strip).
    g.fillStyle = '#7ee0ff'; g.font = `600 9px ${FONT}`; g.textAlign = 'left';
    g.fillText('THR', 14, 100);
    g.fillStyle = 'rgba(255,255,255,.15)';
    g.fillRect(44, 92, 140, 10);
    g.fillStyle = '#37c978';
    g.fillRect(44, 92, 140 * f.throttle, 10);
    g.fillStyle = '#7ee0ff';
    g.fillText('FUEL', 200, 100);
    g.fillStyle = 'rgba(255,255,255,.15)';
    g.fillRect(236, 92, 110, 10);
    g.fillStyle = f.fuel < f.fuelMax * 0.15 ? '#ff5a4e' : '#ffd75e';
    g.fillRect(236, 92, 110 * (f.fuel / f.fuelMax), 10);
    g.fillStyle = '#8fa3b8'; g.font = `10px ${FONT}`;
    g.fillText(`${Math.round(f.fuel)} L`, 236, 110);
    g.fillText(`HULL ${Math.round(f.hull)}/${Math.round(f.hullMax)}`, 14, 110);
    if (mission) g.fillText(`COMBO ×${mission.combo.toFixed(2)}`, 200, 110);
  }
}
