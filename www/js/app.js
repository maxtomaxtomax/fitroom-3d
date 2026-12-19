/* FitRoom 3D — main app. Plain script, no build step. Units: cm in data, metres in the 3D scene. */
(function () {
'use strict';
const $ = i => document.getElementById(i);
const T = k => window.I18N.T(k);
const L = () => window.I18N.lang;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 9);
let tt; const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800) };
const native = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

/* ================= data ================= */
const TYPES = {sofa: '소파', bed: '침대', table: '테이블·식탁', desk: '책상', chair: '의자', cabinet: '수납장·서랍장', shelf: '책장·선반', tv: 'TV', curtain: '커튼', rug: '러그·카펫', box: '박스형 (가전·기타)'};
const FLOORS = {wood: '원목 마루', light: '밝은 마루', tile: '타일', carpet: '카펫', plain: '단색'};
const WALLS = {N: '뒤쪽 벽', S: '앞쪽 벽', W: '왼쪽 벽', E: '오른쪽 벽'};
const KEY = 'fitroom-v2';
function newRoom(name) {
  return {id: uid(), name, w: 400, d: 320, h: 240, floor: '#b98d62', floorMat: 'wood', wall: '#eeebe4', photo: null, showPhoto: true, plan: null,
    openings: [{id: uid(), kind: 'door', wall: 'S', pos: 120, w: 90, h: 210}, {id: uid(), kind: 'window', wall: 'N', pos: 0, w: 180, h: 130, sill: 80}], items: []};
}
function sampleRoom() {
  const r = newRoom('거실');
  r.items = [
    {id: uid(), name: '3인 소파 (예시)', type: 'sofa', w: 210, d: 90, h: 85, color: '#5b6b7a', x: 0, z: -110, rot: 0},
    {id: uid(), name: '거실 테이블 (예시)', type: 'table', w: 110, d: 55, h: 42, color: '#a0703f', x: 0, z: -10, rot: 0},
    {id: uid(), name: '러그 (예시)', type: 'rug', w: 200, d: 140, h: 1, color: '#c9c2b4', x: 0, z: -40, rot: 0},
    {id: uid(), name: '수납장 (예시)', type: 'cabinet', w: 80, d: 40, h: 180, color: '#e3ddcf', x: -178, z: 90, rot: 90},
    {id: uid(), name: '커튼 (예시)', type: 'curtain', w: 60, d: 15, h: 230, color: '#cdbf9f', x: -125, z: -150, rot: 0},
    {id: uid(), name: '커튼 (예시)', type: 'curtain', w: 60, d: 15, h: 230, color: '#cdbf9f', x: 125, z: -150, rot: 0}];
  return r;
}
let S;
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null') } catch (e) {}
  if (!s) {   // migrate the first prototype's data
    try {
      const o = JSON.parse(localStorage.getItem('fitroom-v1') || 'null');
      if (o && o.room) { const r = newRoom('거실'); Object.assign(r, {w: o.room.w, d: o.room.d, h: o.room.h, floor: o.room.floor, wall: o.room.wall, photo: o.room.photo, showPhoto: o.room.showPhoto}); r.items = o.items.map(i => ({...i, id: i.id || uid()})); s = {pro: !!o.pro, rooms: [r]} }
    } catch (e) {}
  }
  if (!s || !s.rooms || !s.rooms.length) s = {pro: false, rooms: [sampleRoom()]};
  s.lib ??= []; s.delivery ??= {dw: 90, dh: 205, lift: true, lw: 90, lh: 210, ld: 150};
  if (!s.rooms.find(r => r.id === s.cur)) s.cur = s.rooms[0].id;
  for (const r of s.rooms) { r.openings ??= []; r.floorMat ??= 'plain'; r.items.forEach(i => i.id ??= uid()) }
  return s;
}
let saveWarned = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveWarned = false }
  catch (e) { if (!saveWarned) { saveWarned = true; toast(T('저장 공간이 부족해요. 사진이 있는 가구를 몇 개 지워 주세요.')) } }
}
const room = () => S.rooms.find(r => r.id === S.cur);
const items = () => room().items;
const find = id => items().find(i => i.id === id);
let sel = null;

/* undo: whole-room snapshots */
const undoStack = [];
function pushUndo() { undoStack.push(JSON.stringify(room())); if (undoStack.length > 40) undoStack.shift(); $('undo').disabled = false }
function undo() {
  const s = undoStack.pop(); if (!s) return;
  const r = JSON.parse(s), i = S.rooms.findIndex(x => x.id === r.id); if (i < 0) return;
  S.rooms[i] = r; S.cur = r.id; sel = null; rebuildAll(); save(); $('undo').disabled = !undoStack.length;
}

/* ================= 3D ================= */
if (!window.THREE || !THREE.OrbitControls) { $('loading').textContent = T('3D 엔진을 불러오지 못했어요. 앱을 다시 열어 주세요.'); throw new Error('three missing') }
const cv = $('cv'), stage = $('stage');
const R3 = new THREE.WebGLRenderer({canvas: cv, antialias: true, preserveDrawingBuffer: false});
const lowEnd = matchMedia('(pointer:coarse)').matches;
R3.setPixelRatio(Math.min(devicePixelRatio, lowEnd ? 1.5 : 2)); R3.shadowMap.enabled = true; R3.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(45, 1, .05, 200);
const ctl = new THREE.OrbitControls(cam, cv);
ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2 - .03; ctl.minDistance = .5; ctl.maxDistance = 40;
scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a4a, .7));
const sun = new THREE.DirectionalLight(0xffffff, .55); sun.castShadow = true; sun.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048); sun.shadow.bias = -.0005; scene.add(sun);
let dirty = true; const req = () => { dirty = true };   // draw only when something changed: saves battery
const loader = new THREE.TextureLoader();
const tex = url => loader.load(url, req);
const G = new Map();   // item id → THREE.Group
let roomG = null;
function dispose(o) { o.traverse(n => { n.geometry && n.geometry.dispose(); const m = n.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.map && x.map.dispose(); x.dispose() }) }) }

function label(text, sc = 1) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = 'rgba(18,64,224,.92)';
  x.font = 'bold 58px "Space Grotesk","Noto Sans KR",sans-serif'; const w = Math.min(500, x.measureText(text).width + 48);
  x.beginPath(); x.roundRect ? x.roundRect((512 - w) / 2, 14, w, 100, 50) : x.rect((512 - w) / 2, 14, w, 100); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 66);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), depthTest: false}));
  s.scale.set(.8 * sc, .2 * sc, 1); s.renderOrder = 5; return s;
}
// procedural floor textures, one metre per repeat
function floorTex(kind, color) {
  if (kind === 'plain') return null;
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), base = new THREE.Color(color);
  const shade = k => '#' + base.clone().multiplyScalar(k).getHexString();
  x.fillStyle = shade(1); x.fillRect(0, 0, 256, 256);
  if (kind === 'wood' || kind === 'light') {
    const n = kind === 'wood' ? 6 : 8, hgt = 256 / n;
    for (let i = 0; i < n; i++) {
      const off = (i * 97) % 256;
      for (const sx of [-off, 256 - off]) { x.fillStyle = shade(.88 + ((i * 37 + sx) % 7) / 30); x.fillRect(sx, i * hgt, 256, hgt - 1) }
      x.fillStyle = shade(.7); x.fillRect(0, i * hgt + hgt - 1, 256, 1); x.fillRect(256 - off, i * hgt, 1, hgt);
      x.globalAlpha = .08; x.fillStyle = '#000';
      for (let k = 0; k < 6; k++) x.fillRect(0, i * hgt + 3 + k * hgt / 7, 256, .6);
      x.globalAlpha = 1;
    }
  } else if (kind === 'tile') {
    x.fillStyle = shade(.78); for (let i = 0; i <= 2; i++) { x.fillRect(i * 128 - 1, 0, 2, 256); x.fillRect(0, i * 128 - 1, 256, 2) }
  } else if (kind === 'carpet') {
    const im = x.getImageData(0, 0, 256, 256), p = im.data;
    for (let i = 0; i < p.length; i += 4) { const k = .85 + Math.random() * .25; p[i] *= k; p[i + 1] *= k; p[i + 2] *= k }
    x.putImageData(im, 0, 0);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// door/window frames sit on the inside face of a wall
function wallFrame(r, o) {
  const W = r.w / 100, D = r.d / 100, p = o.pos / 100;
  const at = {N: [p, -D / 2, 0], S: [p, D / 2, Math.PI], W: [-W / 2, p, Math.PI / 2], E: [W / 2, p, -Math.PI / 2]}[o.wall];
  const g = new THREE.Group();
  if (o.wall === 'N' || o.wall === 'S') g.position.set(at[0], 0, at[1]); else g.position.set(at[0], 0, at[1]);
  g.rotation.y = at[2]; return g;
}
function buildOpening(r, o) {
  const g = wallFrame(r, o), w = o.w / 100, h = o.h / 100;
  const frame = new THREE.MeshStandardMaterial({color: 0xf6f3ee, roughness: .7});
  if (o.kind === 'door') {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w - .04, h - .02, .03), new THREE.MeshStandardMaterial({color: 0x8a6a48, roughness: .6}));
    leaf.position.set(0, (h - .02) / 2, .02); g.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.025, 10, 8), new THREE.MeshStandardMaterial({color: 0xc9c2b0, metalness: .6, roughness: .3}));
    knob.position.set(w / 2 - .1, 1, .05); g.add(knob);
    for (const [fw, fh, fx, fy] of [[.04, h, -w / 2, h / 2], [.04, h, w / 2, h / 2], [w + .04, .04, 0, h]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, .05), frame); f.position.set(fx, fy, .02); g.add(f) }
    const arc = new THREE.Mesh(new THREE.CircleGeometry(w, 24, 0, Math.PI / 2), new THREE.MeshBasicMaterial({color: 0x1240e0, transparent: true, opacity: .12, depthWrite: false}));
    arc.rotation.x = Math.PI / 2; arc.scale.z = -1; arc.position.set(-w / 2, .004, 0); g.add(arc);
  } else {
    const s = (o.sill ?? 80) / 100;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - .06, h - .06, .01), new THREE.MeshStandardMaterial({color: 0xbfe0ff, transparent: true, opacity: .6, roughness: .1}));
    glass.position.set(0, s + h / 2, .01); g.add(glass);
    for (const [fw, fh, fx, fy] of [[.05, h, -w / 2, s + h / 2], [.05, h, w / 2, s + h / 2], [w + .05, .05, 0, s + h], [w + .1, .05, 0, s], [.03, h, 0, s + h / 2]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fw > w ? .08 : .05), frame); f.position.set(fx, fy, .025); g.add(f) }
  }
  g.traverse(n => { if (n.isMesh) n.userData.open = o.id });
  return g;
}
function buildRoom() {
  if (roomG) { scene.remove(roomG); dispose(roomG) }
  roomG = new THREE.Group();
  const r = room(), W = r.w / 100, D = r.d / 100, H = r.h / 100, m = Math.max(W, D);
  scene.background = new THREE.Color(getComputedStyle(stage).backgroundColor);
  const ft = floorTex(r.floorMat, r.floor); if (ft) ft.repeat.set(W, D);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({color: ft ? 0xffffff : r.floor, map: ft, roughness: .85}));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; roomG.add(floor);
  if (r.plan && r.plan.img) {
    const p = r.plan, pw = p.iw / p.ppc / 100, ph = p.ih / p.ppc / 100;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({map: tex(p.img), transparent: true, opacity: (p.op ?? 60) / 100, depthWrite: false}));
    pm.rotation.x = -Math.PI / 2; pm.position.set((p.ox || 0) / 100, .004, (p.oz || 0) / 100); pm.renderOrder = 1; roomG.add(pm);
  }
  const wm = new THREE.MeshStandardMaterial({color: r.wall, roughness: .95});
  const wall = (gw, x, z, ry, mat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(gw, H), mat); p.position.set(x, H / 2, z); p.rotation.y = ry; p.receiveShadow = true; roomG.add(p) };
  const back = r.photo && r.showPhoto ? new THREE.MeshStandardMaterial({map: tex(r.photo), roughness: .95}) : wm;
  wall(W, 0, -D / 2, 0, back); wall(W, 0, D / 2, Math.PI, wm); wall(D, -W / 2, 0, Math.PI / 2, wm); wall(D, W / 2, 0, -Math.PI / 2, wm);
  const ed = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), new THREE.LineBasicMaterial({color: 0x1240e0, transparent: true, opacity: .35}));
  ed.position.y = H / 2; roomG.add(ed);
  for (const o of r.openings) { const og = buildOpening(r, o); og.userData.wall = o.wall; roomG.add(og) }
  const a = label(T('가로') + ' ' + r.w + 'cm'); a.position.set(0, .05, D / 2 + .3); roomG.add(a);
  const b = label(T('세로') + ' ' + r.d + 'cm'); b.position.set(W / 2 + .45, .05, 0); roomG.add(b);
  scene.add(roomG);
  sun.position.set(m * .6, m * 1.5 + H, m * .8);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -m; sc.right = sc.top = m; sc.far = m * 4 + H * 2; sc.updateProjectionMatrix();
  req();
}
function mk(g, mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, .005), Math.max(h, .005), Math.max(d, .005)), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
function buildItem(it) {
  const g = new THREE.Group(), W = it.w / 100, D = it.d / 100, H = it.h / 100, col = new THREE.Color(it.color);
  const M = new THREE.MeshStandardMaterial({color: col, roughness: .8});
  const dk = new THREE.MeshStandardMaterial({color: col.clone().multiplyScalar(.55), roughness: .7});
  const lt = new THREE.MeshStandardMaterial({color: 0xf3f0e8, roughness: .95});
  const mats = [M, dk, lt];
  const photo = it.img && it.tex ? new THREE.MeshStandardMaterial({map: tex(it.img), transparent: true, alphaTest: .4, roughness: .8}) : null;
  if (photo) mats.push(photo);
  switch (it.type) {
    case 'sofa': {
      const sh = Math.min(H * .5, .45), aw = Math.min(W * .1, .2), bd = Math.min(D * .25, .25);
      mk(g, M, W, sh * .6, D, 0, sh * .3, 0); mk(g, M, W - 2 * aw, sh * .4, D - bd, 0, sh * .8, bd / 2); mk(g, M, W, H, bd, 0, H / 2, -D / 2 + bd / 2);
      for (const s of [-1, 1]) mk(g, dk, aw, H * .7, D - bd, s * (W / 2 - aw / 2), H * .35, bd / 2);
      break }
    case 'bed': {
      const fh = Math.min(.3, H * .35), mh = Math.min(.24, H * .3), hb = .07;
      mk(g, M, W, fh, D - hb, 0, fh / 2, hb / 2); mk(g, lt, W * .96, mh, (D - hb) * .97, 0, fh + mh / 2, hb / 2); mk(g, M, W, H, hb, 0, H / 2, -D / 2 + hb / 2);
      for (const s of W > 1.2 ? [-1, 1] : [0]) mk(g, lt, Math.min(.6, W * .4), .1, .35, s * W * .24, fh + mh + .05, -D / 2 + hb + .25);
      break }
    case 'table': case 'desk': {
      const t = Math.min(.04, H * .1), lw = Math.min(.05, W * .08);
      mk(g, M, W, t, D, 0, H - t / 2, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mk(g, dk, lw, H - t, lw, sx * (W / 2 - lw), (H - t) / 2, sz * (D / 2 - lw));
      if (it.type === 'desk') mk(g, M, W * .3, H * .35, D * .9, W / 2 - W * .15 - lw * 1.5, H - t - H * .175, 0);
      break }
    case 'chair': {
      const s = Math.min(H * .55, .46), lw = .035;
      mk(g, M, W, .05, D, 0, s, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mk(g, dk, lw, s, lw, sx * (W / 2 - lw), s / 2, sz * (D / 2 - lw));
      mk(g, M, W, H - s, .04, 0, s + (H - s) / 2, -D / 2 + .02);
      break }
    case 'shelf': {
      const n = Math.max(2, Math.round(H / .35)), th = .02;
      for (const sx of [-1, 1]) mk(g, M, th, H, D, sx * (W / 2 - th / 2), H / 2, 0);
      mk(g, dk, W, H, .01, 0, H / 2, -D / 2 + .005);
      for (let i = 0; i <= n; i++) mk(g, M, W - 2 * th, th, D - .01, 0, th / 2 + i * (H - th) / n, .005);
      break }
    case 'tv': {
      const sh = H * .42; mk(g, dk, W, H - sh, Math.min(D, .06), 0, sh + (H - sh) / 2, 0);
      if (photo) { const f = new THREE.Mesh(new THREE.PlaneGeometry(W * .96, (H - sh) * .94), photo); f.position.set(0, sh + (H - sh) / 2, Math.min(D, .06) / 2 + .002); g.add(f) }
      mk(g, dk, W * .3, .03, D, 0, sh - .14, 0); mk(g, dk, .05, .12, .05, 0, sh - .07, 0);
      break }
    case 'curtain': {
      const n = Math.max(4, Math.round(W / .1)), fw = W / n;
      mk(g, dk, W + .06, .03, .05, 0, H - .015, 0);
      for (let i = 0; i < n; i++) mk(g, i % 2 ? M : dk, fw * 1.08, H - .05, D * (i % 2 ? 1 : .45), -W / 2 + fw * (i + .5), (H - .05) / 2, i % 2 ? 0 : -D * .2);
      break }
    case 'rug': {
      const rh = Math.max(H, .008);
      const top = photo ? new THREE.MeshStandardMaterial({map: photo.map, roughness: .95}) : M;
      const r = new THREE.Mesh(new THREE.BoxGeometry(W, rh, D), [M, M, top, M, M, M]); r.position.y = rh / 2; r.receiveShadow = true; g.add(r);
      break }
    default: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [M, M, M, M, M, M]);
      body.position.y = H / 2; body.castShadow = body.receiveShadow = true; g.add(body);
      if (photo) { const f = new THREE.Mesh(new THREE.PlaneGeometry(W, H), photo); f.position.set(0, H / 2, D / 2 + .002); g.add(f) }
      else if (it.type === 'cabinet') {
        const n = W > .7 ? 2 : 1;
        for (let i = 0; i < n; i++) mk(g, dk, .02, Math.min(.18, H * .2), .02, (n === 1 ? W * .35 : (i ? .04 : -.04)), H * .55, D / 2 + .01);
        if (n === 2) mk(g, dk, .004, H * .96, .004, 0, H / 2, D / 2 + .002);
      }
    }
  }
  // a photo on sofas, beds and the like: show it as a small card on the front so the product is recognisable
  if (photo && !['box', 'cabinet', 'tv', 'rug'].includes(it.type)) {
    const ph = Math.min(H * .6, .5), pw = ph * 1.2, f = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), photo);
    f.position.set(0, H + ph / 2 + .05, 0); f.userData.card = true; g.add(f);
  }
  g.traverse(n => { if (n.isMesh) n.userData.item = it.id });
  g.userData.mats = mats;
  return g;
}
function place(it) { const g = G.get(it.id); if (!g) return; g.position.set(it.x / 100, 0, it.z / 100); g.rotation.y = -it.rot * Math.PI / 180; req() }
function rebuildItem(it) { const old = G.get(it.id); if (old) { scene.remove(old); dispose(old) } const g = buildItem(it); G.set(it.id, g); scene.add(g); place(it); if (selLine && selLine.parent === old) selLine = null }
function rebuildAll() { for (const [, g] of G) { scene.remove(g); dispose(g) } G.clear(); selLine = null; items().forEach(rebuildItem); buildRoom(); fillRoom(); analyze() }

/* selection outline + rotate handle */
let selLine = null;
const handle = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#1240e0'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 10; x.beginPath(); x.arc(64, 64, 30, -2.6, 1.6); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); const ax = 64 + 30 * Math.cos(1.6), ay = 64 + 30 * Math.sin(1.6); x.moveTo(ax - 16, ay + 2); x.lineTo(ax + 14, ay - 14); x.lineTo(ax + 14, ay + 18); x.fill();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), depthTest: false})); s.renderOrder = 10; s.visible = false; scene.add(s); return s;
})();
const tmpV = new THREE.Vector3();
function updHandle() {
  const it = sel && find(sel), g = it && G.get(it.id);
  if (!g) { handle.visible = false; return }
  g.updateMatrixWorld(true);
  handle.position.copy(g.localToWorld(tmpV.set(it.w / 200 + .12, Math.max(it.h / 100, .05) + .05, it.d / 200 + .12)));
  const k = Math.max(.16, Math.min(.35, cam.position.distanceTo(handle.position) * .045)); handle.scale.set(k, k, 1); handle.visible = true;
}
function outline() {
  if (selLine && selLine.parent !== G.get(sel)) { selLine.parent && selLine.parent.remove(selLine); selLine.geometry.dispose(); selLine = null }
  const it = sel && find(sel); if (!it) { updHandle(); return }
  if (!selLine) {
    const h = Math.max(it.h, 1) / 100;
    selLine = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w / 100 + .02, h + .02, it.d / 100 + .02)), new THREE.LineBasicMaterial({color: 0x1240e0}));
    selLine.position.y = h / 2; G.get(it.id).add(selLine);
  }
  updHandle();
}

/* ================= fit analysis ================= */
// footprint corners in cm (matches rotation.y = -rot)
function corners(it) {
  const a = -it.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), hw = it.w / 2, hd = it.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [it.x + x * c + z * s, it.z - x * s + z * c]);
}
const rectPoly = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
function overlap(p, q) {   // separating-axis test, 0.5 cm tolerance
  for (const P of [p, q]) for (let i = 0; i < 2; i++) {
    const ax = [P[i + 1][1] - P[i][1], P[i][0] - P[i + 1][0]], n = Math.hypot(ax[0], ax[1]), pr = Q => Q.map(v => v[0] * ax[0] + v[1] * ax[1]);
    const A = pr(p), B = pr(q);
    if (Math.max(...A) <= Math.min(...B) + .5 * n || Math.max(...B) <= Math.min(...A) + .5 * n) return false;
  }
  return true;
}
function segDist(p, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz) }
function gap(p, q) { let m = Infinity; for (const [A, B] of [[p, q], [q, p]]) for (const v of A) for (let i = 0; i < 4; i++) m = Math.min(m, segDist(v, B[i], B[(i + 1) % 4])); return m }
function doorZone(r, o) {   // floor area a door sweeps (cm)
  const hw = r.w / 2, hd = r.d / 2, a = o.pos - o.w / 2, b = o.pos + o.w / 2;
  return {N: rectPoly(a, -hd, b, -hd + o.w), S: rectPoly(a, hd - o.w, b, hd), W: rectPoly(-hw, a, -hw + o.w, b), E: rectPoly(hw - o.w, a, hw, b)}[o.wall];
}
function winZone(r, o) { const hw = r.w / 2, hd = r.d / 2, a = o.pos - o.w / 2, b = o.pos + o.w / 2, k = 25; return {N: rectPoly(a, -hd, b, -hd + k), S: rectPoly(a, hd - k, b, hd), W: rectPoly(-hw, a, -hw + k, b), E: rectPoly(hw - k, a, hw, b)}[o.wall] }
function delivery(it) {   // can it get in? smallest two sides through the opening, longest side through the cabin diagonally
  const s = [it.w, it.d, it.h].sort((a, b) => a - b), dv = S.delivery, out = [];
  if (['curtain', 'rug'].includes(it.type)) return out;
  const fits = (ow, oh) => (s[0] <= ow && s[1] <= oh) || (s[0] <= oh && s[1] <= ow);
  if (dv.dw && dv.dh && !fits(dv.dw, dv.dh)) out.push(['bad', T('현관문을 통과하지 못해요')]);
  else if (dv.lift && dv.lw && dv.lh && (!fits(dv.lw, dv.lh) || (dv.ld && s[2] > Math.hypot(dv.ld, dv.lh) - 5))) out.push(['tip', T('엘리베이터에 안 들어가요 (계단이나 사다리차 필요)')]);
  return out;
}
const ISSUES = new Map();   // id → [[level, text], …]
function analyze() {
  const r = room(), its = r.items, hw = r.w / 2, hd = r.d / 2, cs = new Map();
  for (const it of its) cs.set(it.id, corners(it));
  const solid = it => !['rug', 'curtain'].includes(it.type);
  for (const it of its) {
    const p = cs.get(it.id), out = [];
    if (p.some(([x, z]) => x < -hw - .5 || x > hw + .5 || z < -hd - .5 || z > hd + .5)) out.push(['bad', T('방 밖으로 나가요')]);
    if (it.h > r.h) out.push(['bad', T('천장보다 높아요')]);
    if (solid(it)) {
      for (const o of its) {
        if (o === it || !solid(o)) continue;
        const onTop = (it.type === 'tv' && o.h <= it.h * .45) || (o.type === 'tv' && it.h <= o.h * .45);
        if (!onTop && overlap(p, cs.get(o.id))) { out.push(['bad', T('다른 가구와 겹쳐요') + ` (${nameOf(o)})`]); break }
      }
      for (const o of r.openings) {
        if (o.kind === 'door' && overlap(p, doorZone(r, o))) out.push(['bad', T('문이 열리는 자리를 막아요')]);
        if (o.kind === 'window' && it.h > (o.sill ?? 80) + 5 && overlap(p, winZone(r, o))) out.push(['tip', T('창문을 가려요')]);
      }
      if (it.h >= 50) for (const o of its) {
        if (o === it || !solid(o) || o.h < 50) continue;
        const g = gap(p, cs.get(o.id));
        if (g > 3 && g < 60 && !overlap(p, cs.get(o.id))) { out.push(['tip', T('지나가기 좁아요') + ` (${nameOf(o)}${L() === 'en' ? ' gap ' : '와 '}${Math.round(g)}cm)`]); break }
      }
    }
    out.push(...delivery(it));
    ISSUES.set(it.id, out);
  }
  for (const it of its) {
    const g = G.get(it.id); if (!g) continue;
    const lv = level(it.id), em = lv === 'bad' ? 0x6a0000 : lv === 'tip' ? 0x4a3000 : it.id === sel ? 0x0b2470 : 0;
    g.userData.mats.forEach(m => m.emissive && m.emissive.setHex(em));
  }
  outline(); chip(); list(); req();
}
const level = id => { const a = ISSUES.get(id) || []; return a.some(x => x[0] === 'bad') ? 'bad' : a.length ? 'tip' : 'ok' };
function commit() { analyze(); save() }

/* ================= panels ================= */
const nameOf = it => (it.name && T(it.name)) || T(TYPES[it.type]);
function chip() {
  const c = $('chip'), it = sel && find(sel);
  if (!it) { c.style.display = 'none'; return }
  const p = corners(it), xs = p.map(v => v[0]), zs = p.map(v => v[1]), r = room(), hw = r.w / 2, hd = r.d / 2, cm = Math.round;
  const g = [cm(Math.min(...xs) + hw), cm(hw - Math.max(...xs)), cm(Math.min(...zs) + hd), cm(hd - Math.max(...zs))];
  const iss = ISSUES.get(it.id) || [];
  c.innerHTML = `<b>${esc(nameOf(it))}</b> · ${it.w}×${it.d}×${it.h}cm · ${it.rot}°<br>` +
    (L() === 'en' ? `Gap to wall: left ${g[0]} · right ${g[1]} · back ${g[2]} · front ${g[3]} cm` : `벽까지 왼쪽 ${g[0]} · 오른쪽 ${g[1]} · 뒤 ${g[2]} · 앞 ${g[3]} cm`) +
    (iss.length ? iss.map(([lv, t]) => `<span class="${lv === 'bad' ? 'warn' : 'tip'}">${esc(t)}</span>`).join('') : `<span class="ok"> · ${T('배치 가능')}</span>`);
  c.style.display = 'block';
}
function list() {
  const its = items(), n = {ok: 0, tip: 0, bad: 0}; its.forEach(i => n[level(i.id)]++);
  $('sum').innerHTML = `<div><b class="ok">${n.ok}</b>${T('배치 가능')}</div><div><b class="tipc">${n.tip}</b>${T('확인 필요')}</div><div><b class="bad">${n.bad}</b>${T('문제 있음')}</div>`;
  $('items').innerHTML = its.map(it => {
    const lv = level(it.id), iss = ISSUES.get(it.id) || [];
    const bg = it.img ? `background-image:url(${it.img})` : `background:${esc(it.color)}`;
    return `<li data-id="${esc(it.id)}" class="${it.id === sel ? 'sel' : ''}"><span class="sw" style="${bg}"></span><span class="tx">${esc(nameOf(it))}<br><span class="small">${it.w}×${it.d}×${it.h}cm</span></span><span class="st ${lv === 'bad' ? 'bad' : lv === 'tip' ? 'tipc' : 'ok'}">${iss.length ? iss.map(x => esc(x[1])).join('<br>') : T('배치 가능')}</span></li>`;
  }).join('') || `<li>${T('아직 가구가 없어요. 가구 추가 탭에서 넣어 보세요.')}</li>`;
  editor();
}
function editor() {
  const it = sel && find(sel); $('edit').hidden = !it; if (!it) return;
  for (const [id, k] of [['en', 'name'], ['ew', 'w'], ['ed', 'd'], ['eh', 'h'], ['et', 'type'], ['ec', 'color']]) if (document.activeElement !== $(id)) $(id).value = k === 'name' ? nameOf(it) : it[k];
  const a = $('eLink'); a.hidden = !it.link; if (it.link && /^https?:/i.test(it.link)) a.href = it.link;
}
function select(id) { sel = id; analyze() }
const typeOpts = () => Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${esc(T(v))}</option>`).join('');
function fillTypes() { for (const id of ['ft', 'et']) { const v = $(id).value; $(id).innerHTML = typeOpts(); if (v) $(id).value = v } $('rfm').innerHTML = Object.entries(FLOORS).map(([k, v]) => `<option value="${k}">${esc(T(v))}</option>`).join('') }
function fillRooms() { $('roomSel').innerHTML = S.rooms.map(r => `<option value="${esc(r.id)}">${esc(T(r.name))}</option>`).join(''); $('roomSel').value = S.cur }
function fillRoom() {
  const r = room(); fillRooms();
  $('rw').value = r.w; $('rd').value = r.d; $('rh').value = r.h; $('rf').value = r.floor; $('rc').value = r.wall; $('rfm').value = r.floorMat; $('rshow').checked = r.showPhoto;
  if (r.photo) $('rpi').src = r.photo; else $('rpi').removeAttribute('src');
  $('planCtl').hidden = !r.plan; if (r.plan) { $('pli').src = r.plan.img; $('plx').value = r.plan.ox || 0; $('plz').value = r.plan.oz || 0; $('plo').value = r.plan.op ?? 60 } else $('pli').removeAttribute('src');
  openList();
  const dv = S.delivery; $('dw').value = dv.dw; $('dh').value = dv.dh; $('lift').checked = dv.lift; $('lw').value = dv.lw; $('lh').value = dv.lh; $('ld').value = dv.ld; $('liftBox').hidden = !dv.lift;
}
function openList() {
  const r = room(), wl = Object.entries(WALLS).map(([k, v]) => `<option value="${k}">${esc(T(v))}</option>`).join('');
  $('opens').innerHTML = r.openings.map(o => {
    const len = o.wall === 'N' || o.wall === 'S' ? r.w : r.d;
    return `<li class="op" data-o="${esc(o.id)}"><span class="small">${o.kind === 'door' ? T('문') : T('창문')} · ${o.w}×${o.h}cm${o.kind === 'window' ? ' · ' + T('바닥에서') + ' ' + (o.sill ?? 80) + 'cm' : ''}</span>
      <select data-k="wall" aria-label="${T('벽')}">${wl.replace(`value="${o.wall}"`, `value="${o.wall}" selected`)}</select>
      <input data-k="pos" type="range" min="${-Math.round(len / 2 - o.w / 2)}" max="${Math.round(len / 2 - o.w / 2)}" value="${o.pos}" aria-label="${T('위치')}">
      <input data-k="w" type="number" inputmode="numeric" value="${o.w}" aria-label="${T('폭 (cm)')}">
      <button data-k="del" type="button" aria-label="${T('삭제')}">✕</button></li>`;
  }).join('') || `<li class="small">${T('문과 창문을 넣으면 문 열림 공간과 창문 가림도 검사해요.')}</li>`;
}
function libList() {
  $('libList').innerHTML = S.lib.map(it => {
    const bg = it.img ? `background-image:url(${it.img})` : `background:${esc(it.color)}`;
    return `<li data-l="${esc(it.lid)}"><span class="sw" style="${bg}"></span><span class="tx">${esc(nameOf(it))}<br><span class="small">${it.w}×${it.d}×${it.h}cm</span></span><button data-k="put" class="pri" type="button">${T('이 방에 놓기')}</button><button data-k="rm" type="button" aria-label="${T('삭제')}">✕</button></li>`;
  }).join('') || `<li class="small">${T('아직 저장한 가구가 없어요. 검사 탭에서 가구를 고르고 "내 가구에 저장"을 누르세요.')}</li>`;
}

/* ================= actions ================= */
function addItem(it, msg = true) {
  pushUndo(); it.id = uid(); it.rot ??= 0;
  if (it.x == null) { const t = ctl.target; it.x = Math.round(t.x * 100); it.z = Math.round(t.z * 100) }
  items().push(it); rebuildItem(it); select(it.id); save();
  if (msg) toast(T('방에 놓았어요. 끌어서 옮기고 파란 손잡이로 돌려 보세요.'));
}
function delSel() { const it = sel && find(sel); if (!it) return; pushUndo(); const g = G.get(it.id); scene.remove(g); dispose(g); G.delete(it.id); room().items = items().filter(i => i !== it); sel = null; selLine = null; commit(); toast(T('삭제했어요')) }
const rot = dg => { const it = sel && find(sel); if (!it) return toast(T('먼저 가구를 눌러 선택하세요')); pushUndo(); it.rot = ((it.rot + dg) % 360 + 360) % 360; place(it); commit() };
function toLib(it) { const {id, x, z, rot, ...rest} = it; S.lib.push({...clone(rest), lid: uid()}); save(); libList() }

function view(top) {
  const r = room(), W = r.w / 100, D = r.d / 100, H = r.h / 100, m = Math.max(W, D);
  if (top) { cam.position.set(0, m * 1.35 + H, .001); ctl.target.set(0, 0, 0) } else { cam.position.set(m * .7, m * .95 + H * .6, m * 1.2 + .6); ctl.target.set(0, .3, 0) }
  ctl.update(); req(); $('v3d').classList.toggle('on', !top); $('vtop').classList.toggle('on', top);
}

/* ================= pointer: drag, rotate, calibrate ================= */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hp = new THREE.Vector3();
let drag = null, down = null, calib = null;
function aim(e) { const r = cv.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, cam) }
function hitItem() { const h = ray.intersectObjects([...G.values()], true).find(x => x.object.isMesh && !x.object.userData.card); return h ? h.object.userData.item : null }
stage.addEventListener('pointerdown', e => {
  if (e.target !== cv || !e.isPrimary) return;
  aim(e); down = {x: e.clientX, y: e.clientY};
  if (calib && ray.ray.intersectPlane(floorPl, hp)) {
    calib.pts.push(hp.clone()); calibMarks();
    if (calib.pts.length === 2) { $('calibBox').hidden = false; $('calibLen').focus(); toast(T('두 점 사이의 실제 길이를 cm로 넣고 적용을 누르세요')) }
    e.stopPropagation(); e.preventDefault(); return;
  }
  if (handle.visible && ray.intersectObject(handle).length && ray.ray.intersectPlane(floorPl, hp)) {
    const it = find(sel); pushUndo();
    drag = {it, spin: true, a0: Math.atan2(hp.z - it.z / 100, hp.x - it.x / 100), r0: it.rot, pid: e.pointerId};
    cv.setPointerCapture(e.pointerId); e.stopPropagation(); e.preventDefault(); return;
  }
  const id = hitItem();
  if (id && ray.ray.intersectPlane(floorPl, hp)) {
    const it = find(id); if (sel !== id) select(id); pushUndo();
    drag = {it, ox: hp.x - it.x / 100, oz: hp.z - it.z / 100, pid: e.pointerId, moved: false};
    cv.setPointerCapture(e.pointerId); e.stopPropagation(); e.preventDefault();
  }
}, true);
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  aim(e); if (!ray.ray.intersectPlane(floorPl, hp)) return;
  const it = drag.it; drag.moved = true;
  if (drag.spin) {
    let r = Math.round(drag.r0 + (Math.atan2(hp.z - it.z / 100, hp.x - it.x / 100) - drag.a0) * 180 / Math.PI);
    const near = Math.round(r / 45) * 45; if (Math.abs(r - near) <= 4) r = near;   // gentle snap to 0/45/90…
    it.rot = ((r % 360) + 360) % 360;
  } else {
    const lim = room().w + room().d;
    it.x = Math.max(-lim, Math.min(lim, Math.round((hp.x - drag.ox) * 100)));
    it.z = Math.max(-lim, Math.min(lim, Math.round((hp.z - drag.oz) * 100)));
  }
  place(it); analyze();
});
cv.addEventListener('pointerup', e => {
  if (drag) { if (!drag.moved) undoStack.pop(); drag = null; save(); $('undo').disabled = !undoStack.length; return }
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && !calib) { aim(e); if (!hitItem()) select(null) }
  down = null;
});
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || !$('modal').hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { undo(); e.preventDefault(); return }
  const it = sel && find(sel); if (!it) return;
  const st = e.shiftKey ? 10 : 1, mv = {ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st]}[e.key];
  if (mv) { pushUndo(); it.x += mv[0]; it.z += mv[1]; place(it); commit(); e.preventDefault() }
  else if (e.key === 'r' || e.key === 'R') rot(e.shiftKey ? -90 : 90);
  else if (e.key === 'Delete' || e.key === 'Backspace') delSel();
});
let calibG = null;
function calibMarks() {
  if (calibG) { scene.remove(calibG); dispose(calibG); calibG = null }
  if (!calib || !calib.pts.length) { req(); return }
  calibG = new THREE.Group();
  for (const p of calib.pts) { const s = new THREE.Mesh(new THREE.SphereGeometry(.05, 12, 8), new THREE.MeshBasicMaterial({color: 0xd6122e, depthTest: false})); s.position.copy(p); s.renderOrder = 9; calibG.add(s) }
  if (calib.pts.length === 2) calibG.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(calib.pts), new THREE.LineBasicMaterial({color: 0xd6122e, depthTest: false})));
  scene.add(calibG); req();
}

/* ================= 2D floor plan + share ================= */
function drawPlan(cvs, w, h) {
  const r = room(), x = cvs.getContext('2d'), m = 80, s = Math.min((w - 2 * m) / r.w, (h - 2 * m - 40) / r.d);
  cvs.width = w; cvs.height = h;
  const ox = w / 2, oz = (h - 40) / 2 + 10, X = v => ox + v * s, Z = v => oz + v * s;
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#f4efe7'; x.fillRect(X(-r.w / 2), Z(-r.d / 2), r.w * s, r.d * s);
  const its = [...r.items].sort((a, b) => (a.type === 'rug' ? -1 : 0) - (b.type === 'rug' ? -1 : 0));
  for (const it of its) {
    const p = corners(it), lv = level(it.id);
    x.beginPath(); p.forEach(([px, pz], i) => i ? x.lineTo(X(px), Z(pz)) : x.moveTo(X(px), Z(pz))); x.closePath();
    x.globalAlpha = it.type === 'rug' ? .45 : .85; x.fillStyle = it.color; x.fill(); x.globalAlpha = 1;
    x.lineWidth = lv === 'bad' ? 3 : 1.5; x.strokeStyle = lv === 'bad' ? '#d6122e' : lv === 'tip' ? '#b86e00' : '#333'; x.stroke();
    if (it.type === 'rug') continue;
    const name = nameOf(it), fs = Math.max(10, Math.min(15, Math.min(it.w, it.d) * s / 4));
    x.save(); x.translate(X(it.x), Z(it.z)); x.rotate(it.rot * Math.PI / 180);
    if (Math.min(it.w, it.d) * s > 26) {
      x.fillStyle = '#000'; x.font = `600 ${fs}px "Noto Sans KR",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const cl = new THREE.Color(it.color), dark = cl.r * .3 + cl.g * .59 + cl.b * .11 < .45; x.fillStyle = dark ? '#fff' : '#111';
      x.fillText(name.length > 14 ? name.slice(0, 13) + '…' : name, 0, -fs * .6); x.font = `${fs * .85}px sans-serif`; x.fillText(`${it.w}×${it.d}`, 0, fs * .6);
    }
    x.restore();
  }
  // walls with door gaps and windows
  const t = 8; x.fillStyle = '#2b2b2b';
  x.fillRect(X(-r.w / 2) - t, Z(-r.d / 2) - t, r.w * s + 2 * t, t); x.fillRect(X(-r.w / 2) - t, Z(r.d / 2), r.w * s + 2 * t, t);
  x.fillRect(X(-r.w / 2) - t, Z(-r.d / 2), t, r.d * s); x.fillRect(X(r.w / 2), Z(-r.d / 2), t, r.d * s);
  for (const o of r.openings) {
    const a = o.pos - o.w / 2, b = o.pos + o.w / 2, hw = r.w / 2, hd = r.d / 2;
    const seg = {N: [X(a), Z(-hd) - t, (b - a) * s, t], S: [X(a), Z(hd), (b - a) * s, t], W: [X(-hw) - t, Z(a), t, (b - a) * s], E: [X(hw), Z(a), t, (b - a) * s]}[o.wall];
    if (o.kind === 'door') {
      x.fillStyle = '#fff'; x.fillRect(...seg);
      const hinge = {N: [X(a), Z(-hd), 0], S: [X(b), Z(hd), Math.PI], W: [X(-hw), Z(b), -Math.PI / 2], E: [X(hw), Z(a), Math.PI / 2]}[o.wall];
      x.save(); x.translate(hinge[0], hinge[1]); x.rotate(hinge[2]); x.strokeStyle = '#555'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, o.w * s); x.stroke(); x.setLineDash([4, 4]); x.beginPath(); x.arc(0, 0, o.w * s, 0, Math.PI / 2); x.stroke(); x.restore();
    } else { x.fillStyle = '#9fd0ff'; x.fillRect(...seg); x.strokeStyle = '#2b2b2b'; x.lineWidth = 1; x.strokeRect(...seg) }
  }
  // dimension lines
  x.strokeStyle = '#1240e0'; x.fillStyle = '#1240e0'; x.lineWidth = 1.2; x.font = '600 15px "Space Grotesk",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const dim = (x0, y0, x1, y1, txt, vertical) => {
    x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
    for (const [px, py] of [[x0, y0], [x1, y1]]) { x.beginPath(); vertical ? (x.moveTo(px - 6, py), x.lineTo(px + 6, py)) : (x.moveTo(px, py - 6), x.lineTo(px, py + 6)); x.stroke() }
    x.save(); x.translate((x0 + x1) / 2, (y0 + y1) / 2); if (vertical) x.rotate(-Math.PI / 2);
    const tw = x.measureText(txt).width + 10; x.fillStyle = '#fff'; x.fillRect(-tw / 2, -10, tw, 20); x.fillStyle = '#1240e0'; x.fillText(txt, 0, 0); x.restore();
  };
  dim(X(-r.w / 2), Z(-r.d / 2) - 36, X(r.w / 2), Z(-r.d / 2) - 36, r.w + ' cm');
  dim(X(-r.w / 2) - 36, Z(-r.d / 2), X(-r.w / 2) - 36, Z(r.d / 2), r.d + ' cm', true);
  x.fillStyle = '#555'; x.font = '14px "Noto Sans KR",sans-serif'; x.textAlign = 'left';
  x.fillText(`${T(r.name)} · ${r.w}×${r.d}×${r.h}cm · FitRoom 3D`, 16, h - 18);
}
function openPlan() {
  $('planView').hidden = false;
  const c = $('pv'), b = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
  drawPlan(c, Math.round(b.width * k), Math.round(b.height * k));
}
async function sharePlan() {
  const c = document.createElement('canvas'); drawPlan(c, 1600, 1200);
  const url = c.toDataURL('image/png'), name = `fitroom-${room().name}-${Date.now()}.png`.replace(/[^\w.가-힣-]/g, '_');
  try {
    if (native() && window.Capacitor.Plugins.Filesystem && window.Capacitor.Plugins.Share) {
      const f = await window.Capacitor.Plugins.Filesystem.writeFile({path: name, data: url.split(',')[1], directory: 'CACHE'});
      await window.Capacitor.Plugins.Share.share({title: T('평면도'), files: [f.uri]}); return;
    }
    const blob = await (await fetch(url)).blob(), file = new File([blob], name, {type: 'image/png'});
    if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: T('평면도')}); return }
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    toast(T('이미지를 저장했어요'));
  } catch (e) { if (e && e.name !== 'AbortError') toast(T('공유하지 못했어요')) }
}

/* ================= photos & links ================= */
function readImg(file, max) {
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => imgToCanvas(r.result, max).then(ok, no); r.onerror = no; r.readAsDataURL(file) });
}
function imgToCanvas(src, max) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => {
    const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c);
  }; im.onerror = no; im.src = src });
}
const small = c => c.toDataURL('image/webp', .82).startsWith('data:image/webp') ? c.toDataURL('image/webp', .82) : c.toDataURL('image/png');
let pending = null;
async function setFurniturePhoto(c) {
  let out = c, cut = false;
  if ($('fbg').checked) { const r = FR.removeBg(c); if (r) { out = r; cut = true } }
  if (Math.max(out.width, out.height) > 384) out = await imgToCanvas(out.toDataURL('image/png'), 384);
  pending = small(out); $('fpi').src = pending; $('fc').value = FR.domColor(out, 0, 1, true);
  return cut;
}
async function fetchText(url) {
  if (native() && window.Capacitor.Plugins.CapacitorHttp) {
    const r = await window.Capacitor.Plugins.CapacitorHttp.get({url, headers: {'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36', 'Accept-Language': L() === 'en' ? 'en-US,en;q=0.8' : 'ko-KR,ko;q=0.9'}});
    if (r.status >= 400) throw new Error('http ' + r.status);
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }
  const r = await fetch(url); if (!r.ok) throw new Error('http ' + r.status); return r.text();
}
async function fetchImage(url) {
  if (native() && window.Capacitor.Plugins.CapacitorHttp) {
    const r = await window.Capacitor.Plugins.CapacitorHttp.get({url, responseType: 'blob'});
    const mime = (r.headers && (r.headers['Content-Type'] || r.headers['content-type'])) || 'image/jpeg';
    return imgToCanvas(`data:${mime.split(';')[0]};base64,${r.data}`, 640);
  }
  const b = await (await fetch(url)).blob(); return imgToCanvas(URL.createObjectURL(b), 640);
}
function msg(id, text, err) { const m = $(id); m.hidden = false; m.className = err ? 'note err' : 'note'; m.textContent = text }
function fillAdd(d, name, link) {
  if (d) { $('fw').value = d.w; $('fd').value = d.d; $('fh').value = d.h; $('ft').value = d.type }
  if (name) $('fn').value = name; $('flink').value = link || '';
}
async function importLink() {
  const url = $('uu').value.trim();
  if (!/^https?:\/\/\S+$/i.test(url)) return msg('urlMsg', T('https:// 로 시작하는 상품 링크를 넣어 주세요.'), true);
  msg('urlMsg', T('상품 페이지를 읽는 중…'));
  let page;
  try { page = FR.parsePage(await fetchText(url), url) }
  catch (e) {
    $('pasteBox').open = true;
    return msg('urlMsg', native() ? T('페이지를 열지 못했어요. 상세정보의 사이즈 글을 아래에 붙여넣어 주세요.') : T('웹 미리보기에서는 쇼핑몰 페이지를 직접 열 수 없어요. 앱에서는 링크만으로 돼요. 지금은 상세정보의 사이즈 글을 아래에 붙여넣어 주세요.'), true);
  }
  let cut = false;
  if (page.image) { try { cut = await setFurniturePhoto(await fetchImage(page.image)) } catch (e) {} }
  if (!page.dims) $('ft').value = page.type;
  fillAdd(page.dims, page.name, url);
  if (page.dims) {
    msg('urlMsg', (L() === 'en' ? `Found: ${page.name} · W ${page.dims.w} × D ${page.dims.d} × H ${page.dims.h} cm` : `찾았어요: ${page.name} · 가로 ${page.dims.w} × 깊이 ${page.dims.d} × 높이 ${page.dims.h} cm`) + (cut ? ' · ' + T('사진 배경을 지웠어요') : ''));
    tab('add'); msg('addMsg', T('링크에서 가져온 내용이에요. 확인하고 "3D 방에 추가"를 누르세요.'));
  } else {
    $('pasteBox').open = true;
    msg('urlMsg', T('상품명과 사진은 가져왔지만 치수를 찾지 못했어요. 상세정보의 사이즈 글을 붙여넣거나 가구 추가 탭에서 직접 넣어 주세요.'), true);
  }
}

/* ================= wiring ================= */
function tab(t) { document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t)); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t)) }
function wire() {
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => tab(b.dataset.t));
  $('v3d').onclick = () => view(false); $('vtop').onclick = () => view(true); $('vplan').onclick = openPlan;
  $('pvClose').onclick = () => { $('planView').hidden = true }; $('pvShare').onclick = sharePlan;
  $('undo').onclick = undo; $('undo').disabled = true;
  // rooms
  $('roomSel').onchange = () => { S.cur = $('roomSel').value; sel = null; undoStack.length = 0; $('undo').disabled = true; rebuildAll(); view(false); save() };
  $('roomNew').onclick = () => { const r = newRoom((L() === 'en' ? 'Room ' : '방 ') + (S.rooms.length + 1)); S.rooms.push(r); S.cur = r.id; sel = null; undoStack.length = 0; rebuildAll(); view(false); save(); toast(T('새 방을 만들었어요. 크기를 넣어 주세요.')) };
  $('roomRen').onclick = () => { $('roomName').hidden = false; $('roomNameIn').value = T(room().name); $('roomNameIn').focus() };
  $('roomNameOk').onclick = () => { const v = $('roomNameIn').value.trim(); if (v) { room().name = v; fillRooms(); save() } $('roomName').hidden = true };
  let armed = 0;
  $('roomDel').onclick = () => {
    if (S.rooms.length < 2) return toast(T('방이 하나뿐이라 지울 수 없어요'));
    if (!armed) { armed = setTimeout(() => { armed = 0; $('roomDel').textContent = T('이 방 삭제') }, 3000); $('roomDel').textContent = T('한 번 더 누르면 삭제'); return }
    clearTimeout(armed); armed = 0; $('roomDel').textContent = T('이 방 삭제');
    S.rooms = S.rooms.filter(r => r.id !== S.cur); S.cur = S.rooms[0].id; sel = null; undoStack.length = 0; rebuildAll(); view(false); save();
  };
  let rt, roomUndo = false;
  const roomIn = () => {
    const r = room(), n = (id, lo, hi, d) => { const v = +$(id).value; return v >= lo && v <= hi ? Math.round(v) : d };
    if (!roomUndo) { pushUndo(); roomUndo = true }
    r.w = n('rw', 50, 3000, r.w); r.d = n('rd', 50, 3000, r.d); r.h = n('rh', 150, 600, r.h);
    r.floor = $('rf').value; r.wall = $('rc').value; r.floorMat = $('rfm').value; r.showPhoto = $('rshow').checked;
    clearTimeout(rt); rt = setTimeout(() => { roomUndo = false; buildRoom(); openList(); commit() }, 200);
  };
  ['rw', 'rd', 'rh', 'rf', 'rc', 'rfm', 'rshow'].forEach(id => $(id).addEventListener('input', roomIn));
  $('rp').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const c = await readImg(f, 1024), r = room(); pushUndo(); r.photo = c.toDataURL('image/jpeg', .8); r.showPhoto = true; r.floor = FR.domColor(c, .75, 1); r.wall = FR.domColor(c, 0, .4); fillRoom(); buildRoom(); commit(); toast(T('사진에서 바닥색과 벽색을 가져왔어요')) }
    catch (er) { toast(T('사진을 읽지 못했어요')) }
  });
  // doors & windows
  const addOpen = kind => { pushUndo(); room().openings.push(kind === 'door' ? {id: uid(), kind, wall: 'S', pos: 0, w: 90, h: 210} : {id: uid(), kind, wall: 'N', pos: 0, w: 150, h: 120, sill: 90}); buildRoom(); openList(); commit() };
  $('addDoor').onclick = () => addOpen('door'); $('addWin').onclick = () => addOpen('window');
  $('opens').addEventListener('input', e => {
    const li = e.target.closest('[data-o]'), k = e.target.dataset.k; if (!li || !k || k === 'del') return;
    const o = room().openings.find(x => x.id === li.dataset.o); if (!o) return;
    if (k === 'wall') { o.wall = e.target.value; o.pos = 0 } else { const v = +e.target.value; if (k === 'w' && !(v >= 40 && v <= 400)) return; o[k] = v }
    buildRoom(); commit(); if (k !== 'pos') openList();
  });
  $('opens').addEventListener('focusin', e => { if (e.target.dataset.k) pushUndo() });
  $('opens').addEventListener('click', e => { if (e.target.dataset.k !== 'del') return; const li = e.target.closest('[data-o]'); pushUndo(); room().openings = room().openings.filter(o => o.id !== li.dataset.o); buildRoom(); openList(); commit() });
  // floor plan image
  $('plf').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const c = await readImg(f, 1600), r = room(); pushUndo(); r.plan = {img: c.toDataURL('image/jpeg', .85), iw: c.width, ih: c.height, ppc: c.width / (r.w * 1.6), ox: 0, oz: 0, op: 60}; fillRoom(); buildRoom(); save(); view(true); toast(T('도면을 바닥에 깔았어요. "축척 맞추기"로 크기를 맞추세요.')) }
    catch (er) { toast(T('사진을 읽지 못했어요')) }
  });
  $('calib').onclick = () => { calib = {pts: []}; calibMarks(); view(true); $('calibBox').hidden = true; toast(T('도면에서 길이를 아는 벽의 양 끝을 차례로 누르세요')) };
  $('calibOk').onclick = () => {
    const L2 = +$('calibLen').value, r = room();
    if (!calib || calib.pts.length < 2 || !(L2 > 10)) return toast(T('두 점을 찍고 길이를 넣어 주세요'));
    const cur = calib.pts[0].distanceTo(calib.pts[1]) * 100; pushUndo(); r.plan.ppc *= cur / L2;
    calib = null; calibMarks(); $('calibBox').hidden = true; $('calibLen').value = ''; buildRoom(); save();
    toast(T('축척을 맞췄어요. 방 크기와 위치를 도면에 맞춰 보세요.'));
  };
  for (const [id, k] of [['plx', 'ox'], ['plz', 'oz'], ['plo', 'op']]) $(id).addEventListener('input', () => { const p = room().plan; if (!p) return; p[k] = +$(id).value; buildRoom(); save() });
  $('planDel').onclick = () => { pushUndo(); room().plan = null; fillRoom(); buildRoom(); save() };
  // add furniture
  $('fp').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const cut = await setFurniturePhoto(await readImg(f, 768)); if (cut) toast(T('사진 배경을 지웠어요')) } catch (er) { toast(T('사진을 읽지 못했어요')) }
  });
  $('addBtn').onclick = () => {
    const w = +$('fw').value, d = +$('fd').value, h = +$('fh').value, type = $('ft').value;
    if (![w, d].every(v => v >= 5 && v <= 1000) || !(h >= (type === 'rug' ? .5 : 5) && h <= 1000)) return msg('addMsg', T('가로, 깊이, 높이를 5~1000cm 사이로 넣어 주세요.'), true);
    addItem({name: $('fn').value.trim(), type, w, d, h, color: $('fc').value, img: pending, tex: $('ftex').checked && !!pending, link: $('flink').value || undefined}, false);
    msg('addMsg', T('방에 놓았어요. 끌어서 옮기고 파란 손잡이로 돌려 보세요.'));
    pending = null; $('fpi').removeAttribute('src'); $('fp').value = ''; $('fn').value = ''; $('flink').value = '';
  };
  $('aiBtn').onclick = () => S.pro ? toast(T('정식 앱에서는 사진을 AI 서버로 보내 실물 같은 3D를 만들어요. 아직 연결되지 않았어요.')) : paywall('AI 실물 3D는 구독자 전용이에요. 월 5개까지 만들 수 있어요.');
  // links
  $('urlGo').onclick = importLink;
  $('urlBtn').onclick = () => {
    const r = FR.parseDims($('ut').value);
    if (!r) return msg('urlMsg', T('치수를 찾지 못했어요. "W1200 x D600 x H750" 또는 "가로 120 세로 60 높이 75cm" 같은 글이 있는지 확인해 주세요.'), true);
    fillAdd(r, r.name || $('fn').value, $('uu').value.trim()); tab('add');
    msg('addMsg', L() === 'en' ? `Found W ${r.w} × D ${r.d} × H ${r.h} cm. Check it and press "Add to 3D room".` : `가로 ${r.w} × 깊이 ${r.d} × 높이 ${r.h} cm를 찾았어요. 확인하고 "3D 방에 추가"를 누르세요.`);
  };
  // check tab: list, editor, delivery
  $('items').onclick = e => { const li = e.target.closest('li[data-id]'); if (li) select(li.dataset.id) };
  let edUndo = false;
  const edIn = () => {
    const it = sel && find(sel); if (!it) return;
    if (!edUndo) { pushUndo(); edUndo = true }
    const nm = $('en').value.trim(); if (nm !== nameOf(it)) it.name = nm;
    for (const [id, k] of [['ew', 'w'], ['ed', 'd'], ['eh', 'h']]) { const v = +$(id).value; if (v >= (k === 'h' ? .5 : 5) && v <= 1000) it[k] = v }
    it.type = $('et').value; it.color = $('ec').value;
    rebuildItem(it); selLine = null; commit();
  };
  ['en', 'ew', 'ed', 'eh', 'et', 'ec'].forEach(id => { $(id).addEventListener('input', edIn); $(id).addEventListener('change', () => { edUndo = false }) });
  $('eRl').onclick = () => rot(-90); $('eRr').onclick = () => rot(90);
  $('eDup').onclick = () => { const it = sel && find(sel); if (it) addItem({...clone(it), x: it.x + 20, z: it.z + 20}) };
  $('eDel').onclick = delSel;
  $('eLib').onclick = () => { const it = sel && find(sel); if (it) { toLib(it); toast(T('내 가구에 저장했어요')) } };
  const dvIn = () => { const d = S.delivery; d.dw = +$('dw').value || 0; d.dh = +$('dh').value || 0; d.lift = $('lift').checked; d.lw = +$('lw').value || 0; d.lh = +$('lh').value || 0; d.ld = +$('ld').value || 0; $('liftBox').hidden = !d.lift; commit() };
  ['dw', 'dh', 'lift', 'lw', 'lh', 'ld'].forEach(id => $(id).addEventListener('input', dvIn));
  let cArmed = 0;
  $('clearAll').onclick = () => {
    if (!cArmed) { cArmed = setTimeout(() => { cArmed = 0; $('clearAll').textContent = T('이 방 가구 모두 지우기') }, 3000); $('clearAll').textContent = T('한 번 더 누르면 모두 지워요'); return }
    clearTimeout(cArmed); cArmed = 0; $('clearAll').textContent = T('이 방 가구 모두 지우기');
    pushUndo(); room().items = []; sel = null; rebuildAll(); save(); toast(T('지웠어요. 되돌리기로 살릴 수 있어요.'));
  };
  // library
  $('libAll').onclick = () => { items().forEach(toLib); toast(L() === 'en' ? `Saved ${items().length} items` : `${items().length}개를 보관함에 담았어요`) };
  $('libList').onclick = e => {
    const li = e.target.closest('[data-l]'), k = e.target.dataset.k; if (!li || !k) return;
    const it = S.lib.find(x => x.lid === li.dataset.l); if (!it) return;
    if (k === 'rm') { S.lib = S.lib.filter(x => x !== it); save(); libList() }
    else { const {lid, ...rest} = clone(it); addItem(rest) }
  };
  // subscription / language
  $('proBtn').onclick = () => paywall(S.pro ? '이미 구독(데모) 중이에요.' : '');
  $('mClose').onclick = () => { $('modal').hidden = true };
  $('modal').onclick = e => { if (e.target.id === 'modal') $('modal').hidden = true };
  $('mPro').onclick = () => { S.pro = true; save(); $('modal').hidden = true; proLabel(); toast(T('구독(데모)이 켜졌어요. 광고가 사라졌어요. 실제 결제는 없습니다.')) };
  $('langBtn').onclick = () => { window.I18N.set(window.I18N.lang === 'en' ? 'ko' : 'en'); applyLang() };
}
function paywall(why) { $('mwhy').textContent = T(why || '무료 버전은 광고와 함께 모든 배치 기능을 쓸 수 있어요.'); $('modal').hidden = false; $('mPro').focus() }
function proLabel() { $('proBtn').textContent = T(S.pro ? '구독 중' : '광고 제거'); $('ad').hidden = !!S.pro; stage.classList.toggle('ads', !S.pro) }
function applyLang() { window.I18N.translateDom(); fillTypes(); fillRoom(); proLabel(); libList(); $('langBtn').textContent = L() === 'en' ? '한국어' : 'EN'; if (roomG) { buildRoom(); analyze() } }

/* ================= boot ================= */
function fit() { const r = stage.getBoundingClientRect(); R3.setSize(r.width, r.height, false); cam.aspect = r.width / Math.max(1, r.height); cam.updateProjectionMatrix(); req() }
S = load();
wire(); applyLang(); rebuildAll(); new ResizeObserver(fit).observe(stage); fit(); view(false);
$('loading').remove();
// Walls are one-sided, so a wall between the camera and the room vanishes; hide its doors and windows too.
function wallSide() {
  if (!roomG) return; const r = room(), hw = r.w / 200, hd = r.d / 200, p = cam.position;
  const out = {N: p.z < -hd, S: p.z > hd, W: p.x < -hw, E: p.x > hw};
  for (const c of roomG.children) if (c.userData.wall) c.visible = !out[c.userData.wall];
}
(function loop() { requestAnimationFrame(loop); if (ctl.update() || dirty) { dirty = false; updHandle(); wallSide(); R3.render(scene, cam) } })();
document.addEventListener('visibilitychange', req);
addEventListener('resize', () => { if (!$('planView').hidden) openPlan() });
window.FitRoom = {state: () => S, select, analyze};   // handy for testing
})();
