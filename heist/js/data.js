'use strict';
// ===== Datos del juego =====
const TARGETS = [
  { id: 'super', name: 'Supermercado La Esquina', sign: 'LA ESQUINA 24H', stars: 1, rep: 0, color: '#4fd18b',
    desc: 'Un golpe pequeño para calentar: cajas registradoras, la caja fuerte del encargado y un almacén lleno de rincones.',
    bw: [24, 28], bh: [16, 19], rooms: [5, 10], publicRooms: 1, publicRole: 'tienda', roles: ['oficina', 'almacen', 'almacen', 'descanso'],
    guards: [1, 2], cams: [1, 3], civs: [4, 6], staff: [1, 2], lasers: 0, vault: false, keycardChance: 0, codeChance: 0,
    police: 55, lootMult: 1, nightChance: 0.35, special: null },
  { id: 'joyeria', name: 'Joyería Bellavista', sign: 'BELLAVISTA · JOYAS', stars: 2, rep: 1, color: '#c77dff',
    desc: 'Vitrinas repletas, un taller con gemas sueltas y una pequeña cámara acorazada. Las vitrinas hacen ruido si las rompes.',
    bw: [26, 30], bh: [18, 21], rooms: [5, 10], publicRooms: 1, publicRole: 'exposicion', roles: ['oficina', 'taller', 'almacen', 'seguridad', 'oficina'],
    guards: [2, 3], cams: [3, 5], civs: [3, 5], staff: [1, 2], lasers: 1, vault: true, vaultLoot: 'joyas', keycardChance: 0.3, codeChance: 0.35,
    police: 45, lootMult: 1.5, nightChance: 0.45, special: { name: 'Diamante Rosa', bag: false, value: 9000 } },
  { id: 'banco', name: 'Banco Central de Valdoria', sign: 'BANCO CENTRAL', stars: 3, rep: 3, color: '#3be1ff',
    desc: 'Ventanillas, despachos, sala de servidores y una bóveda con lingotes y cajas de seguridad. Mucha seguridad, mucho dinero.',
    bw: [34, 40], bh: [23, 27], rooms: [5, 11], publicRooms: 2, publicRole: 'vestibulo', roles: ['oficina', 'oficina', 'archivo', 'descanso', 'servidores', 'almacen', 'seguridad'],
    guards: [4, 5], cams: [5, 7], civs: [6, 9], staff: [2, 4], lasers: 2, vault: true, vaultLoot: 'banco', keycardChance: 0.5, codeChance: 0.35,
    police: 40, lootMult: 2.1, nightChance: 0.4, special: { name: 'Bonos al portador', bag: false, value: 14000 } },
  { id: 'casino', name: 'Casino Gran Corona', sign: 'GRAN CORONA CASINO', stars: 4, rep: 5, color: '#ffcf4a', alwaysOpen: true,
    desc: 'Abierto día y noche: salas de juego llenas de gente, una sala de recuento y la bóveda del casino. Nunca está vacío.',
    bw: [40, 45], bh: [25, 29], rooms: [6, 12], publicRooms: 3, publicRole: 'casino', roles: ['oficina', 'contaduria', 'seguridad', 'almacen', 'descanso', 'servidores', 'contaduria'],
    guards: [6, 7], cams: [7, 9], civs: [10, 14], staff: [2, 4], lasers: 2, vault: true, vaultLoot: 'casino', keycardChance: 0.6, codeChance: 0.3,
    police: 36, lootMult: 2.8, nightChance: 0.5, special: { name: 'Ficha de platino', bag: false, value: 16000 } },
  { id: 'museo', name: 'Museo Nacional de Arte', sign: 'MUSEO NACIONAL', stars: 4, rep: 7, color: '#ff8c5a',
    desc: 'Solo de noche. Galerías con cuadros que pesan, láseres por todas partes y la Corona de Zafiros en su cámara blindada.',
    bw: [38, 43], bh: [25, 29], rooms: [6, 11], publicRooms: 4, publicRole: 'galeria', roles: ['oficina', 'almacen', 'seguridad', 'taller', 'archivo'],
    guards: [5, 7], cams: [8, 10], civs: [0, 0], staff: [0, 0], lasers: 4, vault: true, vaultLoot: 'museo', keycardChance: 0.6, codeChance: 0.3,
    police: 34, lootMult: 2.6, nightChance: 1, special: { name: 'Corona de Zafiros', bag: true, value: 60000, weight: 1.4 } },
  { id: 'reserva', name: 'Reserva Federal', sign: 'RESERVA FEDERAL', stars: 5, rep: 9, color: '#ff3b4e',
    desc: 'El golpe definitivo. Oro hasta el techo, guardias de élite, cámaras por todas partes y la policía a la vuelta de la esquina.',
    bw: [44, 50], bh: [28, 32], rooms: [6, 12], publicRooms: 2, publicRole: 'vestibulo', roles: ['oficina', 'seguridad', 'servidores', 'almacen', 'archivo', 'descanso', 'oficina'],
    guards: [9, 11], cams: [10, 13], civs: [6, 9], staff: [3, 5], lasers: 4, vault: true, vaultLoot: 'oro', keycardChance: 0.8, codeChance: 0.25,
    police: 30, lootMult: 3.6, nightChance: 0.5, special: { name: 'Planchas de impresión', bag: true, value: 90000, weight: 1.2 } }
];
const TARGET = Object.fromEntries(TARGETS.map(t => [t.id, t]));

const DIFFS = [
  { id: 'normal', name: 'Normal', det: 1, guards: 0, police: 1, dmg: 1, pay: 1, pagers: 4, hp: 1, radio: 2.6, xp: 1 },
  { id: 'dificil', name: 'Difícil', det: 1.35, guards: 1, police: 0.8, dmg: 1.4, pay: 1.6, pagers: 3, hp: 1.25, radio: 2.1, xp: 1.5 },
  { id: 'leyenda', name: 'Leyenda', det: 1.8, guards: 3, police: 0.6, dmg: 1.9, pay: 2.6, pagers: 2, hp: 1.6, radio: 1.6, xp: 2.2 }
];
const DIFF = Object.fromEntries(DIFFS.map(d => [d.id, d]));

const MODS = {
  lluvia: { name: 'Lluvia', icon: 'smoke', desc: 'Los ruidos se oyen un 40 % menos, pero la visibilidad exterior baja.', good: true },
  refuerzos: { name: 'Refuerzos', icon: 'shield', desc: '+2 guardias en el edificio.', good: false },
  camaras: { name: 'Cámaras nuevas', icon: 'camera', desc: '+3 cámaras y detecten un 25 % más rápido.', good: false },
  planos: { name: 'Planos filtrados', icon: 'map', desc: 'Un contacto te pasa los planos: mapa revelado.', good: true },
  botin: { name: 'Botín extra', icon: 'cash', desc: 'Todo el botín vale un 30 % más.', good: true },
  alerta: { name: 'Alerta máxima', icon: 'bell', desc: 'La policía llega un 40 % antes.', good: false },
  buscas: { name: 'Buscas nuevos', icon: 'pager', desc: 'Solo puedes responder 2 buscapersonas.', good: false },
  turno: { name: 'Cambio de turno', icon: 'clock', desc: 'A mitad del golpe llegan dos guardias más por la entrada.', good: false },
  apagon: { name: 'Red inestable', icon: 'bolt', desc: 'El cuadro eléctrico corta la luz durante el doble de tiempo.', good: true },
  laseres: { name: 'Láseres extra', icon: 'warn', desc: 'Más láseres en la bóveda y las galerías.', good: false }
};

const WEAPONS = {
  pistola: { name: 'Pistola Halcón 9', price: 0, dmg: 38, rate: 0.2, auto: false, mag: 12, reserve: 72, spread: 0.035, noise: 650, reload: 1.1, pellets: 1, silencable: true, shake: 3, sfx: 'shot', desc: 'Fiable y silenciable. Precisa a media distancia.' },
  subfusil: { name: 'Subfusil Avispa', price: 9000, dmg: 24, rate: 0.075, auto: true, mag: 32, reserve: 192, spread: 0.075, noise: 700, reload: 1.5, pellets: 1, silencable: true, shake: 2, sfx: 'smg', desc: 'Cadencia altísima. Silenciable.' },
  escopeta: { name: 'Escopeta Toro', price: 14000, dmg: 19, rate: 0.72, auto: false, mag: 6, reserve: 42, spread: 0.22, noise: 950, reload: 2.2, pellets: 8, silencable: false, shake: 9, sfx: 'shotgun', desc: 'Devastadora de cerca. Muy ruidosa.' },
  fusil: { name: 'Fusil Centinela', price: 24000, dmg: 50, rate: 0.12, auto: true, mag: 28, reserve: 140, spread: 0.022, noise: 950, reload: 1.8, pellets: 1, silencable: false, shake: 4, sfx: 'rifle', desc: 'Daño y precisión de élite. Para cuando todo sale mal.' }
};

const UPGRADES = {
  silenciador: { name: 'Silenciador', max: 1, price: [6000], desc: 'Las armas silenciables apenas hacen ruido. Imprescindible para el sigilo.' },
  chaleco: { name: 'Chaleco', max: 3, price: [4000, 11000, 24000], desc: 'Más blindaje regenerable (+40 por nivel).' },
  ganzua: { name: 'Ganzúas maestras', max: 3, price: [3000, 9000, 18000], desc: 'Las cerraduras tienen menos pernos y zonas más amplias.' },
  taladro: { name: 'Taladro industrial', max: 3, price: [5000, 12000, 22000], desc: 'El taladro va más rápido y se atasca menos.' },
  atleta: { name: 'Atleta', max: 3, price: [3500, 9000, 16000], desc: 'Más velocidad, aguante y fuerza para cargar bolsas.' },
  sigilo: { name: 'Fantasma', max: 3, price: [5000, 12000, 22000], desc: 'Tardan un 12 % más en detectarte por nivel.' },
  hacker: { name: 'Dedos rápidos', max: 3, price: [4000, 10000, 18000], desc: 'Más tiempo en los hackeos y cajas fuertes más fáciles.' },
  bolsillos: { name: 'Bolsillos profundos', max: 2, price: [3000, 8000], desc: '+30 % de munición y +2 bridas por nivel.' }
};

const GEAR = {
  bridas: { name: 'Bridas', icon: 'ties', price: 250, qty: 4, desc: '+4 bridas. Ata a los civiles que tiras al suelo gritando: atados ya no se levantan ni avisan. Empiezas con 2.' },
  humo: { name: 'Granada de humo', icon: 'smoke', price: 700, qty: 1, desc: '[4] Lánzala entre tú y un guardia o una cámara: nadie ve a través de la nube en 12 s. Para cruzar un pasillo vigilado o para huir.' },
  cegadora: { name: 'Granada cegadora', icon: 'flash', price: 1200, qty: 1, desc: '[6] Aturde unos segundos a guardias, perros y policías que miren hacia ella: no ven ni disparan y puedes derribarlos de frente. Los escudos bajan la guardia. Hace mucho ruido.' },
  ecm: { name: 'Inhibidor ECM', icon: 'ecm', price: 1800, qty: 1, desc: '[3] 15 s sin cámaras ni móviles. Úsalo cuando un civil vaya a llamar a la policía o para cruzar una zona llena de cámaras.' },
  botiquin: { name: 'Botiquín', icon: 'medkit', price: 900, qty: 1, desc: '[5] Recupera toda la salud. Solo hace falta si acabas a tiros.' },
  termita: { name: 'Termita', icon: 'flame', price: 3500, qty: 1, desc: '[H] en la puerta de la bóveda: la abre en 12 s, pero hace muchísimo ruido. Plan B si no consigues el código.' },
  cortavidrios: { name: 'Cortavidrios', icon: 'gem', price: 500, qty: 1, desc: 'Abre vitrinas en silencio (romperlas atrae a todo el que lo oiga). Reutilizable.' }
};

const ASSETS = {
  hacker: { name: 'Hacker remoto', icon: 'laptop', price: 2500, desc: '[1] Pone todas las cámaras en bucle 20 s, dos veces. Para cruzar las zonas más vigiladas.' },
  planos: { name: 'Planos del edificio', icon: 'map', price: 1500, desc: 'Ves todo el plano y a los guardias desde el principio: sabrás dónde está la bóveda sin explorar.' },
  conductor: { name: 'Conductor experto', icon: 'van', price: 1500, desc: 'La policía tarda un 50 % más en llegar. Solo útil si vas a lo ruidoso.' },
  tirador: { name: 'Francotirador', icon: 'scope', price: 4000, desc: '[2] Dos disparos silenciosos a guardias visibles. Su buscapersonas sonará igual: tendrás que responder.' },
  topo: { name: 'Infiltrado', icon: 'keycard', price: 3000, desc: 'Un guardia menos y empiezas con la tarjeta que abre las puertas con lector.' }
};

const MASKS = [
  { id: 'payaso', name: 'Payaso', rep: 0, base: '#f4f1ea', a: '#e8323c', b: '#2b2b2b' },
  { id: 'calavera', name: 'Calavera', rep: 1, base: '#e9e4d6', a: '#1a1a1a', b: '#1a1a1a' },
  { id: 'tigre', name: 'Tigre', rep: 2, base: '#ff9a2e', a: '#1a1a1a', b: '#fff2d6' },
  { id: 'neon', name: 'Neón', rep: 4, base: '#151a2e', a: '#3be1ff', b: '#ff3bd4' },
  { id: 'oro', name: 'Oro', rep: 6, base: '#f2c14e', a: '#9a6b10', b: '#fff1b8' },
  { id: 'samurai', name: 'Samurái', rep: 8, base: '#b0182a', a: '#1a1a1a', b: '#f2c14e' }
];

const LOOT_TYPES = {
  dinero: { name: 'Dinero', color: '#4fd18b', weight: 1.0 },
  oro: { name: 'Oro', color: '#f2c14e', weight: 1.75 },
  joyas: { name: 'Joyas', color: '#c77dff', weight: 0.7 },
  arte: { name: 'Arte', color: '#ff8c5a', weight: 1.35 },
  fichas: { name: 'Fichas', color: '#ff5fa2', weight: 0.9 },
  especial: { name: 'Especial', color: '#3be1ff', weight: 1.3 }
};

function repForXp(xp) { let lvl = 0; while (xp >= xpForLevel(lvl + 1)) lvl++; return lvl; }
function xpForLevel(n) { return Math.round(900 * Math.pow(n, 1.55)); }

// objetivo extra de cada contrato: un reto opcional con su recompensa
const BONUSES = {
  rapido: { name: 'Relámpago', icon: 'clock', pct: 0.2, text: tg => 'Escapa en menos de ' + fmtTime(bonusTime(tg)) },
  intocable: { name: 'Intocable', icon: 'eyeoff', pct: 0.3, text: () => 'Que nadie llegue a detectarte' },
  pacifista: { name: 'Sin pólvora', icon: 'gun', pct: 0.2, text: () => 'No dispares ni una bala' },
  limpio: { name: 'Sin rastro', icon: 'users', pct: 0.2, text: () => 'Ningún cuerpo ni rehén a la vista al huir' },
  codicia: { name: 'Codicia', icon: 'cash', pct: 0.15, text: () => 'Asegura el doble del botín mínimo' },
  especial: { name: 'Pieza única', icon: 'gem', pct: 0.25, text: tg => 'Llévate: ' + tg.special.name, need: tg => !!tg.special }
};
function bonusHud(id, st) {
  const tg = W.tg, total = W.secured + W.pocket;
  return ({ rapido: st === 'fail' ? 'Relámpago: fuera de tiempo' : 'Relámpago: huye en ' + fmtTime(bonusTime(tg) - W.t), intocable: 'Intocable: que nadie te detecte', pacifista: 'Sin pólvora: ni un disparo', limpio: 'Sin rastro: oculta los cuerpos', codicia: `Codicia: ${fmt$(total)} / ${fmt$(W.L.minTake * 2)}`, especial: 'Pieza única: ' + (tg.special ? tg.special.name : '') })[id];
}
function bonusTime(tg) { return 150 + tg.stars * 60; }
function pickBonus(tg, R = rnd) { const ks = Object.keys(BONUSES).filter(k => !BONUSES[k].need || BONUSES[k].need(tg)); return R.pick(ks); }
const GRADES = ['F', 'D', 'C', 'B', 'A', 'S'];
