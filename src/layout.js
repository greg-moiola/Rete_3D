import * as THREE from 'three';

// Raggio (distanza dal genitore) per livello: 1 = rami principali, 2, 3, ...
const RAGGI = [0, 70, 44, 30, 22, 18, 14];
// Dimensione dei nodi per livello (0 = radice)
export const DIMENSIONI = [5, 2.6, 1.7, 1.25, 1, 0.9, 0.8];
// Forma "cervello" vista di lato: lunghezza lungo x, altezza lungo y, i due emisferi lungo z.
// Unione di ellissoidi (emisferi, lobi temporali, cervelletto, tronco encefalico). Non viene disegnato:
// serve solo a dare la forma alla nuvola di nodi e di tessuto.
const ELLISSOIDI = [
  { c: [0.02, 0.12, 0.22], r: [0.95, 0.62, 0.42] },
  { c: [0.02, 0.12, -0.22], r: [0.95, 0.62, 0.42] },
  { c: [0.12, -0.3, 0.33], r: [0.5, 0.26, 0.28] },
  { c: [0.12, -0.3, -0.33], r: [0.5, 0.26, 0.28] },
  { c: [-0.62, -0.45, 0], r: [0.32, 0.22, 0.45] },
  { c: [-0.15, -0.72, 0], r: [0.12, 0.35, 0.13] },
];
export function creaCervello(S) {
  const dentro = (x, y, z) => ELLISSOIDI.some(({ c, r }) =>
    ((x / S - c[0]) / r[0]) ** 2 + ((y / S - c[1]) / r[1]) ** 2 + ((z / S - c[2]) / r[2]) ** 2 <= 1);
  // distanza dal centro al bordo lungo la direzione unitaria d = [x, y, z]
  const raggio = (d) => {
    let meglio = 0.2;
    for (const { c, r } of ELLISSOIDI) {
      let a = 0, b = 0, cc = 0;
      for (let i = 0; i < 3; i++) {
        a += (d[i] * d[i]) / (r[i] * r[i]);
        b += (d[i] * c[i]) / (r[i] * r[i]);
        cc += (c[i] * c[i]) / (r[i] * r[i]);
      }
      const disc = b * b - a * (cc - 1);
      if (disc < 0) continue;
      const t = (b + Math.sqrt(disc)) / a;
      if (t > meglio) meglio = t;
    }
    return meglio * S;
  };
  return { S, dentro, raggio };
}

const ANGOLO_AUREO = Math.PI * (3 - Math.sqrt(5));

export function rng(seme) {
  let a = seme >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const maiuscola = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Trasforma il JSON annidato in nodi con posizione 3D, archi ad albero e collegamenti trasversali.
 */
export function costruisciGrafo(dati) {
  const rand = rng(20240607);
  const nodi = [];
  const perId = new Map();
  const archi = [];

  function crea(dato, genitore, livello, indice, ramo) {
    const id = dato.id != null ? String(dato.id) : genitore ? `${genitore.id}.${indice + 1}` : 'radice';
    const nodo = {
      id,
      titolo: maiuscola(dato.titolo || id),
      testo: dato.testo || '',
      livello,
      genitore,
      figli: [],
      ramo,
      pos: new THREE.Vector3(),
      collegati: new Set(),
    };
    if (perId.has(id)) console.warn(`ID duplicato in data.json: ${id}`);
    perId.set(id, nodo);
    nodi.push(nodo);
    if (genitore) {
      genitore.figli.push(nodo);
      archi.push({ a: genitore, b: nodo, tipo: 'albero' });
    }
    (dato.figli || []).forEach((f, i) => crea(f, nodo, livello + 1, i, livello === 0 ? i : ramo));
    return nodo;
  }

  const radice = crea(dati, null, 0, 0, -1);

  // ---- colori: un tono per ogni ramo principale (tavolozza da neurone al microscopio) ----
  const TAVOLOZZA = ['#5ec8d8', '#f2a33a', '#e85d9e', '#9aa8ff', '#8fe3a8', '#f27e5b', '#c58bff'];
  const colori = radice.figli.map((_, i) => new THREE.Color(TAVOLOZZA[i % TAVOLOZZA.length]));
  const bianco = new THREE.Color(0xffffff);
  for (const n of nodi) {
    n.colore = n.livello === 0 ? new THREE.Color(0xcfeeff) : colori[n.ramo].clone();
    // le terminazioni sono un po' più chiare, come le punte di un dendrite
    if (n.livello > 1) n.colore.lerp(bianco, Math.min(0.09 * (n.livello - 1), 0.3));
  }

  // ---- posizioni ----
  // livello 1: distribuiti su una sfera (spirale di Fibonacci)
  radice.figli.forEach((n, i) => {
    const k = radice.figli.length;
    const y = k === 1 ? 0.15 : 1 - (2 * (i + 0.5)) / k;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const fi = i * ANGOLO_AUREO;
    n.pos.set(Math.cos(fi) * r, y, Math.sin(fi) * r).multiplyScalar(RAGGI[1]);
  });

  // livelli successivi: i figli si aprono "a ventaglio" in direzione opposta al genitore
  const su = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  function posizionaFigli(n) {
    const k = n.figli.length;
    if (k) {
      const d = n.pos.clone().sub(n.genitore ? n.genitore.pos : new THREE.Vector3()).normalize();
      const rif = Math.abs(d.dot(su)) > 0.92 ? alt : su;
      const u = new THREE.Vector3().crossVectors(d, rif).normalize();
      const v = new THREE.Vector3().crossVectors(d, u).normalize();
      const aperturaMax = n.livello === 1 ? 1.15 : 1.0; // radianti
      const fase = rand() * Math.PI * 2;
      n.figli.forEach((f, i) => {
        if (n.livello === 0) return; // già posizionati
        const th = k === 1 ? 0 : Math.acos(1 - (1 - Math.cos(aperturaMax)) * ((i + 0.5) / k));
        const fi = fase + i * ANGOLO_AUREO;
        const dir = d.clone().multiplyScalar(Math.cos(th))
          .addScaledVector(u, Math.sin(th) * Math.cos(fi))
          .addScaledVector(v, Math.sin(th) * Math.sin(fi));
        dir.x += (rand() - 0.5) * 0.18; dir.y += (rand() - 0.5) * 0.18; dir.z += (rand() - 0.5) * 0.18;
        dir.normalize();
        const raggio = (RAGGI[Math.min(f.livello, RAGGI.length - 1)]) * (0.88 + rand() * 0.26);
        f.pos.copy(n.pos).addScaledVector(dir, raggio);
      });
    }
    n.figli.forEach(posizionaFigli);
  }
  posizionaFigli(radice);

  // ---- deformazione: la nuvola di nodi prende la forma del cervello (le direzioni restano, cambia la distanza) ----
  let rmax = 1;
  for (const n of nodi) rmax = Math.max(rmax, n.pos.length());
  const cervello = creaCervello(rmax * 1.08);
  // distanza dal centro, come frazione della distanza dal bordo: i punti principali stanno vicino al soma,
  // gli argomenti più profondi stanno sulla superficie (la "corteccia"), che disegna il contorno del cervello
  const FRAZIONI = [0, 0.4, 0.66, 0.88, 0.97, 0.97, 0.97, 0.97];
  const sulCervello = (n) => {
    const r = n.pos.length();
    if (r < 1e-6) return;
    const d = n.pos.clone().divideScalar(r);
    n.pos.copy(d).multiplyScalar(n.frazione * cervello.raggio([d.x, d.y, d.z]) * 0.98);
  };
  for (const n of nodi) {
    n.frazione = FRAZIONI[Math.min(n.livello, 7)] * (n.livello >= 3 ? 0.97 + rand() * 0.03 : 1);
    sulCervello(n);
  }

  // ---- collegamenti trasversali ----
  const links = [];
  for (const [x, y] of dati.collegamenti || []) {
    const a = perId.get(String(x));
    const b = perId.get(String(y));
    if (!a || !b) { console.warn(`Collegamento ignorato (id non trovato): ${x} - ${y}`); continue; }
    if (a === b) continue;
    a.collegati.add(b); b.collegati.add(a);
    const arco = { a, b, tipo: 'link' };
    links.push(arco);
    archi.push(arco);
  }

  // ---- piccola relazione per evitare sovrapposizioni ----
  const fissi = new Set([radice, ...radice.figli]);
  for (let it = 0; it < 140; it++) {
    for (let i = 0; i < nodi.length; i++) {
      for (let j = i + 1; j < nodi.length; j++) {
        const A = nodi[i], B = nodi[j];
        const minD = 9 + (DIMENSIONI[Math.min(A.livello, 6)] + DIMENSIONI[Math.min(B.livello, 6)]) + (A.livello >= 3 && B.livello >= 3 ? 14 : 0);
        const delta = B.pos.clone().sub(A.pos);
        const dist = delta.length() || 0.001;
        if (dist >= minD) continue;
        delta.multiplyScalar(((minD - dist) / dist) * 0.5);
        if (!fissi.has(B)) B.pos.add(delta);
        if (!fissi.has(A)) A.pos.sub(delta);
      }
    }
    // dopo ogni spinta i nodi tornano sulla propria "fascia" del cervello
    for (const n of nodi) if (!fissi.has(n)) sulCervello(n);
  }

  // raggio che contiene tutta la rete (serve per inquadrarla)
  let raggioTot = 40;
  for (const n of nodi) raggioTot = Math.max(raggioTot, n.pos.length());

  return { radice, nodi, perId, archi, links, colori, raggioTot, cervello };
}
