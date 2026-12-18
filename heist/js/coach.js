'use strict';
// ===== Guía paso a paso: mira la situación y propone el siguiente paso lógico, con un marcador en el mapa =====
// Devuelve { text, icon, col, target: {x, y} | null, urgent }.
function coachSeen(x, y) { const L = W.L; const [tx, ty] = tileOf(x, y); return W.revealed || (L.inB(tx, ty) && W.seen[L.idx(tx, ty)]); }
function nearestOf(list, x, y) { let b = null, bd = 1e9; for (const o of list) { const d = dist(o.x, o.y, x, y); if (d < bd) { bd = d; b = o; } } return b; }
function K(desk, touch) { return Input.touchMode ? touch : desk; }
function coachStep() {
  const p = W.player, L = W.L, total = W.secured + W.pocket, vz = L.vanZone;
  const van = { x: (vz.x0 + vz.x1) / 2, y: (vz.y0 + vz.y1) / 2 };
  const step = (text, icon, target, col = '#f2c14e', urgent = false) => ({ text, icon, target, col, urgent });
  const live = n => !n.down && !n.dead && !n.tied && !n.gone && !n.hidden && !n.carried;
  const vaultDoor = L.doors.find(d => d.type === 'vault');
  const piles = L.inter.filter(i => i.kind === 'pile' && i.bags > 0);
  const openSafes = L.inter.filter(i => i.kind === 'safe' && !i.locked && i.content && i.content.bags > 0);
  if (p.downed || W.ended) return null;

  // ---------- modo ruidoso ----------
  if (W.alarm) {
    if (p.bag) return step('Lleva la bolsa a la furgoneta. ' + K('Con [G] la lanzas más lejos.', 'Con Lanzar la tiras más lejos.'), 'van', van, '#6fdc8c');
    if (total >= L.minTake) return step('Ya tienes el mínimo: ¡corre a la furgoneta y escapa!', 'van', van, '#6fdc8c', true);
    const bag = nearestOf(W.bags, p.x, p.y); if (bag) return step('Recoge la bolsa del suelo', 'bag', bag);
    const src = nearestOf([...piles.filter(i => !L.vault || W.L.room[L.idx(...tileOf(i.x, i.y))] !== L.vault.id || (vaultDoor && vaultDoor.open)), ...openSafes], p.x, p.y);
    if (src) return step('Alarma: embolsa botín y llévalo a la furgoneta antes de que te rodeen', 'cash', src, '#ff8a96');
    const dr = W.drills.find(d => !d.done);
    if (dr) return step(dr.jam ? '¡El taladro se ha atascado! Repáralo ' + K('[E]', '(Usar)') : 'Defiende el taladro hasta que abra la bóveda (' + Math.round(dr.prog * 100) + ' %)', 'tools', dr, '#ff8a96', dr.jam);
    if (vaultDoor && !vaultDoor.open) return step(p.code ? 'Abre la bóveda con el código' : 'Abre la bóveda: taladro ' + K('[E]', '(Usar)') + (p.thermite ? ' o termita ' + K('[H]', '') : ''), 'vault', vaultDoor, '#ff8a96');
    return step('Busca algo de valor o escapa en la furgoneta', 'van', van, '#ff8a96');
  }

  // ---------- emergencias de sigilo ----------
  const radio = W.npcs.find(n => n.state === 'alert' && !n.down && !n.dead);
  if (radio) return step(`¡Un guardia avisa por radio (${Math.max(0, radio.radioT).toFixed(1)} s)! ` + K('Derríbalo [F] o dispárale', 'Derríbalo o dispárale') + ' antes de que termine', 'warn', radio, '#ff3b4e', true);
  const caller = W.npcs.find(n => n.type === 'civ' && n.state === 'flee' && n.callT > 0 && !n.gone);
  if (caller) return step('¡Un civil llama a la policía! ' + (p.ecm > 0 ? K('ECM [3] corta la llamada; ', 'El ECM corta la llamada; ') : '') + K('grita [Q]', 'pulsa Gritar') + ' para que se tire al suelo', 'phone', caller, '#ff8c5a', true);
  const panic = W.npcs.find(n => n.type === 'civ' && n.state === 'panic');
  if (panic && p.masked) return step('Un civil te ha visto: ' + K('grita [Q]', 'pulsa Gritar') + ' antes de que huya a llamar', 'shout', panic, '#ff8c5a', true);
  const pager = W.npcs.find(n => n.pager && n.pager.active);
  if (pager) return step(`Responde al buscapersonas: ${K('mantén [E]', 'mantén Usar')} ${pager.carried ? 'ahora, con el cuerpo a cuestas' : 'junto al guardia'} (${Math.ceil(pager.pager.t)} s)`, 'pager', pager.carried ? null : pager, '#f2c14e', true);
  const watchCam = W.cams.find(c => c.watching && c.susp > 0.25 && !c.dead);
  if (watchCam && operatorOk()) return step('¡Una cámara te está grabando! Sal de su cono de visión', 'camera', null, '#ff9a2e', true);
  const sus = W.npcs.find(n => n.type === 'guard' && n.seesPlayer && n.susp > 0.35 && n.state !== 'escort');
  if (sus) return step('Un guardia sospecha: sal de su vista o ' + K('agáchate [C]', 'agáchate') + ' tras un mueble', 'eye', null, '#ff9a2e');
  const escort = W.npcs.find(n => n.state === 'escort');
  if (escort) return step('Te han pillado en zona privada: sal hacia la zona pública o te detendrán', 'door', null, '#ff9a2e');

  // ---------- cuerpos y rehenes ----------
  if (p.carry && p.carry.pager) return step('Su buscapersonas va a sonar en un momento: prepárate para responder ' + K('[E]', '(Usar)') + ' antes de esconderlo', 'pager', null, '#f2c14e');
  if (p.carry) {
    const hostage = p.carry.tied;
    const cl = nearestOf(L.inter.filter(i => i.kind === 'closet' && i.hidden < i.cap && !(hostage && i.dumpster)), p.x, p.y);
    return step((hostage ? 'Lleva al rehén' : 'Lleva el cuerpo') + (cl ? (cl.dumpster ? ' al contenedor' : ' a la taquilla') + ' marcada y ' + K('pulsa [E]', 'pulsa Usar') : ' a un rincón oscuro y suéltalo ' + K('[G]', '')), 'users', cl, '#f2c14e');
  }
  const body = nearestOf(W.npcs.filter(n => n.down && !n.hidden && !n.carried && !n.gone && !(n.pager && !n.pager.active)), p.x, p.y);
  if (body && dist(body.x, body.y, p.x, p.y) < 700) return step('Esconde el cuerpo antes de que lo vean: ' + K('cárgalo [E]', 'cárgalo con Usar'), 'users', body);
  const cower = nearestOf(W.npcs.filter(n => n.type === 'civ' && n.state === 'cower' && !n.tied && !n.down), p.x, p.y);
  if (cower && p.ties > 0) return step(`Ata a los civiles con bridas antes de que se levanten (${Math.ceil(cower.cowerT)} s)`, 'ties', cower);
  const exposed = W.npcs.find(n => n.tied && !n.hidden && !n.carried && W.npcs.some(g => g.type === 'guard' && live(g) && dist(g.x, g.y, n.x, n.y) < 420));
  if (exposed) return step('Un guardia patrulla cerca del rehén: ' + K('muévelo [E]', 'muévelo con Usar') + ' a una taquilla o un rincón', 'users', exposed);

  // ---------- botín ----------
  if (p.bag) return step('Lleva la bolsa a la furgoneta' + (p.bag.weight > 1.3 ? '. Pesa: ' + K('lánzala [G]', 'lánzala') + ' por tramos' : ''), 'van', van, '#6fdc8c');
  const bag = nearestOf(W.bags, p.x, p.y); if (bag) return step('Recoge la bolsa que dejaste', 'bag', bag);
  const greedy = total >= L.minTake;

  // ---------- reconocimiento de incógnito ----------
  if (!p.masked) {
    if (L.open && W.t < 25 && !W.revealed) return step('Estás de incógnito: explora las zonas públicas. ' + K('Pulsa [T] sobre un guardia', 'Toca a un guardia') + ' para marcarlo', 'eye', null, '#9fe6ff');
    return step('Ponte la máscara ' + K('(mantén [M])', '(mantén Máscara)') + ' donde nadie te vea. Desde ese momento, que no te vea nadie', 'mask', null, '#9fe6ff');
  }

  // ---------- objetivo principal ----------
  const vaultLoot = L.vault ? piles.filter(i => L.room[L.idx(...tileOf(i.x, i.y))] === L.vault.id) : [];
  if (vaultDoor && !vaultDoor.open && (!greedy || vaultLoot.length)) {
    const vseen = coachSeen(vaultDoor.x, vaultDoor.y);
    const dr = W.drills.find(d => !d.done && d.door === vaultDoor);
    if (dr) return dr.jam ? step('¡El taladro se ha atascado! Repáralo ' + K('[E]', '(Usar)'), 'tools', dr, '#ff8c5a', true) : step(`El taladro trabaja (${Math.round(dr.prog * 100)} %). Hace ruido: vigila a los guardias que vengan`, 'tools', dr);
    if (p.code) return step('Tienes el código: introdúcelo en la puerta de la bóveda', 'keypad', vseen ? vaultDoor : null, '#3be1ff');
    const note = L.codeNote && !L.codeNote.done && coachSeen(L.codeNote.x, L.codeNote.y) ? L.codeNote : null;
    if (note) return step('El código de la bóveda está apuntado por aquí: ' + note.label.toLowerCase(), 'keypad', note, '#3be1ff');
    const mgr = W.npcs.find(n => n.manager && !n.gone && !n.dead);
    if (mgr && (mgr.vis || mgr.markT > 0)) return step('El gerente sabe el código: ' + K('grita [Q]', 'pulsa Gritar') + ' y oblígale a dártelo ' + K('[E]', '(Usar)'), 'keypad', mgr, '#3be1ff');
    if (L.terminal && !W.terminalHacked && coachSeen(L.terminal.x, L.terminal.y)) return step('Hackea el terminal de seguridad: apaga las cámaras y te da el código', 'laptop', L.terminal, '#3be1ff');
    if (!vseen) return step('Busca la bóveda (zona restringida) y, de paso, registra despachos y taquillas: el código puede estar apuntado', 'vault', null);
    return step('Sin código: ' + K('coloca el taladro [E]', 'coloca el taladro (Usar)') + ' (ruidoso)' + (p.thermite ? ' o la termita ' + K('[H]', '') + ' (muy ruidosa)' : '') + '. O sigue buscando el código', 'vault', vaultDoor);
  }
  if (vaultLoot.length && !greedy) return step('Embolsa el botín de la bóveda ' + K('[E]', '(Usar)'), 'cash', nearestOf(vaultLoot, p.x, p.y), '#6fdc8c');
  const safe = nearestOf(L.inter.filter(i => i.kind === 'safe' && (i.locked || (i.content && i.content.bags > 0)) && coachSeen(i.x, i.y)), p.x, p.y);
  if (safe && !greedy) return step(safe.locked ? 'Abre la caja fuerte (escucha los clics)' : 'Embolsa el dinero de la caja fuerte', 'lock', safe);
  const loot = nearestOf([...piles, ...openSafes].filter(i => coachSeen(i.x, i.y)), p.x, p.y);
  if (loot && !greedy) return step('Embolsa el botín ' + K('[E]', '(Usar)'), 'cash', loot, '#6fdc8c');
  const pocket = nearestOf(L.inter.filter(i => (i.kind === 'pocket' || i.kind === 'depbox' || i.kind === 'case' || i.kind === 'painting') && !i.done && coachSeen(i.x, i.y)), p.x, p.y);
  if (pocket && !greedy) return step('Coge lo que tengas cerca: cada objeto suma al botín', 'cash', pocket);
  if (greedy) return step('¡Objetivo cumplido! Escapa en la furgoneta o arriésgate por más botín', 'van', van, '#6fdc8c');
  return step('Explora: busca la caja fuerte, la bóveda o cualquier cosa de valor', 'eye', null);
}
// consejos puntuales que explican para qué sirve cada herramienta justo cuando es útil
function coachTips() {
  const p = W.player, L = W.L;
  if (W.alarm || !p.masked) return;
  const near = (x, y, r) => dist(x, y, p.x, p.y) < r;
  if (!camsDisabled() && W.cams.some(c => !c.dead && c.seen && near(c.x, c.y, 280))) {
    const tools = [];
    if (L.security) tools.push('neutraliza al vigilante de la sala de seguridad');
    if (p.hackerUses) tools.push(K('hacker [1]', 'Hacker'));
    if (p.ecm) tools.push(K('ECM [3]', 'ECM'));
    if (L.fuse && !W.fuseUsed) tools.push('corta la luz en el cuadro eléctrico de fuera');
    if (p.silenced) tools.push('dispárales (tu arma está silenciada)');
    hint('cams', 'Cámaras: no entres en su cono. ' + (tools.length ? 'Para cegarlas: ' + tools.join(', ') + '.' : 'Pasa cuando giren o rodéalas.'));
  }
  if (W.lasers.some(l => l.active && near((l.x0 + l.x1) / 2, l.y, 260))) hint('lasers', 'Láseres: si los cruzas salta la alarma. Pasa cuando parpadeen o apágalos: apagón o terminal de seguridad.');
  if (W.tdTarget && W.tdTarget.type === 'guard' && W.pagersUsed >= W.pagersMax) hint('nopagers', '¡Cuidado! Ya no puedes responder más buscapersonas: si derribas a otro guardia, saltará la alarma. Esquívalo o distráelo con una moneda.');
  const g = W.npcs.find(n => n.type === 'guard' && !n.down && n.state === 'post' && near(n.x, n.y, 300) && n.vis);
  if (g && p.coins > 0) hint('coin', 'Guardia fijo en su puesto: ' + K('lanza una moneda [X]', 'lanza una Moneda (en Equipo)') + ' lejos de él para que vaya a mirar, o rodéalo y derríbalo por la espalda.');
  if (p.smoke > 0 && W.npcs.some(n => n.type === 'guard' && n.seesPlayer && n.susp > 0.4)) hint('smoke', 'Te están viendo: una granada de humo ' + K('[4]', '(Equipo)') + ' tapa la visión de guardias y cámaras durante 12 s.');
  if (W.L.inter.some(i => i.kind === 'case' && !i.done && near(i.x, i.y, 120)) && !p.cutter) hint('glass', 'Romper una vitrina hace ruido y atrae a los guardias. El cortavidrios (en la planificación) lo hace en silencio.');
  if (W.npcs.some(n => n.type === 'civ' && !n.down && !n.tied && n.vis && near(n.x, n.y, 300))) hint('civmask', 'Si un civil te ve con máscara, se asustará y llamará a la policía. ' + K('Gritar [Q]', 'Gritar') + ' lo tira al suelo; luego átalo.');
}
function updateCoach(dt) {
  W.coachT = (W.coachT || 0) - dt;
  if (W.coachT > 0) return;
  W.coachT = 0.25;
  const on = !(W.profile.settings && W.profile.settings.coach === false);
  W.coach = on && !W.demo ? coachStep() : null;
  W.tdTarget = takedownTarget();
  W.shoutOk = shoutUseful();
  if (!W.demo) coachTips();
}
