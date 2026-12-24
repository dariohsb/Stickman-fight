// Apuntar moviendo el móvil: giro del aparato entre dos lecturas, pasado a los ejes de la pantalla. La orientación
// (y no la velocidad de giro) es lo único que todos los navegadores dan con los mismos ejes
import { Input } from './input.js';
const D = Math.PI / 180;
let on = false, last = null, seen = 0;
// cuaternión de la orientación Z-X'-Y'' del estándar
function quat(a, b, g) {
  const cz = Math.cos(a * D / 2), sz = Math.sin(a * D / 2), cx = Math.cos(b * D / 2), sx = Math.sin(b * D / 2), cy = Math.cos(g * D / 2), sy = Math.sin(g * D / 2);
  return [cz * sx * cy - sz * cx * sy, cz * cx * sy + sz * sx * cy, cz * sx * sy + sz * cx * cy, cz * cx * cy - sz * sx * sy];
}
function read(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  seen++; const q = quat(e.alpha, e.beta, e.gamma), p = last, t = e.timeStamp; last = { q, t }; if (!p || t - p.t > 200) return;
  // giro relativo en los ejes del propio aparato: conj(anterior) * actual
  const [ax, ay, az, aw] = p.q, [bx, by, bz, bw] = q; const s = aw * bw + ax * bx + ay * by + az * bz < 0 ? -2 : 2;
  const x = s * (aw * bx - ax * bw - ay * bz + az * by), y = s * (aw * by + ax * bz - ay * bw - az * bx);
  const o = ((screen.orientation && screen.orientation.angle != null ? screen.orientation.angle : window.orientation) || 0) * D, c = Math.cos(o), n = Math.sin(o);
  const right = x * c - y * n, up = x * n + y * c, m = Math.hypot(right, up); if (m > 0.6) return; // salto del sensor
  const k = Math.min(1, m / 0.0015); // el temblor del pulso no mueve la mira
  Input.gx -= up * k; Input.gy += right * k;
}
export const Gyro = {
  // devuelve si hay lecturas; en iPhone hace falta permiso, que solo se puede pedir desde un toque
  async start() {
    if (on) return seen > 0; const E = window.DeviceOrientationEvent; if (!E) return false;
    try { if (E.requestPermission && await E.requestPermission() !== 'granted') return false; } catch (e) { return false; }
    if (!on) { on = true; last = null; addEventListener('deviceorientation', read); }
    const n = seen; await new Promise(r => setTimeout(r, 1200)); return seen > n;
  },
  stop() { if (on) removeEventListener('deviceorientation', read); on = false; last = null; }
};
