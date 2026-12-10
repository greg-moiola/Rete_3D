import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { costruisciGrafo, DIMENSIONI, rng } from './layout.js';
import { creaControlloMani } from './mani.js';

const $ = (id) => document.getElementById(id);
const riduciMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORE_SFONDO = 0x05060e;

// ------------------------------------------------------------------ dati
async function caricaDati() {
  const url = `${import.meta.env.BASE_URL}data.json?v=${Date.now()}`;
  const risposta = await fetch(url);
  if (!risposta.ok) throw new Error(`data.json non trovato (${risposta.status})`);
  return risposta.json();
}

let dati;
try {
  dati = await caricaDati();
} catch (e) {
  document.body.insertAdjacentHTML(
    'beforeend',
    `<p style="position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center">Non riesco a leggere data.json.<br>${e.message}</p>`
  );
  throw e;
}

document.title = dati.titolo ? `${dati.titolo} – rete di conoscenza 3D` : document.title;
$('titolo-rete').textContent = dati.titolo ? `${dati.titolo} · rete di conoscenza` : 'Rete di conoscenza';

const grafo = costruisciGrafo(dati);
const { nodi, archi, radice, perId, raggioTot, cervello } = grafo;

// generatore pseudo-casuale con seme fisso: la rete ha sempre lo stesso aspetto
const rand = rng(90210);
const dirCasuale = () => {
  const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a));
};

// ------------------------------------------------------------------ impostazioni
const IMP_BASE = { bagliore: 0.7, spessore: 1, punti: 1, profondita: 0.0009, velocita: 0.45, etichette: 1, spine: true };
const imp = { ...IMP_BASE };

// ------------------------------------------------------------------ scena
const scena = new THREE.Scene();
scena.background = new THREE.Color(COLORE_SFONDO);
scena.fog = new THREE.FogExp2(COLORE_SFONDO, imp.profondita);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, raggioTot * 30);
const distHome = Math.max(raggioTot * 2.3, 140);
const posHome = new THREE.Vector3(0.35, 0.28, 1).normalize().multiplyScalar(distHome);
camera.position.copy(posHome);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
$('scena').appendChild(renderer.domElement);

const etichette = new CSS2DRenderer();
etichette.setSize(innerWidth, innerHeight);
Object.assign(etichette.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
document.body.appendChild(etichette.domElement);

const controlli = new OrbitControls(camera, renderer.domElement);
controlli.enableDamping = true;
controlli.dampingFactor = 0.07;
controlli.rotateSpeed = 0.6;
controlli.zoomSpeed = 0.8;
controlli.minDistance = 8;
controlli.maxDistance = distHome * 3;
controlli.autoRotateSpeed = imp.velocita;

const compositore = new EffectComposer(renderer);
compositore.addPass(new RenderPass(scena, camera));
const bagliore = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), imp.bagliore, 0.75, 0.18);
compositore.addPass(bagliore);
compositore.addPass(new OutputPass());

// ------------------------------------------------------------------ texture alone
function texturaAlone() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.45)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const alone = texturaAlone();

// ------------------------------------------------------------------ polvere di fondo
{
  const n = 900;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = dirCasuale().multiplyScalar(raggioTot * (3 + rand() * 6));
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scena.add(new THREE.Points(g, new THREE.PointsMaterial({
    size: 1.3, sizeAttenuation: false, color: 0x56638c, transparent: true, opacity: 0.4, depthWrite: false, fog: false,
  })));
}

// ------------------------------------------------------------------ curve organiche (dendriti)
function curvaOrganica(A, B, ampiezza, punti) {
  const dir = B.clone().sub(A);
  const lung = dir.length();
  const p1 = new THREE.Vector3().crossVectors(dir, dirCasuale()).normalize();
  const p2 = new THREE.Vector3().crossVectors(dir, p1).normalize();
  const pts = [A.clone()];
  for (let k = 1; k <= punti; k++) {
    const t = k / (punti + 1);
    pts.push(A.clone().addScaledVector(dir, t)
      .addScaledVector(p1, (rand() - 0.5) * 2 * lung * ampiezza)
      .addScaledVector(p2, (rand() - 0.5) * 2 * lung * ampiezza * 0.6));
  }
  pts.push(B.clone());
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

// ------------------------------------------------------------------ curve che seguono la superficie del cervello
function curvaSuperficie(A, B) {
  const rA = A.length(), rB = B.length();
  if (rA < 1e-6 || rB < 1e-6) {
    const medio = A.clone().add(B).multiplyScalar(0.5).addScaledVector(dirCasuale(), A.distanceTo(B) * 0.05);
    return new THREE.CatmullRomCurve3([A.clone(), medio, B.clone()], false, 'centripetal');
  }
  const dA = A.clone().divideScalar(rA), dB = B.clone().divideScalar(rB);
  const fA = rA / cervello.raggio([dA.x, dA.y, dA.z]);
  const fB = rB / cervello.raggio([dB.x, dB.y, dB.z]);
  const q = new THREE.Quaternion().setFromUnitVectors(dA, dB);
  const angolo = 2 * Math.acos(Math.min(Math.abs(q.w), 1));
  const passi = Math.min(Math.max(Math.round(angolo / 0.3), 2), 9);
  const lung = A.distanceTo(B);
  const pts = [A.clone()];
  for (let k = 1; k <= passi; k++) {
    const t = k / (passi + 1);
    const dir = dA.clone().applyQuaternion(new THREE.Quaternion().slerp(q, t));
    const R = cervello.raggio([dir.x, dir.y, dir.z]);
    const p = dir.multiplyScalar((fA + (fB - fA) * t) * R);
    p.addScaledVector(dirCasuale(), lung * 0.025);
    pts.push(p);
  }
  pts.push(B.clone());
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

// ------------------------------------------------------------------ archi
const gruppo = new THREE.Group();
scena.add(gruppo);
const SEGMENTI = 44;
const sorgenti = []; // tutto ciò che ha un livello di luminosità .k (archi)

for (const e of archi) {
  const lung = e.a.pos.distanceTo(e.b.pos);
  e.curva = curvaSuperficie(e.a.pos, e.b.pos);
  e.lung = lung;
  e.colore = e.tipo === 'link' ? new THREE.Color(0xe9efff) : e.b.colore.clone();
  e.opBase = e.tipo === 'link' ? 0.2 : [0, 0.95, 0.85, 0.75, 0.65, 0.6, 0.55][Math.min(e.b.livello, 6)];
  const geo = new THREE.BufferGeometry().setFromPoints(e.curva.getPoints(SEGMENTI));
  e.linea = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color: e.colore, transparent: true, opacity: e.opBase, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  gruppo.add(e.linea);
  e.k = 1; e.kBersaglio = 1;
  e.idx = sorgenti.push(e) - 1;
}

// ------------------------------------------------------------------ nodi (spine "vere" = argomenti)
const gruppoNodi = new THREE.Group();
gruppo.add(gruppoNodi);
const bersagli = [];
const geoSfera = new THREE.SphereGeometry(1, 18, 12);

for (const n of nodi) {
  const dim = DIMENSIONI[Math.min(n.livello, DIMENSIONI.length - 1)];
  n.dim = dim;

  n.mesh = new THREE.Mesh(geoSfera, new THREE.MeshBasicMaterial({ color: n.colore.clone() }));
  n.mesh.position.copy(n.pos);

  n.alone = new THREE.Sprite(new THREE.SpriteMaterial({
    map: alone, color: n.colore.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
  }));
  n.alone.position.copy(n.pos);
  n.moltAlone = n.livello === 0 ? 9 : 3.8;

  const bersaglio = new THREE.Mesh(geoSfera, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  bersaglio.scale.setScalar(Math.max(dim * 1.3, 2.6));
  bersaglio.position.copy(n.pos);
  bersaglio.userData.nodo = n;
  bersagli.push(bersaglio);

  const div = document.createElement('div');
  div.className = `etichetta l${Math.min(n.livello, 3)}`;
  div.textContent = n.titolo;
  div.style.setProperty('--c', `#${n.colore.getHexString()}`);
  n.etichetta = new CSS2DObject(div);
  n.etichetta.center.set(0.5, -0.9 - dim * 0.05);
  n.etichetta.position.copy(n.pos);

  gruppoNodi.add(n.mesh, n.alone, bersaglio, n.etichetta);
  n.k = 1; n.kBersaglio = 1; n.pulsa = rand() * Math.PI * 2;
}

// ------------------------------------------------------------------ impulsi lungo i rami
const impulsi = [];
for (const e of archi) {
  const quanti = e.tipo === 'link' ? 2 : 1;
  for (let i = 0; i < quanti; i++) {
    impulsi.push({ e, t: rand(), v: (0.06 + rand() * 0.07) * (e.tipo === 'link' ? 1.2 : 1), dir: rand() < 0.5 ? 1 : -1 });
  }
}
const posImpulsi = new Float32Array(impulsi.length * 3);
const colImpulsi = new Float32Array(impulsi.length * 3);
const geoImpulsi = new THREE.BufferGeometry();
geoImpulsi.setAttribute('position', new THREE.BufferAttribute(posImpulsi, 3));
geoImpulsi.setAttribute('color', new THREE.BufferAttribute(colImpulsi, 3));
const puntiImpulsi = new THREE.Points(geoImpulsi, new THREE.PointsMaterial({
  size: 3.4, sizeAttenuation: false, map: alone, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
}));
puntiImpulsi.frustumCulled = false;
gruppo.add(puntiImpulsi);

// ------------------------------------------------------------------ selezione / evidenziazione
let selezionato = null;
let sopra = null;

function insiemeAttivo(sel) {
  if (!sel) return null;
  const s = new Set([sel]);
  if (sel.genitore) s.add(sel.genitore);
  sel.figli.forEach((f) => s.add(f));
  sel.collegati.forEach((c) => s.add(c));
  return s;
}

function aggiornaEvidenza() {
  const att = insiemeAttivo(selezionato);
  for (const n of nodi) n.kBersaglio = !att || att.has(n) ? 1 : 0.16;
  for (const e of archi) {
    const diretto = selezionato && (e.a === selezionato || e.b === selezionato);
    e.kBersaglio = !selezionato ? 1 : diretto ? 1.7 : 0.1;
  }
}

// ------------------------------------------------------------------ volo della camera
let volo = null;
function voloVerso(posCamera, bersaglio, durata = 1.2) {
  if (riduciMovimento) {
    camera.position.copy(posCamera);
    controlli.target.copy(bersaglio);
    return;
  }
  volo = { t: 0, durata, p0: camera.position.clone(), p1: posCamera.clone(), b0: controlli.target.clone(), b1: bersaglio.clone() };
}
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function vistaGenerale() {
  deseleziona(false);
  voloVerso(posHome, new THREE.Vector3(), 1.4);
}

// ------------------------------------------------------------------ pannello
const pannello = $('pannello');
function disegnaPannello(n) {
  pannello.style.setProperty('--ramo', `#${n.colore.getHexString()}`);

  const percorso = $('percorso');
  percorso.replaceChildren();
  const catena = [];
  for (let p = n.genitore; p; p = p.genitore) catena.unshift(p);
  catena.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p.titolo;
    b.addEventListener('click', () => seleziona(p));
    const s = document.createElement('span');
    s.className = 'sep'; s.textContent = '›';
    percorso.append(b, s);
  });
  const corrente = document.createElement('span');
  corrente.textContent = n.id === 'radice' ? 'inizio' : n.id;
  percorso.append(corrente);

  $('nome').textContent = n.titolo;

  const testo = $('testo');
  testo.replaceChildren();
  const paragrafi = (n.testo || '').split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  if (paragrafi.length === 0) {
    const p = document.createElement('p');
    p.className = 'vuoto';
    p.textContent = 'La spiegazione di questo argomento non è ancora stata scritta.';
    testo.append(p);
  } else {
    paragrafi.forEach((t) => { const p = document.createElement('p'); p.textContent = t; testo.append(p); });
  }

  riempiChips($('figli'), $('sez-figli'), n.figli);
  riempiChips($('collegati'), $('sez-link'), [...n.collegati]);

  pannello.classList.remove('nascosto');
  document.body.classList.add('pannello-aperto');
  $('corpo').scrollTop = 0;
}

function riempiChips(contenitoreChips, sezione, lista) {
  contenitoreChips.replaceChildren();
  sezione.hidden = lista.length === 0;
  lista.forEach((x) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = x.titolo;
    b.style.setProperty('--ramo', `#${x.colore.getHexString()}`);
    b.addEventListener('click', () => seleziona(x));
    contenitoreChips.append(b);
  });
}

function seleziona(n, vola = true) {
  selezionato = n;
  sopra = null;
  aggiornaEvidenza();
  disegnaPannello(n);
  if (innerWidth <= 700) chiudiSchema();
  evidenziaSchema(n);
  controlli.autoRotate = false;
  history.replaceState(null, '', n === radice ? location.pathname + location.search : `#${encodeURIComponent(n.id)}`);

  if (vola) {
    const dir = camera.position.clone().sub(controlli.target).normalize();
    const esterno = n.pos.clone().normalize();
    if (n !== radice && dir.dot(esterno) < -0.2) dir.lerp(esterno, 0.6).normalize();
    const distanza = [70, 52, 40, 32, 26, 22, 20][Math.min(n.livello, 6)];
    // su schermi larghi il pannello copre la destra: sposto l'inquadratura così il nodo resta visibile a sinistra
    const bersaglio = n.pos.clone();
    if (innerWidth > 700) {
      const metaLarghezza = distanza * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
      const destra = new THREE.Vector3().crossVectors(dir.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
      bersaglio.addScaledVector(destra, metaLarghezza * Math.min(380 / innerWidth, 0.45));
    }
    voloVerso(bersaglio.clone().addScaledVector(dir, distanza), bersaglio);
  }
}

function deseleziona(chiudiHash = true) {
  selezionato = null;
  aggiornaEvidenza();
  pannello.classList.add('nascosto');
  document.body.classList.remove('pannello-aperto');
  evidenziaSchema(null);
  if (chiudiHash) history.replaceState(null, '', location.pathname + location.search);
  riprendiRotazione();
}

$('chiudi').addEventListener('click', () => deseleziona());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.activeElement === $('campo-ricerca')) { $('campo-ricerca').blur(); chiudiRisultati(); }
    else deseleziona();
  }
});

// ------------------------------------------------------------------ click e hover
const raggio = new THREE.Raycaster();
const puntatore = new THREE.Vector2();
function nodoSotto(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  puntatore.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raggio.setFromCamera(puntatore, camera);
  const hit = raggio.intersectObjects(bersagli, false);
  return hit.length ? hit[0].object.userData.nodo : null;
}

// per le mani: il punto più vicino sullo schermo entro un certo raggio (molto più facile da centrare dei sottili bersagli del mouse)
const vProiezione = new THREE.Vector3();
function nodoVicino(x, y, raggioPx = 52) {
  let migliore = null, punteggioMin = Infinity;
  for (const n of nodi) {
    vProiezione.copy(n.pos).project(camera);
    if (vProiezione.z < -1 || vProiezione.z > 1) continue;
    const sx = (vProiezione.x * 0.5 + 0.5) * innerWidth;
    const sy = (-vProiezione.y * 0.5 + 0.5) * innerHeight;
    const d = Math.hypot(sx - x, sy - y);
    if (d > raggioPx) continue;
    const punteggio = d + vProiezione.z * 6; // a parità, vince il punto più vicino alla camera
    if (punteggio < punteggioMin) { punteggioMin = punteggio; migliore = n; }
  }
  return migliore;
}

let giu = null;
renderer.domElement.addEventListener('pointerdown', (e) => { giu = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!giu) return;
  const spostato = Math.hypot(e.clientX - giu.x, e.clientY - giu.y);
  giu = null;
  if (spostato > 5) return;
  const n = nodoSotto(e);
  if (n) seleziona(n);
  else if (selezionato) deseleziona();
});
let ultimoHover = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || e.buttons) return;
  const ora = performance.now();
  if (ora - ultimoHover < 50) return;
  ultimoHover = ora;
  sopra = nodoSotto(e);
  renderer.domElement.style.cursor = sopra ? 'pointer' : 'grab';
});

// ------------------------------------------------------------------ rotazione automatica
let rotazioneAttiva = !riduciMovimento;
let timerRotazione = null;
function riprendiRotazione() {
  clearTimeout(timerRotazione);
  timerRotazione = setTimeout(() => { controlli.autoRotate = rotazioneAttiva && !selezionato; }, 4000);
}
controlli.autoRotate = rotazioneAttiva;
controlli.addEventListener('start', () => { controlli.autoRotate = false; volo = null; clearTimeout(timerRotazione); });
controlli.addEventListener('end', riprendiRotazione);

const btnRot = $('btn-rotazione');
btnRot.setAttribute('aria-pressed', String(rotazioneAttiva));
btnRot.addEventListener('click', () => {
  rotazioneAttiva = !rotazioneAttiva;
  btnRot.setAttribute('aria-pressed', String(rotazioneAttiva));
  controlli.autoRotate = rotazioneAttiva && !selezionato;
});
$('btn-home').addEventListener('click', vistaGenerale);

// ------------------------------------------------------------------ controllo con le mani (fotocamera)
const mani = creaControlloMani({
  camera, controlli, nodoVicino, seleziona, deseleziona,
  getSelezionato: () => selezionato,
  impostaSopra: (n) => { sopra = n; renderer.domElement.style.cursor = n ? 'pointer' : 'grab'; },
  pausaRotazione: () => { controlli.autoRotate = false; clearTimeout(timerRotazione); },
  riprendiRotazione,
  annullaVolo: () => { volo = null; },
  eScena: (el) => el === renderer.domElement,
});
const btnMani = $('btn-mani');
const segnaMani = (acceso) => btnMani.setAttribute('aria-pressed', String(!!acceso));
btnMani.addEventListener('click', async () => {
  if (mani.attivo()) { mani.ferma(); segnaMani(false); }
  else segnaMani(await mani.avvia());
});
$('imp-anteprima').addEventListener('change', (e) => mani.impostaAnteprima(e.target.checked));

// ------------------------------------------------------------------ impostazioni grafiche
function applicaImpostazioni() {
  bagliore.strength = imp.bagliore;
  scena.fog.density = imp.profondita;
  controlli.autoRotateSpeed = imp.velocita;
  document.documentElement.style.setProperty('--scala-et', String(imp.etichette));
}
const cursori = [
  ['imp-bagliore', 'bagliore'], ['imp-spessore', 'spessore'], ['imp-punti', 'punti'],
  ['imp-profondita', 'profondita'], ['imp-velocita', 'velocita'], ['imp-etichette', 'etichette'],
];
cursori.forEach(([id, chiave]) => {
  $(id).addEventListener('input', (e) => { imp[chiave] = parseFloat(e.target.value); applicaImpostazioni(); });
});
$('imp-reset').addEventListener('click', () => {
  Object.assign(imp, IMP_BASE);
  cursori.forEach(([id, chiave]) => { $(id).value = String(imp[chiave]); });
  applicaImpostazioni();
});
$('btn-impostazioni').addEventListener('click', (e) => {
  const pannelloImp = $('impostazioni');
  pannelloImp.hidden = !pannelloImp.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!pannelloImp.hidden));
});
applicaImpostazioni();

// ------------------------------------------------------------------ schema scritto
const schema = $('schema');
const mappaSchema = new Map();
let schemaSel = null;

function costruisciSchema() {
  const corpo = $('schema-corpo');
  corpo.replaceChildren();
  const crea = (tag, classe, testo) => { const el = document.createElement(tag); if (classe) el.className = classe; if (testo != null) el.textContent = testo; return el; };
  const voce = (n) => {
    const li = crea('li');
    li.style.setProperty('--ramo', `#${n.colore.getHexString()}`);
    const riga = crea('div', 'riga');
    if (n.figli.length) {
      const t = crea('button', 'apri', '▾');
      t.type = 'button';
      t.setAttribute('aria-label', 'Apri o chiudi');
      t.addEventListener('click', () => { const chiuso = li.classList.toggle('chiuso'); t.textContent = chiuso ? '▸' : '▾'; });
      riga.append(t);
    } else {
      riga.append(crea('span', 'vuoto-t'));
    }
    if (n.id !== 'radice') riga.append(crea('sup', 'num', n.id));
    const tit = crea('button', 'tit', n.titolo);
    tit.type = 'button';
    tit.addEventListener('click', () => seleziona(n));
    riga.append(tit);
    if (n.collegati.size) {
      const coll = crea('span', 'coll', '↔');
      [...n.collegati].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).forEach((x) => {
        const l = crea('button', 'lnk', x.id);
        l.type = 'button';
        l.title = x.titolo;
        l.addEventListener('click', () => seleziona(x));
        coll.append(l);
      });
      riga.append(coll);
    }
    li.append(riga);
    if (n.figli.length) {
      const u = crea('ul');
      n.figli.forEach((f) => u.append(voce(f)));
      li.append(u);
    }
    mappaSchema.set(n, { li, riga });
    return li;
  };
  const albero = crea('ul', 'albero');
  albero.append(voce(radice));
  corpo.append(albero);
}
costruisciSchema();

function impostaTutti(chiuso) {
  schema.querySelectorAll('li').forEach((li) => {
    if (!li.querySelector(':scope > ul')) return;
    li.classList.toggle('chiuso', chiuso);
    const t = li.querySelector(':scope > .riga > .apri');
    if (t) t.textContent = chiuso ? '▸' : '▾';
  });
  if (chiuso) mappaSchema.get(radice).li.classList.remove('chiuso');
}
function evidenziaSchema(n) {
  if (schemaSel) mappaSchema.get(schemaSel).riga.classList.remove('sel');
  schemaSel = n;
  if (!n) return;
  const voceN = mappaSchema.get(n);
  voceN.riga.classList.add('sel');
  for (let p = n.genitore; p; p = p.genitore) {
    const v = mappaSchema.get(p);
    v.li.classList.remove('chiuso');
    const t = v.riga.querySelector('.apri');
    if (t) t.textContent = '▾';
  }
  if (!schema.classList.contains('nascosto')) voceN.riga.scrollIntoView({ block: 'nearest' });
}
function aggiornaSchemaUI() {
  const aperto = !schema.classList.contains('nascosto');
  document.body.classList.toggle('schema-aperto', aperto);
  $('btn-schema').setAttribute('aria-expanded', String(aperto));
}
function apriSchema() {
  schema.classList.remove('nascosto');
  aggiornaSchemaUI();
  if (schemaSel) evidenziaSchema(schemaSel);
}
function chiudiSchema() {
  schema.classList.add('nascosto');
  aggiornaSchemaUI();
}
$('btn-schema').addEventListener('click', () => (schema.classList.contains('nascosto') ? apriSchema() : chiudiSchema()));
$('schema-x').addEventListener('click', chiudiSchema);
$('schema-apri').addEventListener('click', () => impostaTutti(false));
$('schema-chiudi-tutto').addEventListener('click', () => impostaTutti(true));

// ------------------------------------------------------------------ ricerca
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const campo = $('campo-ricerca');
const elenco = $('risultati');
let voceAttiva = -1;

function chiudiRisultati() { elenco.hidden = true; elenco.replaceChildren(); voceAttiva = -1; }
function vaiA(n) { chiudiRisultati(); campo.value = ''; campo.blur(); seleziona(n); }

campo.addEventListener('input', () => {
  const q = norm(campo.value.trim());
  elenco.replaceChildren();
  voceAttiva = -1;
  if (!q) { elenco.hidden = true; return; }
  const trovati = nodi.filter((n) => norm(n.titolo).includes(q) || norm(n.id) === q || norm(n.testo).includes(q)).slice(0, 8);
  if (!trovati.length) {
    const li = document.createElement('li');
    li.textContent = 'Nessun argomento trovato';
    li.style.cursor = 'default';
    elenco.append(li);
  }
  trovati.forEach((n) => {
    const li = document.createElement('li');
    const pt = document.createElement('span');
    pt.className = 'punto'; pt.style.background = `#${n.colore.getHexString()}`;
    const t = document.createElement('span'); t.textContent = n.titolo;
    const num = document.createElement('span'); num.className = 'num'; num.textContent = n.id === 'radice' ? '' : n.id;
    li.append(pt, t, num);
    li.addEventListener('click', () => vaiA(n));
    li._nodo = n;
    elenco.append(li);
  });
  elenco.hidden = false;
});
campo.addEventListener('keydown', (e) => {
  const voci = [...elenco.querySelectorAll('li')].filter((li) => li._nodo);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!voci.length) return;
    voceAttiva = (voceAttiva + (e.key === 'ArrowDown' ? 1 : -1) + voci.length) % voci.length;
    voci.forEach((li, i) => li.classList.toggle('attivo', i === voceAttiva));
  } else if (e.key === 'Enter' && voci.length) {
    vaiA(voci[Math.max(voceAttiva, 0)]._nodo);
  }
});
document.addEventListener('pointerdown', (e) => { if (!$('ricerca').contains(e.target)) chiudiRisultati(); });

// ------------------------------------------------------------------ indirizzo #id
function daIndirizzo() {
  const id = decodeURIComponent(location.hash.slice(1));
  const n = id && perId.get(id);
  if (n) seleziona(n);
}
addEventListener('hashchange', () => {
  const id = decodeURIComponent(location.hash.slice(1));
  const n = id && perId.get(id);
  if (n && n !== selezionato) seleziona(n);
  else if (!id && selezionato) deseleziona(false);
});

// ------------------------------------------------------------------ ridimensionamento
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  compositore.setSize(innerWidth, innerHeight);
  etichette.setSize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ ciclo di animazione
// distanza massima dalla camera a cui compare l'etichetta: da lontano non se ne vede nessuna
const soglieEtichetta = [220, 150, 95, 70, 55, 50, 45, 40];
const orologio = new THREE.Clock();
const base = new THREE.Color();
const tmp = new THREE.Vector3();

function animazione() {
  requestAnimationFrame(animazione);
  const dt = Math.min(orologio.getDelta(), 0.05);
  const tempo = orologio.elapsedTime;

  if (volo) {
    volo.t += dt / volo.durata;
    const x = ease(Math.min(volo.t, 1));
    camera.position.lerpVectors(volo.p0, volo.p1, x);
    controlli.target.lerpVectors(volo.b0, volo.b1, x);
    if (volo.t >= 1) volo = null;
  }
  controlli.update();

  for (const n of nodi) {
    n.k += (n.kBersaglio - n.k) * Math.min(dt * 8, 1);
    const pulsa = riduciMovimento ? 1 : 1 + Math.sin(tempo * 1.6 + n.pulsa) * 0.09;
    const evid = n === selezionato ? 1.7 : n === sopra ? 1.35 : 1;
    n.mesh.scale.setScalar(n.dim * 0.36 * pulsa * evid * imp.punti);
    n.alone.scale.setScalar(n.dim * n.moltAlone * (0.95 + (pulsa - 1) * 2) * evid * imp.punti);
    n.alone.material.opacity = 0.85 * Math.min(n.k, 1);
    base.copy(n.colore).multiplyScalar(0.25 + 0.75 * Math.min(n.k, 1));
    n.mesh.material.color.copy(base);

    const d = camera.position.distanceTo(n.pos);
    const soglia = soglieEtichetta[Math.min(n.livello, soglieEtichetta.length - 1)];
    let o = Math.min(Math.max((soglia - d) / (soglia * 0.25), 0), 1);
    if (selezionato) o = n.kBersaglio === 1 ? Math.max(o, n.livello <= selezionato.livello + 1 ? 1 : 0) : o * 0.25;
    if (n === selezionato || n === sopra) o = 1;
    const el = n.etichetta.element;
    el.style.opacity = o.toFixed(2);
    el.style.display = o < 0.03 ? 'none' : '';
    el.classList.toggle('sel', n === selezionato);
  }

  for (const s of sorgenti) {
    s.k += (s.kBersaglio - s.k) * Math.min(dt * 8, 1);
    s.linea.material.opacity = Math.min(s.opBase * s.k * imp.spessore, 1);
  }

  impulsi.forEach((p, i) => {
    if (!riduciMovimento) {
      p.t += p.v * dt * p.dir;
      if (p.t > 1) { p.t = 1; p.dir = -1; }
      if (p.t < 0) { p.t = 0; p.dir = 1; }
    }
    p.e.curva.getPoint(p.t, tmp);
    posImpulsi[i * 3] = tmp.x; posImpulsi[i * 3 + 1] = tmp.y; posImpulsi[i * 3 + 2] = tmp.z;
    const luce = Math.min(p.e.k, 1.7) * 1.2;
    colImpulsi[i * 3] = Math.min(p.e.colore.r * 1.4, 1) * luce;
    colImpulsi[i * 3 + 1] = Math.min(p.e.colore.g * 1.4, 1) * luce;
    colImpulsi[i * 3 + 2] = Math.min(p.e.colore.b * 1.4, 1) * luce;
  });
  geoImpulsi.attributes.position.needsUpdate = true;
  geoImpulsi.attributes.color.needsUpdate = true;

  compositore.render();
  etichette.render(scena, camera);
}

aggiornaEvidenza();
daIndirizzo();
animazione();
// all'apertura chiede subito il permesso della fotocamera frontale
mani.avvia().then(segnaMani);
