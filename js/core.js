'use strict';
// Shared state, maths, input and saving. Every other file hangs things on G.
const G = { time: 0, dt: 0, mode: 'title', shake: 0, hitstop: 0, slow: 1, ents: [], q: {} };
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const hyp = Math.hypot;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
function noise2(x, y) { const xi = Math.floor(x), yi = Math.floor(y); let a = x - xi, b = y - yi; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), a), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), a), b); }

// ---------- settings and save ----------
const SAVE_KEY = 'night-that-stayed.save.v1', OPT_KEY = 'night-that-stayed.options.v1';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};
G.opt = Object.assign({ music: .7, sfx: .8, quality: 'auto', shake: true, diff: 1, textSpeed: 1 }, store.get(OPT_KEY) || {});
const saveOpt = () => store.set(OPT_KEY, G.opt);
function newSave() {
  return { v: 1, zone: 'village', spawn: 'start', lvl: 1, xp: 0, hp: 100, glims: 0, iron: 0, staff: 0, buns: 2, bunMax: 2, perks: {}, heart: { kind: 0, brave: 0, clever: 0 }, lamps: {}, chests: {}, letters: {}, goats: {}, walls: {}, cleared: {}, f: {}, time: 0, deaths: 0, kills: 0 };
}
let S = newSave();
function save() { S.hp = G.pl ? Math.max(1, Math.round(G.pl.hp)) : S.hp; if (G.noSave) return false; const ok = store.set(SAVE_KEY, S); G.ui?.saved?.(ok); return ok; }
const loadSave = () => { const s = store.get(SAVE_KEY); return s && s.v === 1 ? Object.assign(newSave(), s) : null; };

// ---------- input ----------
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyJ: 'attack', Space: 'dodge', KeyK: 'dodge', ShiftLeft: 'dodge', ShiftRight: 'dodge', KeyE: 'use', Enter: 'use', KeyF: 'use',
  Digit1: 'a1', Digit2: 'a2', Digit3: 'a3', KeyU: 'a1', KeyI: 'a2', KeyO: 'a3', KeyQ: 'bun', KeyH: 'bun',
  Escape: 'pause', KeyP: 'pause', KeyM: 'map', Tab: 'map'
};
const PAD = { 0: 'dodge', 1: 'use', 2: 'attack', 3: 'bun', 4: 'a1', 5: 'a2', 7: 'a3', 9: 'pause', 8: 'map', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const I = {
  held: {}, hit: {}, mx: 0, my: 0, mouseAim: 0, stick: { x: 0, y: 0 }, touch: false, pad: false, padHeld: {},
  press(a) { if (!this.held[a]) this.hit[a] = .16; this.held[a] = true; },
  release(a) { this.held[a] = false; },
  // buffered presses: an input made slightly early still counts
  take(a) { if (this.hit[a] > 0) { this.hit[a] = 0; return true; } return false; },
  clear() { this.hit = {}; },
  tick(dt) {
    for (const k in this.hit) this.hit[k] -= dt;
    let p = null; try { p = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected); } catch (e) { }
    this.px = this.py = 0;
    if (p) {
      const dz = v => Math.abs(v) < .2 ? 0 : v;
      this.px = dz(p.axes[0] || 0); this.py = dz(p.axes[1] || 0);
      if (this.px || this.py) { this.pad = true; this.mouseAim = 0; }
      for (const b in PAD) { const on = !!p.buttons[b]?.pressed, a = PAD[b]; if (on && !this.padHeld[b]) { this.pad = true; this.mouseAim = 0; this.press(a); G.ui?.nav(a); } if (!on && this.padHeld[b]) this.release(a); this.padHeld[b] = on; }
    }
    this.mouseAim = Math.max(0, this.mouseAim - dt);
  },
  move() {
    let x = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0) + this.stick.x + this.px, y = (this.held.down ? 1 : 0) - (this.held.up ? 1 : 0) + this.stick.y + this.py;
    const l = hyp(x, y); if (l > 1) { x /= l; y /= l; } return { x, y, l: Math.min(l, 1) };
  }
};
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
  const a = KEYMAP[e.code]; if (!a || e.ctrlKey || e.metaKey) return;
  I.pad = false; if (I.touch) { I.touch = false; document.body.classList.remove('touch'); }
  // Enter and Space already click a focused button; every other key is ours
  if ((e.code === 'Enter' || e.code === 'Space') && e.target.closest?.('button,input')) return;
  e.preventDefault();
  if (!e.repeat) { I.press(a); G.ui?.nav(e.code === 'Space' ? 'use' : a); }
});
addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) I.release(a); });
addEventListener('blur', () => { I.held = {}; I.stick.x = I.stick.y = 0; });
