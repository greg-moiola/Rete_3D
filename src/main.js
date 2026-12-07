import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { costruisciGrafo, DIMENSIONI } from './layout.js';

const $ = (id) => document.getElementById(id);
const contenitore = $('scena');
const riduciMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
$('titolo-rete').textContent = dati.titolo || 'Rete di conoscenza';

const grafo = costruisciGrafo(dati);
const { nodi, archi, radice, perId, raggioTot } = grafo;

// ------------------------------------------------------------------ scena
const scena = new THREE.Scene();
scena.background = new THREE.Color(0x04060c);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, raggioTot * 30);
const distHome = Math.max(raggioTot * 2.3, 140);
const posHome = new THREE.Vector3(0.35, 0.28, 1).normalize().multiplyScalar(distHome);
camera.position.copy(posHome);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
contenitore.appendChild(renderer.domElement);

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
controlli.autoRotateSpeed = 0.45;

const compositore = new EffectComposer(renderer);
compositore.addPass(new RenderPass(scena, camera));
const bagliore = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.7, 0.12);
compositore.addPass(bagliore);
compositore.addPass(new OutputPass());

// ------------------------------------------------------------------ texture alone
function texturaAlone() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.22, 'rgba(255,255,255,0.4)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.07)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const alone = texturaAlone();

// ------------------------------------------------------------------ sfondo di stelle
{
  const n = 1400;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(raggioTot * (4 + Math.random() * 6));
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scena.add(new THREE.Points(g, new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: false, color: 0x6f7fa8, transparent: true, opacity: 0.55, depthWrite: false,
  })));
}

// ------------------------------------------------------------------ nodi
const gruppoNodi = new THREE.Group();
scena.add(gruppoNodi);
const bersagli = []; // mesh invisibili più grandi per il click

const geoSfera = new THREE.SphereGeometry(1, 20, 14);
for (const n of nodi) {
  const dim = DIMENSIONI[Math.min(n.livello, DIMENSIONI.length - 1)];
  n.dim = dim;

  n.mesh = new THREE.Mesh(geoSfera, new THREE.MeshBasicMaterial({ color: n.colore.clone() }));
  n.mesh.scale.setScalar(dim * 0.55);
  n.mesh.position.copy(n.pos);

  n.alone = new THREE.Sprite(new THREE.SpriteMaterial({
    map: alone, color: n.colore.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
  }));
  n.alone.scale.setScalar(dim * 5.2);
  n.alone.position.copy(n.pos);

  const bersaglio = new THREE.Mesh(geoSfera, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  bersaglio.scale.setScalar(Math.max(dim * 1.25, 2.4));
  bersaglio.position.copy(n.pos);
  bersaglio.userData.nodo = n;
  bersagli.push(bersaglio);

  const div = document.createElement('div');
  div.className = `etichetta l${Math.min(n.livello, 3)}`;
  div.textContent = n.titolo;
  n.etichetta = new CSS2DObject(div);
  n.etichetta.center.set(0.5, -0.9 - dim * 0.06);
  n.etichetta.position.copy(n.pos);

  gruppoNodi.add(n.mesh, n.alone, bersaglio, n.etichetta);
  n.k = 1; n.kBersaglio = 1; n.pulsa = Math.random() * Math.PI * 2;
}

// ------------------------------------------------------------------ archi (rami) e impulsi
const SEGMENTI = 30;
const tmp = new THREE.Vector3();
for (const e of archi) {
  const A = e.a.pos, B = e.b.pos;
  const lung = A.distanceTo(B);
  const medio = A.clone().add(B).multiplyScalar(0.5);
  const perp = new THREE.Vector3().randomDirection().cross(B.clone().sub(A)).normalize();
  medio.addScaledVector(perp, lung * (e.tipo === 'link' ? 0.28 : 0.13) * (0.5 + Math.random()));
  e.curva = new THREE.QuadraticBezierCurve3(A.clone(), medio, B.clone());

  e.colore = e.tipo === 'link' ? new THREE.Color(0xf2f5ff) : e.b.colore.clone();
  e.opBase = e.tipo === 'link' ? 0.32 : 0.55;
  const geo = new THREE.BufferGeometry().setFromPoints(e.curva.getPoints(SEGMENTI));
  const mat = new THREE.LineBasicMaterial({ color: e.colore, transparent: true, opacity: e.opBase, blending: THREE.AdditiveBlending, depthWrite: false });
  e.linea = new THREE.Line(geo, mat);
  gruppoNodi.add(e.linea);
  e.k = 1; e.kBersaglio = 1;
}

const impulsi = [];
for (const e of archi) {
  const quanti = e.tipo === 'link' ? 2 : 1;
  for (let i = 0; i < quanti; i++) {
    impulsi.push({ e, t: Math.random(), v: (0.06 + Math.random() * 0.07) * (e.tipo === 'link' ? 1.2 : 1), dir: Math.random() < 0.5 ? 1 : -1 });
  }
}
const posImpulsi = new Float32Array(impulsi.length * 3);
const colImpulsi = new Float32Array(impulsi.length * 3);
const geoImpulsi = new THREE.BufferGeometry();
geoImpulsi.setAttribute('position', new THREE.BufferAttribute(posImpulsi, 3));
geoImpulsi.setAttribute('color', new THREE.BufferAttribute(colImpulsi, 3));
const puntiImpulsi = new THREE.Points(geoImpulsi, new THREE.PointsMaterial({
  size: 3.2, sizeAttenuation: false, map: alone, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
}));
puntiImpulsi.frustumCulled = false;
gruppoNodi.add(puntiImpulsi);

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
    e.kBersaglio = !selezionato || e.a === selezionato || e.b === selezionato ? 1 : 0.1;
    if (selezionato && (e.a === selezionato || e.b === selezionato)) e.kBersaglio = 1.7;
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
  volo = {
    t: 0, durata,
    p0: camera.position.clone(), p1: posCamera.clone(),
    b0: controlli.target.clone(), b1: bersaglio.clone(),
  };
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
  corrente.textContent = n.id === 'radice' ? 'Inizio' : n.id;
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
  pannello.scrollTop = 0;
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
  $('suggerimento').classList.add('svanito');
  controlli.autoRotate = false;
  history.replaceState(null, '', n === radice ? location.pathname + location.search : `#${encodeURIComponent(n.id)}`);

  if (vola) {
    const dir = camera.position.clone().sub(controlli.target).normalize();
    // se il nodo è sul lato opposto, guardalo comunque dal lato esterno
    const esterno = n.pos.clone().normalize();
    if (n !== radice && dir.dot(esterno) < -0.2) dir.lerp(esterno, 0.6).normalize();
    const distanza = [70, 52, 40, 32, 26, 22, 20][Math.min(n.livello, 6)];
    voloVerso(n.pos.clone().addScaledVector(dir, distanza), n.pos);
  }
}

function deseleziona(chiudiHash = true) {
  selezionato = null;
  aggiornaEvidenza();
  pannello.classList.add('nascosto');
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

// ------------------------------------------------------------------ click e hover sui nodi
const raggio = new THREE.Raycaster();
const puntatore = new THREE.Vector2();
function nodoSotto(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  puntatore.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raggio.setFromCamera(puntatore, camera);
  const hit = raggio.intersectObjects(bersagli, false);
  return hit.length ? hit[0].object.userData.nodo : null;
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
const soglieEtichetta = [Infinity, 520, 190, 105, 80, 60, 50, 40];
const orologio = new THREE.Clock();
const base = new THREE.Color();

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

  // nodi: pulsazione + dissolvenza verso lo stato di evidenza
  for (const n of nodi) {
    n.k += (n.kBersaglio - n.k) * Math.min(dt * 8, 1);
    const pulsa = riduciMovimento ? 1 : 1 + Math.sin(tempo * 1.6 + n.pulsa) * 0.09;
    const evid = n === selezionato ? 1.35 : n === sopra ? 1.2 : 1;
    n.mesh.scale.setScalar(n.dim * 0.55 * pulsa * evid);
    n.alone.scale.setScalar(n.dim * 5.2 * (0.95 + (pulsa - 1) * 2) * evid);
    n.alone.material.opacity = 0.9 * Math.min(n.k, 1);
    base.copy(n.colore).multiplyScalar(0.25 + 0.75 * Math.min(n.k, 1));
    n.mesh.material.color.copy(base);

    // etichette: visibili in base alla distanza, sempre per nodo scelto / vicini / sotto il mouse
    const d = camera.position.distanceTo(n.pos);
    const soglia = soglieEtichetta[Math.min(n.livello, soglieEtichetta.length - 1)];
    let o = Math.min(Math.max((soglia - d) / (soglia * 0.25), 0), 1);
    if (selezionato) o = n.kBersaglio === 1 ? Math.max(o, n.livello <= (selezionato.livello + 1) ? 1 : 0.0) : o * 0.25;
    if (n === selezionato || n === sopra) o = 1;
    const el = n.etichetta.element;
    el.style.opacity = o.toFixed(2);
    el.style.display = o < 0.03 ? 'none' : '';
    el.classList.toggle('sel', n === selezionato);
  }

  for (const e of archi) {
    e.k += (e.kBersaglio - e.k) * Math.min(dt * 8, 1);
    e.linea.material.opacity = Math.min(e.opBase * e.k, 1);
  }

  // impulsi che scorrono lungo i rami
  impulsi.forEach((p, i) => {
    if (!riduciMovimento) {
      p.t += p.v * dt * p.dir;
      if (p.t > 1) { p.t = 1; p.dir = -1; }
      if (p.t < 0) { p.t = 0; p.dir = 1; }
    }
    p.e.curva.getPoint(p.t, tmp);
    posImpulsi[i * 3] = tmp.x; posImpulsi[i * 3 + 1] = tmp.y; posImpulsi[i * 3 + 2] = tmp.z;
    const luce = Math.min(p.e.k, 1.7) * 1.25;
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
setTimeout(() => $('suggerimento').classList.add('svanito'), 9000);
