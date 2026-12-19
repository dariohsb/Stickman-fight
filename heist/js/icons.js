'use strict';
// ===== Iconos vectoriales (24×24, trazo) compartidos por la interfaz HTML y el HUD del lienzo =====
const ICONS = {
  play: { d: 'M7 4.5l12.5 7.5L7 19.5z', fill: true },
  back: { d: 'M15 5l-7 7 7 7' },
  next: { d: 'M9 5l7 7-7 7' },
  refresh: { d: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7' },
  check: { d: 'M5 12.5l4.5 4.5L19 7' },
  close: { d: 'M6 6l12 12M18 6L6 18' },
  pause: { d: 'M8 5v14M16 5v14' },
  hand: { d: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V11M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v7.5a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.7-2.3l-2.9-3.7a1.6 1.6 0 0 1 2.5-2l1.7 2' },
  fist: { d: 'M5 11a2 2 0 0 1 4 0V8.5a2 2 0 0 1 4 0V10a2 2 0 0 1 4 0v1a2 2 0 0 1 3 1.7V14a7 7 0 0 1-7 7h-1a7 7 0 0 1-7-7zM9 11v2.5M13 10v3M17 11v2.5' },
  shout: { d: 'M3 10v4a1 1 0 0 0 1 1h3l8 5V4L7 9H4a1 1 0 0 0-1 1zM7 15l1.5 5H11l-1-4.5M18.5 9a4 4 0 0 1 0 6' },
  bag: { d: 'M7.5 8.5C5.5 10.5 4 13 4 16a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4c0-3-1.5-5.5-3.5-7.5M8.5 8.5h7M9 8.5L7.5 4h9L15 8.5M12 11v7M14 12.6c-.5-.6-1.2-.9-2-.9-1.1 0-2 .6-2 1.4s.9 1.2 2 1.4 2 .6 2 1.4-.9 1.4-2 1.4c-.8 0-1.6-.3-2-.9' },
  crouch: { d: 'M17 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM14 9l-2.5 5 4 1.5 1 5M11.5 14l-4.5 1v5M14 9l3.5 3 3-.5' },
  run: { d: 'M17 4.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13.5 8.5l-3 4 3.5 3-2 5.5M10.5 12.5L6 13.5M13.5 8.5l3 3.5H20M14 15.5l4 3' },
  reload: { d: 'M4 12a8 8 0 0 1 14-5.3M19 3.5v4h-4M20 12a8 8 0 0 1-14 5.3M5 20.5v-4h4' },
  mask: { d: 'M3 6.5C6 5 9 4.5 12 4.5s6 .5 9 2c0 7.5-4 13-9 13S3 14 3 6.5zM6.5 10.5c1 .9 2.6.9 3.6 0M13.9 10.5c1 .9 2.6.9 3.6 0M9.5 15c1.5 1 3.5 1 5 0' },
  coin: { d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 6.5v11M15 9.2c-.6-.8-1.7-1.2-3-1.2-1.7 0-3 .8-3 2s1.3 1.6 3 2 3 .8 3 2-1.3 2-3 2c-1.3 0-2.4-.4-3-1.2' },
  flag: { d: 'M5 21V3.5M5 4h12l-2.5 4.5L17 13H5' },
  scope: { d: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 1.5V8M12 16v6.5M1.5 12H8M16 12h6.5' },
  laptop: { d: 'M5 5h14v10H5zM2 19h20M9.5 8.5L7.5 10.5l2 2M14.5 8.5l2 2-2 2' },
  ecm: { d: 'M12 12.5V21M8 21h8M13.5 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM8.5 7.5a5 5 0 0 1 7 0M5.6 4.6a9 9 0 0 1 12.8 0' },
  smoke: { d: 'M7 18a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 8.6 4.5 4.5 0 0 1 17 18zM4 21h9M15 21h4' },
  medkit: { d: 'M4 8h16v12H4zM9 8V5h6v3M12 11v6M9 14h6' },
  flame: { d: 'M12 21c-4 0-7-2.7-7-6.5 0-3 2-5 3.5-6.5.3 2 1.3 3 2.5 3.5C11 8 12 5 14.5 3c.3 3 2 4.5 3.3 6.3A7.3 7.3 0 0 1 19 14.5C19 18.3 16 21 12 21z' },
  map: { d: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14' },
  ties: { d: 'M14 5.6A7 7 0 1 0 18.6 11M13 3h5v5h-5zM18 5.5h4M15.5 8v2.5' },
  keycard: { d: 'M3 6h18v12H3zM3 10h18M6 14.5h5' },
  keypad: { d: 'M6 3h12v18H6zM9 6.5h6M9 11h.01M12 11h.01M15 11h.01M9 14.5h.01M12 14.5h.01M15 14.5h.01M9 18h.01M12 18h.01M15 18h.01' },
  camera: { d: 'M3 7.5l12.5-3 2 6.5L5 14zM7 13.5l1 4.5H3.5M17 9l4 1v-4l-3.8-.6' },
  bell: { d: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4' },
  cash: { d: 'M3 7h18v10H3zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM6.5 10v4M17.5 10v4' },
  star: { d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', fill: true },
  lock: { d: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2' },
  unlock: { d: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.7-1.5M12 15v2' },
  sun: { d: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' },
  moon: { d: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z' },
  sliders: { d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4' },
  book: { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 19.5v-14M8 7h8' },
  home: { d: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6' },
  shield: { d: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z' },
  clock: { d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2' },
  vault: { d: 'M3 4h18v15H3zM16 11.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 7.5v1.5M12 14v1.5M8 11.5h1.5M14.5 11.5H16M6 19v2M18 19v2' },
  expand: { d: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' },
  trash: { d: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3' },
  gun: { d: 'M3 7.5h17v4.5h-7.5l-1 2H9l-1.2 5.5H4.2L5.7 12H3z' },
  flash: { d: 'M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z' },
  bolt: { d: 'M13 2L4.5 13.5h7L10.5 22 19 10.5h-7z' },
  eye: { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  eyeoff: { d: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2' },
  pager: { d: 'M4 7h16v10H4zM7 10h10M7 13.5h6' },
  phone: { d: 'M7 3h10v18H7zM10.5 18h3' },
  van: { d: 'M2 6h12v10H2zM14 9h4l3 4v3h-7zM7.5 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19.5 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z' },
  tools: { d: 'M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3zM14.5 6.5l3-3 3 3-3 3M4 4l6 6M3 7l4-4' },
  gem: { d: 'M6 4h12l3 5-9 11L3 9zM3 9h18M9 4l3 5 3-5M12 9v11' },
  bulb: { d: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z' },
  target: { d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM12 11.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z' },
  users: { d: 'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM5 20a7 7 0 0 1 14 0' },
  door: { d: 'M5 21V3h11v18M3 21h18M13 12h.01' },
  trophy: { d: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5A3 3 0 0 1 16 10M12 13v4M8 21h8M9.5 17h5v4' },
  volume: { d: 'M4 9.5h3.5L12 5v14l-4.5-4.5H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11' },
  hud: { d: 'M3 5h18v14H3zM6 8h5M6 11h3M15 15h3' },
  vibrate: { d: 'M8 4h8v16H8zM4 8v8M20 8v8M2 10v4M22 10v4' },
  touch: { d: 'M9 11V5.5a1.5 1.5 0 0 1 3 0V12l3.5.6a2 2 0 0 1 1.7 2.3L15.5 21H9.8l-3.6-5.4a1.5 1.5 0 0 1 2.4-1.8L9 14.5M5 7.5a5 5 0 0 1 10 0' },
  warn: { d: 'M12 3l10 18H2zM12 10v5M12 18h.01' },
  info: { d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v6M12 7.5h.01' },
};
// HTML: <svg> en línea, hereda color del texto
function icon(name, cls = '') {
  const ic = ICONS[name]; if (!ic) return '';
  return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ic.d}" ${ic.fill ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}/></svg>`;
}
// Lienzo: centrado en (x, y)
const _iconPaths = {};
function drawIcon(c, name, x, y, size, color, lw = 2) {
  const ic = ICONS[name]; if (!ic) return;
  const p = _iconPaths[name] || (_iconPaths[name] = new Path2D(ic.d));
  const s = size / 24;
  c.save(); c.translate(x - size / 2, y - size / 2); c.scale(s, s);
  if (ic.fill) { c.fillStyle = color; c.fill(p); }
  else { c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(p); }
  c.restore();
}
