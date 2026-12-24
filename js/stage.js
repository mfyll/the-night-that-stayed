'use strict';
// Staging for conversations: people step into place, look at whoever is speaking,
// and the camera looks for an angle that no tree, house or bystander is standing in.
const STG = St.stg = { ray: new T3.Raycaster(), a: new T3.Vector3(), d: new T3.Vector3() };
// solid scenery close to a point, as plain meshes that a ray can hit
STG.near = (x, z, R, skip) => {
  const W = G.world, out = [], sp = new T3.Sphere(), skipG = new Set(skip.map(n => n?.m?.g).filter(Boolean));
  for (const k in W.inst) { const L = W.inst[k]; if (/^(tuft|shroom)/.test(k)) continue; for (const e of L.a) if (hyp(e.x - x, e.z - z) < R) { const m = new T3.Mesh(L.geo, L.mat); m.matrixWorld.copy(e.m); out.push(m); } }
  const walk = o => { if (!o.visible || o === W.ground || o.isInstancedMesh || o === W.bd || skipG.has(o)) return; if (o.isMesh && !o.material.transparent) { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (sp.radius < 14 && hyp(sp.center.x - x, sp.center.z - z) < R + sp.radius) out.push(o); } o.children.forEach(walk); };
  W.g.updateMatrixWorld(true); W.g.children.forEach(walk); return out;
};
STG.eye = (yaw, pitch, dist, x, y, z) => { const h = Math.cos(pitch) * dist; return [x + Math.sin(yaw) * h, y + Math.sin(pitch) * dist, z + Math.cos(yaw) * h]; };
STG.hidden = (list, eye, x, y, z) => { const { ray, a, d } = STG; a.set(x, y, z); d.set(eye[0] - x, eye[1] - y, eye[2] - z); const far = d.length(); ray.set(a, d.normalize()); ray.near = .05; ray.far = far; return list.some(m => ray.intersectObject(m, false).length > 0); };
// the best way to look at a group. P: people as { x, z, h }, liv: which one should stand to the right
St.angle = ({ x, z, dist, pitch, P, skip = [], A = null, B = null, yaw = 0, reach = 1.3 }) => {
  const W = G.world, list = STG.near(x, z, dist + 3, skip), pt = pitch * Math.PI / 180, y = W.h(x, z) + .9, Y = [], H = []; const n = Math.round(reach / .16);
  for (let i = -n; i <= n; i++) { const a = yaw + i * .16, e = STG.eye(a, pt, dist, x, y, z); let c = 0; for (const p of P) { const gy = W.h(p.x, p.z), h = p.h || 1.9; for (const k of [.3, .6, .9]) if (STG.hidden(list, e, p.x, gy + h * k, p.z)) c += k > .8 ? 3 : 1.4; } Y.push(a); H.push(c); }
  let best = yaw, bc = 1e9; Y.forEach((a, i) => { let c = H[i] + .45 * ((H[i - 1] ?? H[i]) + (H[i + 1] ?? H[i])) + Math.abs(a - yaw) * .6; if (A && B) { const th = Math.atan2(B.x - A.x, B.z - A.z); c += (1 - Math.sin(th - a)) * 1.7; } if (c < bc) { bc = c; best = a; } }); STG.last = { cost: bc, list: list.length }; return { yaw: best, cost: bc };
};
// can Liv stand here?
St.free = (x, z, r = .46, self) => { const e = { x, z, r }; const c = self?.col, o = c?.off; if (c) c.off = true; G.world.push(e); if (c) c.off = o; return hyp(e.x - x, e.z - z) < .1; };
St.goTo = (x, z, max = 2.2) => new Promise(r => { const p = G.pl; p.go = { x, z }; let t = 0, lx = p.x, lz = p.z, st = 0; const f = () => { if (G.pl !== p) return r(); t += .1; st = hyp(p.x - lx, p.z - lz) < .05 ? st + 1 : 0; lx = p.x; lz = p.z; if (!p.go || t > max || st > 4) { p.go = null; return r(); } G.after(.1, f); }; G.after(.1, f); });
// two people face to face, side-on to the camera
St.stage = async (n, o = {}) => {
  const p = G.pl, W = G.world, d = o.d || 1.85, dist = o.dist || 9, pitch = o.pitch || 21, th0 = Math.atan2(p.x - n.x, p.z - n.z); let best = null; St.look = n.id || o.id || null; St.lookAt = n;
  for (let i = 0; i < 16; i++) { const th = i / 16 * TAU, x = n.x + Math.sin(th) * d, z = n.z + Math.cos(th) * d; if (!St.free(x, z, .46, n)) continue; const far = hyp(x - p.x, z - p.z); let c = far * .32 + (n.m0 !== undefined ? (1 - Math.cos(th - n.m0)) * .35 : 0); for (const u of Object.values(W.npcs)) if (u !== n && u.m.g.visible && hyp(u.x - x, u.z - z) < 2.3) c += (2.3 - hyp(u.x - x, u.z - z)) * 2.5; const side = Math.sin(th); c += side < 0 ? .9 : 0; c += Math.abs(Math.cos(th)) * .8; if (!best || c < best.c) (best = { c, x, z }); }
  best ||= { x: n.x + Math.sin(th0) * d, z: n.z + Math.cos(th0) * d };
  const set = (x, z, k) => { const a = St.angle({ x: (n.x + x) / 2, z: (n.z + z) / 2, dist, pitch, P: [{ x: n.x, z: n.z, h: o.h }, { x, z }], skip: [n], A: n, B: { x, z } }); G.camO = { x: (n.x + x) / 2, z: (n.z + z) / 2, y: o.y ?? .9, dist, pitch, yaw: a.yaw, k: k || 2.8 }; return a; };
  set(best.x, best.z); const far = hyp(best.x - p.x, best.z - p.z); if (far > .25) await St.goTo(best.x, best.z, o.max || 2.2); if (hyp(p.x - n.x, p.z - n.z) > d + 3) { p.x = best.x; p.z = best.z; }
  if (hyp(p.x - best.x, p.z - best.z) > .4) set(p.x, p.z);
  const away = Math.atan2(p.x - n.x, p.z - n.z), yw = G.camO.yaw; for (const [k, b] of [[1.15, .55], [1, -.6], [.2, 1.3], [1.6, 0]]) { const x = p.x + Math.sin(away) * k - Math.sin(yw) * b, z = p.z + Math.cos(away) * k - Math.cos(yw) * b; if (St.free(x, z, .3) || k === 1.6) { St.slot = { x, z }; break; } }
};
// several people come running to Liv and stand around her
St.gather = async ids => {
  const p = G.pl, W = G.world, L = ids.map(i => W.npcs[i]).filter(Boolean), used = [], a0 = St.angle({ x: p.x, z: p.z, dist: 12, pitch: 26, P: [[0, 0], [2.3, 0], [-2.3, 0], [1.2, -2], [-1.2, -2]].map(([a, b]) => ({ x: p.x + a, z: p.z + b })), reach: 1.3 }).yaw, list = STG.near(p.x, p.z, 14, L), eye = STG.eye(a0, .45, 12, p.x, W.h(p.x, p.z) + .9, p.z); L.forEach(n => n.home ||= { x: n.x, z: n.z, m0: n.m0 }); p.go = null;
  for (const n of L) { let s = null; for (const r of [2.3, 2.9, 3.6]) { for (const q of [-62, 62, -34, 34, -90, 90, -48, 48]) { const th = a0 + Math.PI + q * Math.PI / 180, x = p.x + Math.sin(th) * r, z = p.z + Math.cos(th) * r; if (used.some(u => hyp(u.x - x, u.z - z) < 1.15) || !St.free(x, z, .42) || [.7, 1.75].some(k => [-.25, .25].some(j => STG.hidden(list, eye, x + j * Math.cos(a0), W.h(x, z) + k, z - j * Math.sin(a0))))) continue; s = { x, z, th }; break; } if (s) break; } s ||= { x: p.x + rand(-2, 2), z: p.z - 2, th: Math.PI }; used.push(s); n.col.off = true; const e = { x: s.x + Math.sin(s.th) * 6, z: s.z + Math.cos(s.th) * 6, r: .4 }; W.push(e); n.x = e.x; n.z = e.z; n.m.g.position.set(n.x, W.h(n.x, n.z), n.z); n.go = s; n.look = 1; }
  const cx = [p, ...used].reduce((s, q) => s + q.x, 0) / (used.length + 1), cz = [p, ...used].reduce((s, q) => s + q.z, 0) / (used.length + 1); const cam = { x: cx, z: cz, dist: 12, pitch: 26 }; G.camO = { ...cam, y: .9, yaw: St.angle({ ...cam, P: [p, ...used].map(q => ({ x: q.x, z: q.z })), skip: L, yaw: a0, reach: .17 }).yaw, k: 2.8 }; await wait(1.05);
};
St.goHome = () => { for (const n of Object.values(G.world.npcs)) if (n.home) { Object.assign(n, n.home); n.home = n.go = null; n.look = 0; if (n.col) { n.col.off = false; n.col.x = n.x; n.col.z = n.z; } if (n.u) { n.u.x = n.x; n.u.z = n.z; } n.m.g.position.set(n.x, G.world.h(n.x, n.z), n.z); n.m.g.rotation.y = n.m0; } };
// an open spot some way off from Liv
St.spot = (cx, cz, far) => { let b = null; for (let i = 0; i < 24; i++) for (const r of [2, 4, 6, 8]) { const a = i / 24 * TAU, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, d = hyp(x - G.pl.x, z - G.pl.z); if (!St.free(x, z, 1.6)) continue; const c = Math.abs(d - far) + r * .1; if (!b || c < b.c) b = { c, x, z }; } return b || { x: cx, z: cz }; };
