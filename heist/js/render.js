'use strict';
// ===== Render: capas estáticas, personajes, utilería, luces =====
const WH = 14; // altura visual de las paredes
function hash2(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
function shade(hex, f) { // f -1..1
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

// ---------- suelos ----------
function drawFloorTile(c, L, tx, ty) {
  const f = L.floor[L.idx(tx, ty)], x = tx * T, y = ty * T, h = hash2(tx, ty);
  const n = (k) => hash2(tx, ty, k);
  switch (f) {
    case FL.ASPHALT: case FL.PARKING: {
      c.fillStyle = f === FL.PARKING ? '#2f3239' : '#2a2c32'; c.fillRect(x, y, T, T);
      for (let k = 0; k < 10; k++) { c.fillStyle = n(k) > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.12)'; c.fillRect(x + n(k + 20) * T, y + n(k + 40) * T, 2, 2); }
      if (h < 0.04) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(x + 16, y + 16, 12 * n(3) + 4, 7 * n(4) + 3, n(5) * 3, 0, TAU); c.fill(); }
      break;
    }
    case FL.SIDEWALK: {
      c.fillStyle = shade('#8a8e96', (h - 0.5) * 0.08); c.fillRect(x, y, T, T);
      c.strokeStyle = 'rgba(40,44,52,0.35)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      if (h < 0.15) { c.strokeStyle = 'rgba(40,44,52,0.25)'; c.beginPath(); c.moveTo(x + n(1) * T, y); c.lineTo(x + n(2) * T, y + T * 0.6); c.stroke(); }
      break;
    }
    case FL.GRASS: {
      c.fillStyle = shade('#2c5429', (h - 0.5) * 0.12); c.fillRect(x, y, T, T);
      for (let k = 0; k < 9; k++) { c.strokeStyle = n(k) > 0.5 ? '#3a6b33' : '#24461f'; c.lineWidth = 1.2; const gx = x + n(k + 9) * T, gy = y + n(k + 19) * T; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + (n(k + 29) - 0.5) * 4, gy - 4); c.stroke(); }
      if (h > 0.96) { c.fillStyle = ['#e8d15a', '#e86a8a', '#f2f2f2'][Math.floor(n(7) * 3)]; c.beginPath(); c.arc(x + n(8) * T, y + n(9) * T, 1.8, 0, TAU); c.fill(); }
      break;
    }
    case FL.MARBLE: {
      const chk = (tx + ty) & 1;
      c.fillStyle = chk ? '#e6e1d8' : '#d5cfc4'; c.fillRect(x, y, T, T);
      c.strokeStyle = 'rgba(150,140,125,0.35)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x + n(1) * T, y); c.bezierCurveTo(x + n(2) * T, y + 10, x + n(3) * T, y + 20, x + n(4) * T, y + T); c.stroke();
      c.strokeStyle = 'rgba(120,110,95,0.25)'; c.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      break;
    }
    case FL.CARPET: case FL.CARPET2: {
      const base = f === FL.CARPET ? '#5e2530' : '#233650';
      c.fillStyle = base; c.fillRect(x, y, T, T);
      c.fillStyle = f === FL.CARPET ? 'rgba(255,190,120,0.08)' : 'rgba(150,200,255,0.07)';
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { c.beginPath(); c.arc(x + 8 + i * 16, y + 8 + j * 16, 3, 0, TAU); c.fill(); }
      for (let k = 0; k < 14; k++) { c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(x + n(k) * T, y + n(k + 30) * T, 1, 1); }
      break;
    }
    case FL.WOOD: {
      for (let p = 0; p < 4; p++) {
        const v = hash2(tx, ty * 4 + p, 3);
        c.fillStyle = shade('#7a4d2a', (v - 0.5) * 0.25); c.fillRect(x, y + p * 8, T, 8);
        c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x, y + p * 8 + 7, T, 1);
        const off = Math.floor(v * 4) * 8; c.fillRect(x + off, y + p * 8, 1, 8);
        c.fillStyle = 'rgba(255,220,170,0.05)'; c.fillRect(x, y + p * 8 + 2, T, 1);
      }
      break;
    }
    case FL.TILE: {
      c.fillStyle = '#d3d9dc'; c.fillRect(x, y, T, T);
      c.fillStyle = (tx + ty) & 1 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)'; c.fillRect(x, y, T, T);
      c.strokeStyle = 'rgba(110,125,135,0.45)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x + 16.5, y); c.lineTo(x + 16.5, y + T); c.moveTo(x, y + 16.5); c.lineTo(x + T, y + 16.5); c.stroke();
      c.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      break;
    }
    case FL.CONCRETE: {
      c.fillStyle = shade('#62656b', (h - 0.5) * 0.1); c.fillRect(x, y, T, T);
      for (let k = 0; k < 6; k++) { c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(x + n(k) * T, y + n(k + 9) * T, 3, 2); }
      if (h < 0.08) { c.fillStyle = 'rgba(20,20,20,0.15)'; c.beginPath(); c.ellipse(x + 16, y + 16, 10, 6, n(1) * 3, 0, TAU); c.fill(); }
      if ((tx % 4 === 0)) { c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(x, y, 1, T); }
      break;
    }
    case FL.VAULT: {
      c.fillStyle = '#4b5361'; c.fillRect(x, y, T, T);
      c.fillStyle = 'rgba(255,255,255,0.09)';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.save(); c.translate(x + 4 + i * 8, y + 4 + j * 8); c.rotate(((i + j) & 1) ? 0.8 : -0.8); c.fillRect(-3, -0.8, 6, 1.6); c.restore(); }
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      break;
    }
    case FL.CASINO: {
      c.fillStyle = '#3a1446'; c.fillRect(x, y, T, T);
      c.strokeStyle = 'rgba(242,193,78,0.28)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x + 16, y + 2); c.lineTo(x + 30, y + 16); c.lineTo(x + 16, y + 30); c.lineTo(x + 2, y + 16); c.closePath(); c.stroke();
      c.fillStyle = 'rgba(255,90,160,0.18)'; c.beginPath(); c.arc(x + 16, y + 16, 3, 0, TAU); c.fill();
      break;
    }
    default: c.fillStyle = '#555'; c.fillRect(x, y, T, T);
  }
}

// ---------- utilería ----------
function propShadow(c, p, h = 8) { c.fillStyle = 'rgba(0,0,0,0.32)'; rr(c, p.x0 + 3, p.y0 + 4, p.x1 - p.x0 + h * 0.4, p.y1 - p.y0 + h * 0.5, 4); c.fill(); }
function drawPropStatic(c, p, L) {
  const x = p.x0, y = p.y0, w = p.x1 - p.x0, h = p.y1 - p.y0, v = p.v;
  const room = p.room >= 0 ? L.rooms[p.room] : null;
  switch (p.kind) {
    case 'shelf': {
      propShadow(c, p, 12);
      c.fillStyle = '#3d424b'; rr(c, x + 2, y + 2, w - 4, h - 4, 3); c.fill();
      const vert = h > w; const len = vert ? h : w; const cols = ['#e05a4f', '#f2c14e', '#4fa3e0', '#6ccf7a', '#d97ae0', '#f0f0f0', '#ff9a3c'];
      for (let k = 4; k < len - 6; k += 6) for (let s = 0; s < 2; s++) {
        c.fillStyle = cols[Math.floor(hash2(p.tx + k, p.ty + s, 5) * cols.length)];
        if (vert) c.fillRect(x + 5 + s * 11, y + k, 9, 4.5); else c.fillRect(x + k, y + 5 + s * 11, 4.5, 9);
      }
      c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 1; rr(c, x + 2.5, y + 2.5, w - 5, h - 5, 3); c.stroke();
      break;
    }
    case 'register': case 'counter': {
      propShadow(c, p, 6);
      c.fillStyle = p.kind === 'counter' ? '#6b4a2f' : '#5a4a3e'; rr(c, x + 1, y + 3, w - 2, h - 6, 3); c.fill();
      c.fillStyle = p.kind === 'counter' ? '#8a6440' : '#73604f'; rr(c, x + 1, y + 3, w - 2, 6, 3); c.fill();
      c.fillStyle = '#25272c'; rr(c, x + w / 2 - 9, y + 9, 18, 14, 2); c.fill();
      c.fillStyle = '#3bd17a'; c.fillRect(x + w / 2 - 6, y + 11, 12, 4);
      c.fillStyle = '#555a63'; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) c.fillRect(x + w / 2 - 6 + i * 4.5, y + 17 + j * 3, 3, 2);
      break;
    }
    case 'case': {
      propShadow(c, p, 4);
      c.fillStyle = '#2a2830'; rr(c, x + 3, y + 3, w - 6, h - 6, 3); c.fill();
      c.fillStyle = '#4b3a5c'; c.fillRect(x + 6, y + 6, w - 12, h - 12);
      break;
    }
    case 'bench': {
      propShadow(c, p, 4);
      c.fillStyle = '#5a3d27'; rr(c, x + 2, y + 8, w - 4, h - 16, 3); c.fill();
      c.fillStyle = '#7a5434'; for (let k = 0; k < 3; k++) c.fillRect(x + 3, y + 9 + k * 5, w - 6, 3);
      break;
    }
    case 'slot': {
      propShadow(c, p, 8);
      c.fillStyle = '#7a1838'; rr(c, x + 3, y + 3, w - 6, h - 6, 4); c.fill();
      c.strokeStyle = '#f2c14e'; c.lineWidth = 1.5; rr(c, x + 3.5, y + 3.5, w - 7, h - 7, 4); c.stroke();
      c.fillStyle = '#ffe9a8'; c.fillRect(x + 8, y + 9, w - 16, 9);
      c.fillStyle = ['#e33', '#3a3', '#33e'][Math.floor(v * 3)]; for (let k = 0; k < 3; k++) c.fillRect(x + 10 + k * 5, y + 11, 3, 5);
      c.fillStyle = '#ff5fa2'; c.beginPath(); c.arc(x + w - 7, y + h - 8, 2.5, 0, TAU); c.fill();
      break;
    }
    case 'table': {
      propShadow(c, p, 4);
      if (room && room.role === 'casino') {
        c.fillStyle = '#4a2a14'; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2 - 3, h / 2 - 5, 0, 0, TAU); c.fill();
        c.fillStyle = '#16704a'; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2 - 7, h / 2 - 9, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2 - 14, h / 2 - 15, 0, 0, TAU); c.stroke();
        for (let k = 0; k < 5; k++) { c.fillStyle = '#f4f4f4'; c.fillRect(x + 18 + k * 6, y + h / 2 - 4, 4, 6); }
      } else {
        c.fillStyle = '#8b6a4a'; rr(c, x + 6, y + 6, w - 12, h - 12, 4); c.fill();
        c.fillStyle = '#a27e5a'; rr(c, x + 8, y + 8, w - 16, h - 16, 3); c.fill();
        c.fillStyle = '#f2f2f2'; c.beginPath(); c.arc(x + w / 2 - 6, y + h / 2, 4, 0, TAU); c.fill(); c.fillStyle = '#7a4b2a'; c.beginPath(); c.arc(x + w / 2 - 6, y + h / 2, 2.5, 0, TAU); c.fill();
        c.fillStyle = '#3b3f46'; [[x + w / 2, y + 2], [x + w / 2, y + h - 2], [x + 2, y + h / 2], [x + w - 2, y + h / 2]].forEach(([a, b]) => { c.beginPath(); c.arc(a, b, 5, 0, TAU); c.fill(); });
      }
      break;
    }
    case 'pedestal': {
      propShadow(c, p, 6);
      c.fillStyle = '#cfc9bf'; rr(c, x + 4, y + 4, w - 8, h - 8, 2); c.fill();
      c.fillStyle = '#e9e5dd'; rr(c, x + 7, y + 7, w - 14, h - 14, 2); c.fill();
      break;
    }
    case 'desk': {
      propShadow(c, p, 6);
      c.fillStyle = '#5a3c25'; rr(c, x + 2, y + 2, w - 4, h - 4, 3); c.fill();
      c.fillStyle = '#6e4a2e'; rr(c, x + 3, y + 3, w - 6, h - 6, 2); c.fill();
      const horiz = w > h;
      c.fillStyle = '#1d2026'; if (horiz) rr(c, x + w / 2 - 10, y + 5, 20, 5, 1); else rr(c, x + 5, y + h / 2 - 10, 5, 20, 1); c.fill();
      c.fillStyle = '#e9e9e9'; c.save(); c.translate(x + (horiz ? 10 : w / 2), y + (horiz ? h / 2 + 3 : 10)); c.rotate(v * 2); c.fillRect(-5, -6, 10, 12); c.restore();
      c.fillStyle = '#ccc'; if (horiz) c.fillRect(x + w / 2 - 8, y + 14, 16, 4); else c.fillRect(x + 14, y + h / 2 - 8, 4, 16);
      break;
    }
    case 'cabinet': case 'fridge': case 'locker': {
      propShadow(c, p, 10);
      c.fillStyle = p.kind === 'fridge' ? '#c9ced4' : p.kind === 'locker' ? '#4f6b7a' : '#77808a'; rr(c, x + 3, y + 3, w - 6, h - 6, 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(x + 4, y + 4, w - 8, 3);
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1;
      if (p.kind === 'locker') { for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x + 9, y + 10 + k * 4); c.lineTo(x + w - 9, y + 10 + k * 4); c.stroke(); } }
      else for (let k = 1; k < 3; k++) { c.beginPath(); c.moveTo(x + 4, y + 4 + k * (h - 8) / 3); c.lineTo(x + w - 4, y + 4 + k * (h - 8) / 3); c.stroke(); }
      break;
    }
    case 'safe': {
      propShadow(c, p, 8);
      c.fillStyle = '#2c3038'; rr(c, x + 3, y + 3, w - 6, h - 6, 3); c.fill();
      c.fillStyle = '#3c424c'; rr(c, x + 5, y + 5, w - 10, h - 10, 2); c.fill();
      break;
    }
    case 'plant': {
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(x + 18, y + 19, 11, 9, 0, 0, TAU); c.fill();
      c.fillStyle = '#8a5a3a'; c.beginPath(); c.arc(x + 16, y + 16, 8, 0, TAU); c.fill();
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + v; c.fillStyle = k & 1 ? '#3f8a3c' : '#2f6e2e'; c.beginPath(); c.ellipse(x + 16 + Math.cos(a) * 7, y + 16 + Math.sin(a) * 7, 7, 3.5, a, 0, TAU); c.fill(); }
      c.fillStyle = '#4fa34a'; c.beginPath(); c.arc(x + 16, y + 16, 4, 0, TAU); c.fill();
      break;
    }
    case 'sofa': {
      propShadow(c, p, 6);
      const col = ['#6a3b5a', '#2f5a6e', '#6e5a2f', '#3a3a44'][Math.floor(v * 4)];
      c.fillStyle = shade(col, -0.25); rr(c, x + 2, y + 2, w - 4, h - 4, 6); c.fill();
      c.fillStyle = col; const horiz = w > h;
      if (horiz) { rr(c, x + 5, y + 9, w / 2 - 6, h - 13, 4); c.fill(); rr(c, x + w / 2 + 1, y + 9, w / 2 - 6, h - 13, 4); c.fill(); }
      else { rr(c, x + 9, y + 5, w - 13, h / 2 - 6, 4); c.fill(); rr(c, x + 9, y + h / 2 + 1, w - 13, h / 2 - 6, 4); c.fill(); }
      break;
    }
    case 'vending': {
      propShadow(c, p, 10);
      c.fillStyle = v > 0.5 ? '#b5232f' : '#1f5fa8'; rr(c, x + 3, y + 3, w - 6, h - 6, 3); c.fill();
      c.fillStyle = '#d8f3ff'; c.fillRect(x + 6, y + 6, w - 16, h - 12);
      for (let k = 0; k < 4; k++) { c.fillStyle = ['#e33', '#fc3', '#3c6', '#36f'][k]; c.fillRect(x + 8, y + 8 + k * 4.5, w - 20, 2.5); }
      break;
    }
    case 'server': {
      propShadow(c, p, 12);
      c.fillStyle = '#16181d'; rr(c, x + 3, y + 2, w - 6, h - 4, 2); c.fill();
      c.strokeStyle = '#2a2e36'; c.lineWidth = 1; for (let k = 6; k < h - 4; k += 5) { c.beginPath(); c.moveTo(x + 5, y + k); c.lineTo(x + w - 5, y + k); c.stroke(); }
      break;
    }
    case 'crate': case 'artcrate': {
      propShadow(c, p, 6);
      c.fillStyle = p.kind === 'artcrate' ? '#9a7a4a' : '#8a6a3e'; rr(c, x + 3, y + 3, w - 6, h - 6, 2); c.fill();
      c.strokeStyle = '#5e4524'; c.lineWidth = 2; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
      c.beginPath(); c.moveTo(x + 4, y + 4); c.lineTo(x + w - 4, y + h - 4); c.moveTo(x + w - 4, y + 4); c.lineTo(x + 4, y + h - 4); c.stroke();
      if (p.kind === 'artcrate') { c.fillStyle = '#d23'; c.font = 'bold 7px sans-serif'; c.textAlign = 'center'; c.fillText('FRÁGIL', x + w / 2, y + h / 2 + 3); }
      break;
    }
    case 'monitors': {
      propShadow(c, p, 6);
      c.fillStyle = '#2b2f37'; rr(c, x + 2, y + 2, w - 4, h - 4, 3); c.fill();
      for (let k = 0; k < 4; k++) { c.fillStyle = '#0b0e12'; c.fillRect(x + 5 + k * ((w - 10) / 4), y + 4, (w - 10) / 4 - 2, 10); }
      c.fillStyle = '#555b66'; c.fillRect(x + w / 2 - 10, y + 18, 20, 5);
      break;
    }
    case 'worktable': {
      propShadow(c, p, 4);
      c.fillStyle = '#8f969e'; rr(c, x + 2, y + 2, w - 4, h - 4, 2); c.fill();
      c.fillStyle = '#b4bbc2'; rr(c, x + 3, y + 3, w - 6, h - 6, 2); c.fill();
      c.fillStyle = '#444'; c.fillRect(x + 6, y + 8, 8, 2); c.fillRect(x + 8, y + 14, 3, 8);
      break;
    }
    case 'cashpile': case 'goldpile': case 'jewelpile': case 'chippile': {
      propShadow(c, p, 3);
      c.fillStyle = '#6d5236'; rr(c, x + 2, y + 2, w - 4, h - 4, 2); c.fill();
      c.strokeStyle = '#4a3622'; c.lineWidth = 1.5; for (let k = 6; k < Math.max(w, h) - 4; k += 6) { c.beginPath(); if (w > h) { c.moveTo(x + k, y + 3); c.lineTo(x + k, y + h - 3); } else { c.moveTo(x + 3, y + k); c.lineTo(x + w - 3, y + k); } c.stroke(); }
      break;
    }
    case 'car': {
      const col = `hsl(${p.hue ?? 0},55%,${p.hue === 50 ? 60 : 38}%)`;
      c.fillStyle = 'rgba(0,0,0,0.4)'; rr(c, x + 5, y + 6, w - 6, h - 6, 10); c.fill();
      c.fillStyle = col; rr(c, x + 3, y + 3, w - 6, h - 6, 10); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; rr(c, x + 6, y + 5, w - 12, 8, 4); c.fill();
      c.fillStyle = '#1b2430'; rr(c, x + 8, y + 18, w - 16, 14, 4); c.fill(); rr(c, x + 8, y + h - 30, w - 16, 11, 4); c.fill();
      c.fillStyle = shade('#888888', 0); c.fillStyle = col; rr(c, x + 9, y + 34, w - 18, h - 66, 3); c.fill();
      c.fillStyle = '#fff6c8'; c.fillRect(x + 7, y + 3, 6, 3); c.fillRect(x + w - 13, y + 3, 6, 3);
      c.fillStyle = '#c22'; c.fillRect(x + 7, y + h - 6, 6, 3); c.fillRect(x + w - 13, y + h - 6, 6, 3);
      break;
    }
    case 'bush': {
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(x + 18, y + 19, 14, 11, 0, 0, TAU); c.fill();
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + v * 3; c.fillStyle = k & 1 ? '#2f6b2c' : '#3b7f36'; c.beginPath(); c.arc(x + 16 + Math.cos(a) * 7, y + 16 + Math.sin(a) * 6, 7, 0, TAU); c.fill(); }
      c.fillStyle = '#4a9142'; c.beginPath(); c.arc(x + 15, y + 14, 6, 0, TAU); c.fill();
      break;
    }
    case 'tree': {
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(x + 22, y + 24, 24, 18, 0, 0, TAU); c.fill();
      c.fillStyle = '#5a3d26'; c.beginPath(); c.arc(x + 16, y + 16, 6, 0, TAU); c.fill();
      break;
    }
    case 'dumpster': {
      propShadow(c, p, 8);
      c.fillStyle = '#2f5e3f'; rr(c, x + 2, y + 2, w - 4, h - 4, 3); c.fill();
      c.fillStyle = '#3f7a52'; rr(c, x + 4, y + 4, w - 8, h - 8, 2); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.5; if (w > h) { c.beginPath(); c.moveTo(x + w / 2, y + 4); c.lineTo(x + w / 2, y + h - 4); c.stroke(); } else { c.beginPath(); c.moveTo(x + 4, y + h / 2); c.lineTo(x + w - 4, y + h / 2); c.stroke(); }
      break;
    }
  }
}
function drawTreeCanopy(c, p, alpha) {
  const x = p.x0 + 16, y = p.y0 + 12, v = p.v;
  c.globalAlpha = alpha;
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + v * 5; c.fillStyle = k & 1 ? '#235a26' : '#2e6e2e'; c.beginPath(); c.arc(x + Math.cos(a) * 14, y + Math.sin(a) * 12, 13, 0, TAU); c.fill(); }
  c.fillStyle = '#3a8237'; c.beginPath(); c.arc(x - 3, y - 4, 13, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.06)'; c.beginPath(); c.arc(x - 7, y - 8, 7, 0, TAU); c.fill();
  c.globalAlpha = 1;
}

// ---------- capas estáticas ----------
function buildStatic(L) {
  const Wp = L.W * T, Hp = L.H * T;
  const floor = mkCanvas(Wp, Hp), fc = floor.getContext('2d');
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) drawFloorTile(fc, L, x, y);
  // marcas viales
  const midY = (L.roadTop + 2.5) * T;
  fc.fillStyle = '#e3c13b'; for (let x = 0; x < Wp; x += 48) fc.fillRect(x, midY - 2, 26, 4);
  fc.fillStyle = 'rgba(240,240,240,0.7)'; fc.fillRect(0, L.roadTop * T + 3, Wp, 2); fc.fillRect(0, (L.roadBot + 1) * T - 5, Wp, 2);
  const cx = L.frontDoor.x; fc.fillStyle = 'rgba(240,240,240,0.75)';
  for (let k = 0; k < 7; k++) fc.fillRect(cx - 52 + k * 15, L.roadTop * T + 8, 9, (L.roadBot - L.roadTop + 1) * T - 16);
  // plazas de aparcamiento
  fc.strokeStyle = 'rgba(240,240,240,0.5)'; fc.lineWidth = 2;
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) if (L.floor[L.idx(x, y)] === FL.PARKING && (x % 3 === 0) && L.floor[L.idx(x - 1, y)] === FL.PARKING) { fc.beginPath(); fc.moveTo(x * T - T * 0.5 + 1, y * T); fc.lineTo(x * T - T * 0.5 + 1, y * T + T); fc.stroke(); }
  // alfombras
  for (const d of L.decor) if (d.kind === 'rug') {
    fc.fillStyle = `hsl(${d.hue},35%,28%)`; rr(fc, d.x - d.w / 2, d.y - d.h / 2, d.w, d.h, 4); fc.fill();
    fc.strokeStyle = `hsla(${(d.hue + 40) % 360},50%,60%,0.6)`; fc.lineWidth = 2; rr(fc, d.x - d.w / 2 + 5, d.y - d.h / 2 + 5, d.w - 10, d.h - 10, 3); fc.stroke();
  }
  // logotipo en el vestíbulo
  const lobby = L.rooms[L.doors.find(d => d.front).rooms[0]];
  fc.save(); fc.globalAlpha = 0.22; fc.strokeStyle = L.tg.color; fc.lineWidth = 3; fc.beginPath(); fc.arc(lobby.cx, lobby.cy, Math.min(lobby.w, lobby.h) * T * 0.25, 0, TAU); fc.stroke();
  fc.fillStyle = L.tg.color; fc.font = 'bold 22px Georgia, serif'; fc.textAlign = 'center'; fc.textBaseline = 'middle'; fc.fillText(L.tg.sign.split(' ')[0][0], lobby.cx, lobby.cy + 1); fc.restore();
  // sombras arrojadas de paredes
  fc.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) { const t = L.tile[L.idx(x, y)]; if (t === TL.WALL || t === TL.HEDGE) fc.fillRect(x * T + 5, y * T + 6, T, T); }
  // oclusión ambiental junto a paredes
  for (let y = 1; y < L.H - 1; y++) for (let x = 1; x < L.W - 1; x++) {
    const t = L.tile[L.idx(x, y)]; if (t === TL.WALL || t === TL.HEDGE) continue;
    const isW = (a, b) => { const q = L.tile[L.idx(a, b)]; return q === TL.WALL || q === TL.WIN; };
    const X = x * T, Y = y * T, s = 11;
    if (isW(x, y - 1)) { const g = fc.createLinearGradient(0, Y, 0, Y + s); g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fc.fillStyle = g; fc.fillRect(X, Y, T, s); }
    if (isW(x - 1, y)) { const g = fc.createLinearGradient(X, 0, X + s, 0); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fc.fillStyle = g; fc.fillRect(X, Y, s, T); }
    if (isW(x + 1, y)) { const g = fc.createLinearGradient(X + T, 0, X + T - s, 0); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fc.fillStyle = g; fc.fillRect(X + T - s, Y, s, T); }
    if (isW(x, y + 1)) { const g = fc.createLinearGradient(0, Y + T, 0, Y + T - 6); g.addColorStop(0, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fc.fillStyle = g; fc.fillRect(X, Y + T - 6, T, 6); }
  }
  // utilería estática
  for (const p of L.props) drawPropStatic(fc, p, L);

  // paredes
  const walls = mkCanvas(Wp, Hp + WH), wc = walls.getContext('2d');
  wc.translate(0, WH);
  const styles = [
    { top: '#d6cdbf', front: '#8f8577', edge: '#6b6357' },
    { top: '#b9a48e', front: '#6e5747', edge: '#4c3c30' },
    { top: '#8f9bac', front: '#4c5566', edge: '#2e3440' }
  ];
  const isWallT = (x, y) => { if (!L.inB(x, y)) return false; const t = L.tile[L.idx(x, y)]; return t === TL.WALL || t === TL.WIN || t === TL.DOOR; };
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
    const i = L.idx(x, y), t = L.tile[i], X = x * T, Y = y * T;
    if (t === TL.HEDGE) {
      wc.fillStyle = '#1f4a22'; wc.fillRect(X, Y - 8, T, T + 8);
      for (let k = 0; k < 4; k++) { wc.fillStyle = k & 1 ? '#2b6a2e' : '#245c27'; wc.beginPath(); wc.arc(X + 4 + k * 8, Y - 4 + hash2(x, y, k) * 8, 8, 0, TAU); wc.fill(); }
      continue;
    }
    if (t !== TL.WALL && t !== TL.WIN) continue;
    const st = styles[L.wallStyle[i]] || styles[0];
    const below = isWallT(x, y + 1) && L.tile[L.idx(x, y + 1)] !== TL.DOOR;
    if (!below) { wc.fillStyle = t === TL.WIN ? '#4d6170' : st.front; wc.fillRect(X, Y + T - WH, T, WH); if (L.wallStyle[i] === 1 && t !== TL.WIN) { wc.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < 3; k++) wc.fillRect(X, Y + T - WH + 3 + k * 4, T, 1); for (let k = 0; k < 4; k++) wc.fillRect(X + ((k * 8 + (y & 1) * 4) % T), Y + T - WH, 1, WH); } }
    if (t === TL.WIN) {
      wc.fillStyle = '#7d8a94'; wc.fillRect(X, Y - WH, T, T);
      wc.fillStyle = 'rgba(150,210,255,0.55)'; const horizW = isWallT(x - 1, y) || isWallT(x + 1, y);
      if (horizW) { wc.fillRect(X, Y - WH + T / 2 - 4, T, 8); wc.fillStyle = 'rgba(255,255,255,0.5)'; wc.fillRect(X + 4, Y - WH + T / 2 - 3, 8, 2); }
      else { wc.fillRect(X + T / 2 - 4, Y - WH, 8, T); wc.fillStyle = 'rgba(255,255,255,0.5)'; wc.fillRect(X + T / 2 - 3, Y - WH + 4, 2, 8); }
      continue;
    }
    wc.fillStyle = st.top; wc.fillRect(X, Y - WH, T, T);
    if (L.wallStyle[i] === 2) { wc.fillStyle = 'rgba(255,255,255,0.25)'; for (const [a, b] of [[5, 5], [T - 5, 5], [5, T - 5], [T - 5, T - 5]]) { wc.beginPath(); wc.arc(X + a, Y - WH + b, 1.3, 0, TAU); wc.fill(); } }
    else { wc.fillStyle = 'rgba(255,255,255,0.06)'; wc.fillRect(X, Y - WH, T, 2); }
    wc.fillStyle = st.edge;
    if (!isWallT(x, y - 1)) wc.fillRect(X, Y - WH, T, 2);
    if (!isWallT(x - 1, y)) wc.fillRect(X, Y - WH, 2, T);
    if (!isWallT(x + 1, y)) wc.fillRect(X + T - 2, Y - WH, 2, T);
    if (!below) wc.fillRect(X, Y + T - WH - 1, T, 1);
  }
  // rótulo de la fachada
  {
    const y = (L.by + L.bh) * T - WH / 2, x = (L.bx + L.bw / 2) * T;
    wc.font = 'bold 9px Verdana, sans-serif'; wc.textAlign = 'center'; wc.textBaseline = 'middle';
    const tw = wc.measureText(L.tg.sign).width + 14;
    const sx = L.frontDoor.x + 60 + tw / 2 < (L.bx + L.bw) * T - 20 ? L.frontDoor.x + 60 + tw / 2 : L.frontDoor.x - 60 - tw / 2;
    wc.fillStyle = '#14161b'; rr(wc, sx - tw / 2, y - 7, tw, 13, 3); wc.fill();
    wc.fillStyle = L.tg.color; wc.fillText(L.tg.sign, sx, y);
    L.signPos = { x: sx, y: y - WH, w: tw };
  }
  // copas de árboles
  const canopy = [];
  for (const p of L.props) if (p.kind === 'tree') canopy.push(p);
  return { floor, walls, canopy };
}

// ---------- iluminación ----------
function buildLightCanvas(L, powerOn) {
  const S = 0.5, c = mkCanvas(L.W * T * S, L.H * T * S), x = c.getContext('2d');
  const amb = L.night ? (L.rain ? 0.9 : 0.86) : 0.12;
  const ambIn = L.night ? amb : (powerOn ? 0.18 : 0.42);
  x.scale(S, S);
  x.fillStyle = `rgba(3,5,12,${amb})`; x.fillRect(0, 0, L.W * T, L.H * T);
  x.fillStyle = `rgba(3,5,12,${ambIn})`; x.clearRect(L.bx * T, L.by * T, L.bw * T, L.bh * T); x.fillRect(L.bx * T, L.by * T, L.bw * T, L.bh * T);
  x.globalCompositeOperation = 'destination-out';
  for (const l of L.lights) {
    if (!l.on || (l.room >= 0 && !powerOn)) continue;
    x.save(); x.beginPath();
    if (l.room >= 0) { const r = L.rooms[l.room]; x.rect(r.x * T - 6, r.y * T - 6 - WH, r.w * T + 12, r.h * T + 12 + WH); }
    else { x.rect(0, 0, L.W * T, L.H * T); x.rect(L.bx * T + 4, L.by * T + 4, L.bw * T - 8, L.bh * T - 8); }
    x.clip('evenodd');
    const g = x.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(0,0,0,${l.i})`); g.addColorStop(0.55, `rgba(0,0,0,${l.i * 0.7})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    x.restore();
  }
  if (!powerOn) { // luces de emergencia
    for (const r of L.rooms) {
      const g = x.createRadialGradient(r.cx, r.y * T + 6, 0, r.cx, r.y * T + 6, 3 * T);
      g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(r.cx - 3 * T, r.y * T - 3 * T, 6 * T, 6 * T);
    }
  }
  // tinte de color
  const tint = mkCanvas(L.W * T * S, L.H * T * S), t = tint.getContext('2d'); t.scale(S, S);
  for (const l of L.lights) {
    if (!l.on || (l.room >= 0 && !powerOn)) continue;
    t.save(); t.beginPath();
    if (l.room >= 0) { const r = L.rooms[l.room]; t.rect(r.x * T, r.y * T, r.w * T, r.h * T); } else { t.rect(0, 0, L.W * T, L.H * T); t.rect(L.bx * T, L.by * T, L.bw * T, L.bh * T); }
    t.clip('evenodd');
    const g = t.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * 0.9);
    g.addColorStop(0, hexA(l.col, L.night ? 0.16 : 0.05)); g.addColorStop(1, hexA(l.col, 0)); t.fillStyle = g; t.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    t.restore();
  }
  if (!powerOn) for (const r of L.rooms) { const g = t.createRadialGradient(r.cx, r.y * T + 6, 0, r.cx, r.y * T + 6, 3 * T); g.addColorStop(0, 'rgba(255,40,40,0.22)'); g.addColorStop(1, 'rgba(255,40,40,0)'); t.fillStyle = g; t.fillRect(r.cx - 3 * T, r.y * T - 3 * T, 6 * T, 6 * T); }
  return { dark: c, tint };
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function computeLightGrid(L, out, powerOn) {
  const ambOut = L.night ? 0.12 : 1, ambIn = L.night ? 0.06 : (powerOn ? 0.8 : 0.5);
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
    const i = L.idx(x, y), r = L.room[i];
    const inside = x >= L.bx && y >= L.by && x < L.bx + L.bw && y < L.by + L.bh;
    let v = inside ? ambIn : ambOut;
    if (L.night || !powerOn) {
      const px = (x + 0.5) * T, py = (y + 0.5) * T;
      for (const l of L.lights) {
        if (!l.on || (l.room >= 0 && !powerOn)) continue;
        if (l.room >= 0 ? l.room !== r : inside) continue;
        const d = Math.hypot(px - l.x, py - l.y); if (d < l.r) v += l.i * Math.pow(1 - d / l.r, 1.1);
      }
    }
    out[i] = Math.min(1, v);
  }
}

// ---------- personajes ----------
const PAL = {
  player: { body: '#1d1f26', body2: '#2a2d36', pants: '#15171c', skin: '#e0b48f', hair: '#2a1c12', tie: '#d22f3c' },
  guard: { body: '#2c4f86', pants: '#1a2333', skin: '#c99a76', hat: '#1b2b47', hatBrim: true },
  cop: { body: '#20409a', pants: '#121a30', skin: '#d6a67e', hat: '#121d3b', hatBrim: true, badge: '#f2c14e' },
  swat: { body: '#272a30', pants: '#1a1c20', skin: '#b78a68', helmet: '#121417', visor: true },
  heavy: { body: '#34402f', pants: '#1f251c', skin: '#b78a68', helmet: '#1c2119', visor: true, big: true },
  staff: { body: '#e8e8ea', pants: '#2c2f38', skin: '#e2b893', tie: '#2a4f9a' },
  manager: { body: '#3a3d46', pants: '#24262c', skin: '#d4a782', tie: '#b02a3a' },
  shield: { body: '#1d2b52', pants: '#141b30', skin: '#c79a74', helmet: '#0f1730', visor: true },
  inspector: { body: '#eceff3', pants: '#3a3f4a', skin: '#d8ab86', hat: '#2b2f38', hatBrim: true, tie: '#1d3f7a' },
  vip: { body: '#17181c', pants: '#111216', skin: '#e3b894', tie: '#d4af37', hair: '#b9b9b9' },
  dog: { body: '#3a2a1c', pants: '#1f160e', skin: '#5a412b', hair: '#1f160e' }
};
const CIV_SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#f1c40f', '#e84393', '#7f8c8d', '#ecf0f1'];
const HAIRS = ['#1b120b', '#4a2f1a', '#8a5a2b', '#d9b26b', '#9a9a9a', '#2b2b2b', '#a8432a'];
function civPalette(R) { return { body: R.pick(CIV_SHIRTS), pants: R.pick(['#2c3e50', '#34495e', '#5d4037', '#1e272e', '#6d6875']), skin: R.pick(['#f1c8a5', '#e0ac85', '#c68b62', '#8d5a3b', '#5b3a29']), hair: R.pick(HAIRS) }; }

function limb(c, x0, y0, x1, y1, col, w) {
  c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = w + 2.4; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
function drawHead(c, hx, hy, o) {
  const pal = o.pal, r = pal.big ? 7.2 : 6.3;
  c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.arc(hx, hy, r + 1.3, 0, TAU); c.fill();
  if (o.mask) {
    const m = o.mask;
    c.fillStyle = m.base; c.beginPath(); c.arc(hx, hy, r, 0, TAU); c.fill();
    if (m.id === 'payaso') { c.fillStyle = m.a; c.beginPath(); c.arc(hx + r * 0.85, hy, 2.4, 0, TAU); c.fill(); c.fillStyle = '#e8323c'; c.beginPath(); c.arc(hx - 2, hy - 5, 3, 0, TAU); c.arc(hx - 2, hy + 5, 3, 0, TAU); c.fill(); }
    else if (m.id === 'calavera') { c.fillStyle = m.a; c.beginPath(); c.arc(hx + 2.5, hy - 2.6, 1.8, 0, TAU); c.arc(hx + 2.5, hy + 2.6, 1.8, 0, TAU); c.fill(); c.fillRect(hx + 4.3, hy - 1, 1.5, 2); }
    else if (m.id === 'tigre') { c.strokeStyle = m.a; c.lineWidth = 1.4; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(hx - 4, hy + k * 3); c.lineTo(hx + 1, hy + k * 2.2); c.stroke(); } c.fillStyle = m.b; c.beginPath(); c.arc(hx + 3.5, hy, 2.4, 0, TAU); c.fill(); }
    else if (m.id === 'neon') { c.strokeStyle = m.a; c.lineWidth = 1.5; c.beginPath(); c.arc(hx, hy, r - 1.5, -1, 1); c.stroke(); c.strokeStyle = m.b; c.beginPath(); c.moveTo(hx + 1, hy - 3); c.lineTo(hx + 4, hy - 3); c.moveTo(hx + 1, hy + 3); c.lineTo(hx + 4, hy + 3); c.stroke(); }
    else if (m.id === 'oro') { c.fillStyle = m.b; c.beginPath(); c.arc(hx - 1.5, hy - 1.5, 2.5, 0, TAU); c.fill(); c.fillStyle = m.a; c.fillRect(hx + 2.5, hy - 3.2, 2, 2); c.fillRect(hx + 2.5, hy + 1.2, 2, 2); }
    else if (m.id === 'samurai') { c.fillStyle = m.a; c.beginPath(); c.moveTo(hx - 5, hy - 5); c.lineTo(hx + 2, hy - 1); c.lineTo(hx - 5, hy - 2); c.fill(); c.beginPath(); c.moveTo(hx - 5, hy + 5); c.lineTo(hx + 2, hy + 1); c.lineTo(hx - 5, hy + 2); c.fill(); c.fillStyle = m.b; c.fillRect(hx - 6, hy - 1, 3, 2); }
    return;
  }
  c.fillStyle = pal.skin; c.beginPath(); c.arc(hx, hy, r, 0, TAU); c.fill();
  if (pal.helmet) { c.fillStyle = pal.helmet; c.beginPath(); c.arc(hx - 0.8, hy, r, Math.PI * 0.35, Math.PI * 1.65); c.closePath(); c.fill(); c.beginPath(); c.arc(hx - 1, hy, r * 0.92, 0, TAU); c.fill(); if (pal.visor) { c.fillStyle = 'rgba(90,140,180,0.7)'; c.fillRect(hx + r * 0.35, hy - r * 0.6, 2.4, r * 1.2); } }
  else if (pal.hat) { c.fillStyle = pal.hat; c.beginPath(); c.arc(hx - 0.8, hy, r * 0.95, 0, TAU); c.fill(); if (pal.hatBrim) { c.fillStyle = shade(pal.hat, -0.3); c.beginPath(); c.ellipse(hx + r * 0.75, hy, 2.6, r * 0.8, 0, 0, TAU); c.fill(); } if (pal.badge) { c.fillStyle = pal.badge; c.beginPath(); c.arc(hx + r * 0.3, hy, 1.4, 0, TAU); c.fill(); } }
  else if (pal.hair) { c.fillStyle = pal.hair; c.beginPath(); c.arc(hx - 1.4, hy, r * 0.88, Math.PI * 0.45, Math.PI * 1.55); c.closePath(); c.fill(); c.beginPath(); c.arc(hx - 1.8, hy, r * 0.78, 0, TAU); c.fill(); }
}
// o: {pal, walk, stride, pose, weapon, mask, bag, body(carrying), scale, flash, alpha}
function drawHuman(c, x, y, ang, o) {
  const pal = o.pal, sc = (o.scale || 1) * (pal.big ? 1.18 : 1);
  c.save(); c.translate(x, y); if (o.alpha != null) c.globalAlpha = o.alpha;
  c.lineCap = 'round';
  if (o.pose === 'down' || o.pose === 'tied') {
    c.rotate(ang); c.scale(sc, sc);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(1, 2, 19, 10, 0, 0, TAU); c.fill();
    limb(c, -4, -4, -17, -7, pal.pants, 4.5); limb(c, -4, 4, -17, 8, pal.pants, 4.5);
    if (o.pose === 'tied') { limb(c, 2, -6, -2, -1, pal.body, 3.6); limb(c, 2, 6, -2, 1, pal.body, 3.6); c.fillStyle = '#ddd'; c.fillRect(-4, -2, 3, 4); }
    else { limb(c, 6, -6, 9, -15, pal.body, 3.6); limb(c, 6, 6, 12, 13, pal.body, 3.6); }
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.ellipse(1, 0, 9, 8.5, 0, 0, TAU); c.fill();
    c.fillStyle = pal.body; c.beginPath(); c.ellipse(1, 0, 8, 7.5, 0, 0, TAU); c.fill();
    if (pal.tie) { c.fillStyle = pal.tie; c.fillRect(2, -1, 6, 2); }
    drawHead(c, 13, 0, o);
    if (o.pose === 'down' && o.pager) { c.fillStyle = (performance.now() % 500 < 250) ? '#ff3b4e' : '#ffd23b'; c.beginPath(); c.arc(2, -9, 2.6, 0, TAU); c.fill(); }
    c.restore(); return;
  }
  c.fillStyle = 'rgba(0,0,0,0.32)'; c.beginPath(); c.ellipse(2, 4, 13 * sc, 10 * sc, 0, 0, TAU); c.fill();
  c.rotate(ang); c.scale(sc, sc);
  if (o.pose === 'cower') {
    limb(c, -2, -5, -8, -7, pal.pants, 4.5); limb(c, -2, 5, -8, 7, pal.pants, 4.5);
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.ellipse(-1, 0, 7, 9.5, 0, 0, TAU); c.fill();
    c.fillStyle = pal.body; c.beginPath(); c.ellipse(-1, 0, 6, 8.5, 0, 0, TAU); c.fill();
    limb(c, 0, -7, 4, -3, pal.body, 3.2); limb(c, 0, 7, 4, 3, pal.body, 3.2);
    drawHead(c, 3, 0, o);
    c.fillStyle = pal.skin; c.beginPath(); c.arc(4, -3, 2, 0, TAU); c.arc(4, 3, 2, 0, TAU); c.fill();
    c.restore(); return;
  }
  const sw = Math.sin(o.walk || 0) * (o.stride || 0);
  limb(c, 0, -4.5, sw * 1.1, -5.5, pal.pants, 4.6); limb(c, 0, 4.5, -sw * 1.1, 5.5, pal.pants, 4.6);
  c.fillStyle = 'rgba(30,30,30,0.9)'; c.beginPath(); c.arc(sw * 1.1 + 1, -5.5, 2.6, 0, TAU); c.arc(-sw * 1.1 + 1, 5.5, 2.6, 0, TAU); c.fill();
  // bolsa a la espalda
  if (o.bag) {
    const lt = LOOT_TYPES[o.bag.type] || LOOT_TYPES.dinero;
    c.fillStyle = 'rgba(0,0,0,0.6)'; rr(c, -17, -8, 12, 16, 4); c.fill();
    c.fillStyle = '#2b2a2f'; rr(c, -16, -7, 10, 14, 3); c.fill();
    c.fillStyle = lt.color; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', -11, 0.5);
  }
  // torso
  c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.ellipse(0, 0, 6, 10.6, 0, 0, TAU); c.fill();
  c.fillStyle = pal.body; c.beginPath(); c.ellipse(0, 0, 5, 9.5, 0, 0, TAU); c.fill();
  if (pal.body2) { c.fillStyle = pal.body2; c.beginPath(); c.ellipse(0.5, 0, 3, 8, 0, 0, TAU); c.fill(); }
  if (pal.tie) { c.fillStyle = pal.tie; c.fillRect(1.5, -1, 4.5, 2); }
  if (pal.badge) { c.fillStyle = pal.badge; c.fillRect(1, -6, 2.4, 2.4); }
  // brazos
  const armC = pal.body;
  if (o.pose === 'carry') {
    limb(c, 0, -8, 6, -10, armC, 3.4); limb(c, 0, 8, 6, 10, armC, 3.4);
  } else if (o.weapon) {
    const kick = o.flash ? -2.5 : 0;
    const wl = o.weapon === 'escopeta' || o.weapon === 'fusil' ? 15 : o.weapon === 'subfusil' ? 12 : 9;
    limb(c, 0, 8, 12 + kick, 2, armC, 3.4); limb(c, 0, -8, 10 + kick, -0.5, armC, 3.4);
    c.fillStyle = '#111'; c.fillRect(9 + kick, -2, wl + 2, 4);
    c.fillStyle = '#3a3d44'; c.fillRect(10 + kick, -1.2, wl, 2.4);
    if (o.silenced) { c.fillStyle = '#222'; c.fillRect(10 + wl + kick, -1.8, 7, 3.6); }
    c.fillStyle = pal.skin; c.beginPath(); c.arc(12 + kick, 2, 2.2, 0, TAU); c.arc(10 + kick, -0.6, 2.2, 0, TAU); c.fill();
  } else if (o.pose === 'hands') {
    limb(c, 0, -8, 5, -12, armC, 3.4); limb(c, 0, 8, 5, 12, armC, 3.4);
    c.fillStyle = pal.skin; c.beginPath(); c.arc(5, -12, 2.4, 0, TAU); c.arc(5, 12, 2.4, 0, TAU); c.fill();
  } else if (o.pose === 'phone') {
    limb(c, 0, -8, -sw * 0.7, -10, armC, 3.4); limb(c, 0, 8, 6, 4, armC, 3.4);
    c.fillStyle = '#111'; c.fillRect(5, 2, 4, 6); c.fillStyle = '#6cf'; c.fillRect(5.5, 2.5, 3, 4);
  } else {
    limb(c, 0, -8, -sw * 0.8, -10, armC, 3.4); limb(c, 0, 8, sw * 0.8, 10, armC, 3.4);
    c.fillStyle = pal.skin; c.beginPath(); c.arc(-sw * 0.8, -10, 2.2, 0, TAU); c.arc(sw * 0.8, 10, 2.2, 0, TAU); c.fill();
  }
  drawHead(c, 1.5, 0, o);
  if (o.body) { // cuerpo cargado al hombro
    c.save(); c.translate(-2, 0); c.rotate(Math.PI / 2); c.scale(0.7, 0.7);
    const bp = o.body.pal;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(0, 0, 9, 18, 0, 0, TAU); c.fill();
    c.fillStyle = bp.pants; c.fillRect(-5, 6, 10, 12); c.fillStyle = bp.body; c.beginPath(); c.ellipse(0, -2, 8, 9, 0, 0, TAU); c.fill();
    drawHead(c, 0, -14, { pal: bp });
    c.restore();
  }
  c.restore();
}

// ---------- objetos interactivos (estado dinámico) ----------
// perro guardián visto desde arriba
function drawDog(c, n) {
  const pal = n.pal, down = n.down || n.dead, sw = n.moving ? Math.sin(n.walk * 1.4) * 4 : 0;
  c.save(); c.translate(n.x, n.y); c.rotate(n.ang); c.lineCap = 'round';
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(1, 3, 15, 8, 0, 0, TAU); c.fill();
  if (down) { c.rotate(0.3); }
  // patas
  if (!down) for (const [x, s] of [[7, 1], [-7, -1]]) for (const side of [-1, 1]) limb(c, x, side * 4, x + (side * s > 0 ? sw : -sw), side * 7.5, pal.hair, 2.6);
  // cola
  const wag = n.state === 'patrol' || n.state === 'idle' ? Math.sin(W.t * 9) * 0.5 : n.state === 'bark' || n.state === 'combat' ? 0 : -0.3;
  c.strokeStyle = pal.body; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(-15, wag * 4, -17, wag * 9); c.stroke();
  // cuerpo y cabeza
  c.fillStyle = pal.body; c.beginPath(); c.ellipse(0, 0, 11, 5.6, 0, 0, TAU); c.fill();
  c.fillStyle = shade(pal.body, -0.25); c.beginPath(); c.ellipse(-1, 0, 7, 3, 0, 0, TAU); c.fill();
  c.fillStyle = pal.body; c.beginPath(); c.ellipse(11, 0, 5, 4.2, 0, 0, TAU); c.fill();
  c.fillStyle = pal.skin; c.beginPath(); c.ellipse(15.5, 0, 3, 2.4, 0, 0, TAU); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.arc(18, 0, 1.1, 0, TAU); c.fill();
  c.fillStyle = pal.hair; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(9, s * 2.5); c.lineTo(8, s * 6.5); c.lineTo(11.5, s * 3.5); c.fill(); }
  c.fillStyle = '#c0392b'; c.fillRect(6.5, -4, 1.6, 8); // collar
  if (down) { c.fillStyle = '#9fe6ff'; c.font = '700 8px sans-serif'; c.fillText('z', 6, -10); }
  c.restore();
}
function drawInter(c, it, t) {
  const p = it.prop;
  switch (it.kind) {
    case 'case': {
      const x = p.x0, y = p.y0;
      if (!it.done) {
        for (let k = 0; k < 4; k++) { c.fillStyle = ['#f2c14e', '#e6e6ff', '#c77dff', '#3be1ff'][k]; c.beginPath(); c.arc(x + 10 + (k % 2) * 12, y + 10 + (k >> 1) * 12, 2.6, 0, TAU); c.fill(); }
        const sh = 0.3 + 0.2 * Math.sin(t * 2 + x);
        c.fillStyle = `rgba(170,220,255,${sh})`; c.fillRect(x + 6, y + 6, T - 12, T - 12);
        c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.moveTo(x + 8, y + 18); c.lineTo(x + 18, y + 8); c.lineTo(x + 21, y + 8); c.lineTo(x + 11, y + 18); c.fill();
      } else if (it.broken) {
        c.strokeStyle = 'rgba(200,230,255,0.6)'; c.lineWidth = 1;
        for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x + 6 + hash2(k, 1, x) * 20, y + 6 + hash2(k, 2, y) * 20); c.lineTo(x + 6 + hash2(k, 3, x) * 20, y + 6 + hash2(k, 4, y) * 20); c.stroke(); }
      }
      break;
    }
    case 'pile': {
      const x = p.x0, y = p.y0, w = p.x1 - p.x0, h = p.y1 - p.y0;
      const lt = LOOT_TYPES[it.loot];
      if (p.statue) { if (it.bags > 0) { c.fillStyle = '#d8d2c4'; c.beginPath(); c.arc(x + 16, y + 16, 8, 0, TAU); c.fill(); c.fillStyle = '#b8b0a0'; c.beginPath(); c.arc(x + 14, y + 14, 4, 0, TAU); c.fill(); } break; }
      if (p.kind === 'artcrate') break;
      const n = it.bags * 3;
      for (let k = 0; k < n; k++) {
        const horiz = w > h; const cols = horiz ? Math.floor(w / 12) : 2; const i = k % Math.max(1, cols), j = Math.floor(k / Math.max(1, cols));
        const bx = x + 5 + i * (horiz ? 12 : 12), by = y + 5 + (j % 2) * 11 - Math.floor(j / 2) * 2;
        if (it.loot === 'oro') { c.fillStyle = '#9a6b10'; c.fillRect(bx, by, 10, 7); c.fillStyle = '#f2c14e'; c.fillRect(bx + 1, by + 1, 8, 4); c.fillStyle = '#fff1b8'; c.fillRect(bx + 1, by + 1, 8, 1); }
        else if (it.loot === 'joyas') { c.fillStyle = '#3a2a4a'; c.fillRect(bx, by, 10, 8); c.fillStyle = ['#c77dff', '#3be1ff', '#fff'][k % 3]; c.beginPath(); c.arc(bx + 5, by + 4, 2.4, 0, TAU); c.fill(); }
        else if (it.loot === 'fichas') { c.fillStyle = ['#ff5fa2', '#3be1ff', '#f2c14e'][k % 3]; c.beginPath(); c.arc(bx + 5, by + 4, 4, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke(); }
        else { c.fillStyle = '#2d6b3e'; c.fillRect(bx, by, 10, 7); c.fillStyle = '#6fdc8c'; c.fillRect(bx + 1, by + 1, 8, 5); c.fillStyle = '#e9e1c0'; c.fillRect(bx + 4, by, 2, 7); }
      }
      if (it.bags > 0 && lt) { c.fillStyle = lt.color; c.globalAlpha = 0.08 + 0.05 * Math.sin(t * 3); c.fillRect(x, y, w, h); c.globalAlpha = 1; }
      break;
    }
    case 'safe': {
      const x = p.x0, y = p.y0;
      if (it.locked) { c.fillStyle = '#777f8c'; c.beginPath(); c.arc(x + 16, y + 16, 6, 0, TAU); c.fill(); c.fillStyle = '#2c3038'; c.beginPath(); c.arc(x + 16, y + 16, 3, 0, TAU); c.fill(); c.strokeStyle = '#aab'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 16, y + 10); c.lineTo(x + 16, y + 12); c.stroke(); }
      else {
        c.fillStyle = '#101216'; c.fillRect(x + 6, y + 6, 20, 20);
        if (it.content && it.content.bags > 0) { c.fillStyle = '#6fdc8c'; for (let k = 0; k < it.content.bags * 2; k++) c.fillRect(x + 8 + (k % 2) * 8, y + 8 + Math.floor(k / 2) * 6, 7, 4); }
        if (it.isSpecial && !it.specialTaken) { c.fillStyle = '#3be1ff'; c.beginPath(); c.arc(x + 16, y + 20, 3, 0, TAU); c.fill(); }
      }
      break;
    }
    case 'special': {
      if (it.done) break; const x = p.cx, y = p.cy;
      c.save(); c.translate(x, y - 2 + Math.sin(t * 2) * 1.5);
      c.fillStyle = '#f2c14e'; c.beginPath(); c.moveTo(-7, 3); c.lineTo(-7, -3); c.lineTo(-4, 0); c.lineTo(0, -5); c.lineTo(4, 0); c.lineTo(7, -3); c.lineTo(7, 3); c.closePath(); c.fill();
      c.fillStyle = '#3be1ff'; c.beginPath(); c.arc(0, 0, 2, 0, TAU); c.fill();
      c.restore();
      break;
    }
    case 'painting': {
      const x = it.x, y = it.y; c.save(); c.translate(x, y);
      const rot = { n: 0, s: Math.PI, w: -Math.PI / 2, e: Math.PI / 2 }[it.wd]; c.rotate(rot);
      c.fillStyle = '#6a4a1e'; c.fillRect(-13, -17, 26, 6);
      if (!it.done) { c.fillStyle = `hsl(${it.hue},50%,45%)`; c.fillRect(-11, -16, 22, 4); c.fillStyle = `hsl(${(it.hue + 60) % 360},60%,65%)`; c.fillRect(-6, -16, 6, 3); c.fillStyle = '#f2c14e'; c.fillRect(-13, -17, 26, 1); }
      else { c.fillStyle = '#222'; c.fillRect(-11, -16, 22, 4); }
      c.restore(); break;
    }
    case 'depbox': {
      const x = it.x, y = it.y; c.save(); c.translate(x, y);
      const rot = { n: 0, s: Math.PI, w: -Math.PI / 2, e: Math.PI / 2 }[it.wd]; c.rotate(rot);
      c.fillStyle = '#9aa6b6'; c.fillRect(-14, -17, 28, 7);
      c.fillStyle = it.done ? '#1b1e24' : '#c3ccd8'; for (let k = 0; k < 4; k++) c.fillRect(-13 + k * 7, -16, 5.5, 5);
      if (!it.done) { c.fillStyle = '#333'; for (let k = 0; k < 4; k++) c.fillRect(-11 + k * 7, -14, 1.5, 1.5); }
      c.restore(); break;
    }
    case 'fuse': {
      const x = it.x, y = it.y; c.save(); c.translate(x, y);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(-8, -9, 18, 20);
      c.fillStyle = '#c7b23a'; c.fillRect(-9, -10, 18, 20); drawIcon(c, 'bolt', 0, 0, 13, '#222', 2.6);
      c.restore(); break;
    }
    case 'search': {
      if (it.done) { c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(it.x - 4, it.y - 4, 8, 8); }
      break;
    }
  }
}

// ---------- puertas ----------
function drawDoor(c, d, L, hasCard) {
  const x = d.tx * T, y = d.ty * T - WH;
  const cols = { normal: '#7a5232', locked: '#5b6270', keycard: '#4a5563', vault: '#6d7a8c', glass: 'rgba(160,215,255,0.55)', arch: null };
  if (d.type === 'arch') return;
  const a = d.anim;
  c.save();
  if (d.type === 'vault') {
    const cx = x + T / 2, cy = y + T / 2;
    if (d.open) {
      c.fillStyle = '#20242c'; c.fillRect(x, y, T, T);
      c.save(); c.translate(cx + (d.axis === 'v' ? 0 : -T * 0.55), cy + (d.axis === 'v' ? -T * 0.55 : 0));
      c.fillStyle = '#7b889a'; c.beginPath(); c.arc(0, 0, T * 0.55, 0, TAU); c.fill(); c.strokeStyle = '#4b5566'; c.lineWidth = 3; c.stroke(); c.restore();
    } else {
      c.fillStyle = '#596476'; c.fillRect(x, y, T, T);
      c.fillStyle = '#8b98ab'; c.beginPath(); c.arc(cx, cy, T * 0.46, 0, TAU); c.fill();
      c.strokeStyle = '#3f4858'; c.lineWidth = 2.5; c.stroke();
      c.strokeStyle = '#cfd8e6'; c.lineWidth = 2; for (let k = 0; k < 3; k++) { const an = k / 3 * TAU + (d.spin || 0); c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(an) * 9, cy + Math.sin(an) * 9); c.stroke(); }
      c.fillStyle = '#3f4858'; c.beginPath(); c.arc(cx, cy, 3.5, 0, TAU); c.fill();
    }
    c.restore(); return;
  }
  // marco
  c.fillStyle = '#2a2a2e';
  if (d.axis === 'h') { c.fillRect(x, y + T / 2 - 4, 3, 8); c.fillRect(x + T - 3, y + T / 2 - 4, 3, 8); }
  else { c.fillRect(x + T / 2 - 4, y, 8, 3); c.fillRect(x + T / 2 - 4, y + T - 3, 8, 3); }
  // hoja (gira desde la bisagra)
  const hingeX = d.axis === 'h' ? x + 3 : x + T / 2, hingeY = d.axis === 'h' ? y + T / 2 : y + 3;
  c.translate(hingeX, hingeY);
  const base = d.axis === 'h' ? 0 : Math.PI / 2;
  c.rotate(base + a * (Math.PI / 2) * (d.swing || 1));
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(-1, -3.5, T - 4, 7);
  c.fillStyle = cols[d.type] || '#7a5232'; c.fillRect(0, -2.5, T - 6, 5);
  if (d.type === 'locked') { c.fillStyle = '#e0b23b'; c.fillRect(T - 12, -1.5, 3, 3); }
  if (d.type === 'keycard') { c.fillStyle = d.open ? '#3bd17a' : (hasCard ? '#f2c14e' : '#ff3b4e'); c.fillRect(T - 13, -2, 4, 4); }
  if (d.type === 'glass') { c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(4, -1, 6, 1); }
  c.restore();
}

// ---------- furgoneta ----------
function drawVan(c, v, t, open) {
  const x = v.x0, y = v.y0, w = v.x1 - v.x0, h = v.y1 - v.y0;
  c.fillStyle = 'rgba(0,0,0,0.45)'; rr(c, x + 4, y + 6, w, h, 10); c.fill();
  c.fillStyle = '#2b2f36'; rr(c, x, y, w, h, 10); c.fill();
  c.fillStyle = '#3a404a'; rr(c, x + 3, y + 3, w - 34, h - 6, 6); c.fill();
  c.fillStyle = '#1a2330'; rr(c, x + w - 32, y + 6, 16, h - 12, 4); c.fill();
  c.fillStyle = '#2b2f36'; rr(c, x + w - 16, y + 4, 14, h - 8, 5); c.fill();
  c.fillStyle = '#fff6c8'; c.fillRect(x + w - 4, y + 6, 3, 8); c.fillRect(x + w - 4, y + h - 14, 3, 8);
  c.fillStyle = '#c22'; c.fillRect(x, y + 6, 3, 8); c.fillRect(x, y + h - 14, 3, 8);
  c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(x + 6, y + 6, w - 44, 4);
  c.fillStyle = '#f2c14e'; c.font = 'bold 9px Verdana'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('FONTANERÍA PÉREZ', x + (w - 34) / 2, y + h / 2);
  if (open) { c.fillStyle = '#2b2f36'; c.save(); c.translate(x, y + 2); c.rotate(-0.9); c.fillRect(-2, -14, 4, 16); c.restore(); }
}

// ---------- minimapa ----------
function buildMinimap(L, seen, reveal) {
  const s = 3, c = mkCanvas(L.W * s, L.H * s), x = c.getContext('2d');
  for (let y = 0; y < L.H; y++) for (let X = 0; X < L.W; X++) {
    const i = L.idx(X, y); if (!reveal && !seen[i]) continue;
    const t = L.tile[i];
    let col = null;
    if (t === TL.WALL) col = '#c9d2dd'; else if (t === TL.WIN) col = '#6fb7ff'; else if (t === TL.DOOR) col = '#f2c14e'; else if (t === TL.HEDGE) col = '#2b5a2e';
    else if (L.room[i] >= 0) col = L.rooms[L.room[i]].role === 'boveda' ? '#3c4a64' : L.restricted[i] ? '#2a3140' : '#24384a';
    else if (L.floor[i] === FL.ASPHALT) col = '#1b1d22'; else col = '#1d2a22';
    if (L.prop[i] >= 0 && t !== TL.WALL) col = '#4a5262';
    if (t === TL.WIN && L.winBroken && L.winBroken[i]) col = '#ff8c5a';
    x.fillStyle = col; x.fillRect(X * s, y * s, s, s);
  }
  // conductos de ventilación vistos
  for (const v of L.vents || []) { const ia = L.idx(Math.floor(v.a.x / T), Math.floor(v.a.y / T)), ib = L.idx(Math.floor(v.b.x / T), Math.floor(v.b.y / T)); if (reveal || seen[ia] || seen[ib]) { x.fillStyle = '#3be1ff'; x.fillRect(v.tx * s, v.ty * s, s, s); } }
  return c;
}
