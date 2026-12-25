// trabajador: genera un grupo de texturas y devuelve los datos sin copiarlos (transferencia)
import { genRaw } from './texgen.js';
self.onmessage = (e) => {
  const { Q, only } = e.data, R = genRaw(Q, only), tr = [];
  for (const r of Object.values(R)) tr.push(r.col.buffer, r.nrm.buffer, r.rough.buffer);
  self.postMessage(R, tr);
};
