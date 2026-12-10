// Controllo con le mani tramite la fotocamera frontale (MediaPipe Hand Landmarker).
// Pallino grande = punta dell'indice, pallino piccolo = punta del pollice, uno per mano (max 4 dita).
//   - pizzico (indice + pollice) breve su un pulsante/nome = clic
//   - pizzico e trascinamento nella scena = ruota la rete; su pannelli e schema = scorre
//   - pizzico e trascinamento su un cursore delle impostazioni = lo regola
//   - pizzico con tutte e due le mani: allontanando o avvicinando le mani = zoom
import * as THREE from 'three';

const VERSIONE = '1.3.0'; // deve coincidere con la versione in package.json
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSIONE}/wasm`;
const MODELLO = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// ---- parametri da regolare se i gesti sono troppo sensibili o troppo duri ----
const SOGLIA_PIZZICO_ON = 0.32;   // rapporto distanza pollice-indice / dimensione mano: sotto = pizzico
const SOGLIA_PIZZICO_OFF = 0.46;  // sopra = pizzico rilasciato
const MARGINI = { x0: 0.12, x1: 0.88, y0: 0.1, y1: 0.8 }; // parte dell'inquadratura che copre tutto lo schermo
const LISCIATURA_PUNTA = 0.55;    // 0..1: più alto = più reattivo, più basso = più stabile
const LISCIATURA_PALMO = 0.4;
const SOGLIA_TRASCINAMENTO = 38;  // pixel di movimento oltre i quali un pizzico diventa trascinamento (più alto = clic più facile)
const VELOCITA_ROTAZIONE = 0.9;

const INTERATTIVO = 'button, a, input, select, label, #risultati li';
const COLORI = { Left: '#5ec8d8', Right: '#e85d9e' };

const limita = (v, a, b) => Math.min(Math.max(v, a), b);
const distanza = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const liscia = (prec, nuovo, a) => ({ x: prec.x + (nuovo.x - prec.x) * a, y: prec.y + (nuovo.y - prec.y) * a });

export function creaControlloMani(api) {
  const { camera, controlli, nodoVicino, seleziona, deseleziona, getSelezionato, impostaSopra, pausaRotazione, riprendiRotazione, annullaVolo, eScena } = api;
  const video = document.getElementById('cam');
  const avviso = document.getElementById('stato-mani');

  let landmarker = null;
  let flusso = null;
  let attivo = false;
  let rafId = 0;
  let ultimoTempo = -1;
  let ultimaRilevazione = 0;
  let ultimoHover = 0;
  let zoom = null;
  let anteprima = true;
  let timerAvviso = null;
  const mani = new Map();

  function stato(testo, ms = 0) {
    clearTimeout(timerAvviso);
    avviso.textContent = testo;
    avviso.hidden = !testo;
    if (ms) timerAvviso = setTimeout(() => { avviso.hidden = true; }, ms);
  }

  // coordinate della fotocamera (immagine non specchiata) -> pixel dello schermo (come uno specchio)
  const mappa = (lm) => ({
    x: limita((1 - lm.x - (1 - MARGINI.x1)) / (MARGINI.x1 - MARGINI.x0), 0, 1) * innerWidth,
    y: limita((lm.y - MARGINI.y0) / (MARGINI.y1 - MARGINI.y0), 0, 1) * innerHeight,
  });

  // ------------------------------------------------------------------ pallini sullo schermo
  function creaPallino(classe, colore) {
    const el = document.createElement('div');
    el.className = classe;
    el.style.setProperty('--c', colore);
    document.body.append(el);
    return el;
  }
  function creaMano(chiave) {
    const colore = COLORI[chiave.replace(/\d+$/, '')] || '#9aa8ff';
    return {
      chiave, idx: null, pol: null, palmo: null, rapporto: 1, pinch: false, inizioPinch: false, fineP: false,
      hist: [], press: null, ultimo: 0,
      elIdx: creaPallino('mano', colore), elPol: creaPallino('mano pollice', colore),
    };
  }
  function rimuoviMano(chiave) {
    const m = mani.get(chiave);
    if (!m) return;
    if (m.press) riprendiRotazione();
    m.elIdx.remove(); m.elPol.remove();
    mani.delete(chiave);
  }
  function disegna(m) {
    m.elIdx.style.transform = `translate3d(${m.idx.x}px, ${m.idx.y}px, 0)`;
    m.elPol.style.transform = `translate3d(${m.pol.x}px, ${m.pol.y}px, 0)`;
    m.elIdx.classList.toggle('pinch', m.pinch);
  }

  // ------------------------------------------------------------------ azioni sulla scena
  function ruota(dx, dy) {
    const off = camera.position.clone().sub(controlli.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta -= ((2 * Math.PI * dx) / innerHeight) * VELOCITA_ROTAZIONE;
    sph.phi = limita(sph.phi - ((2 * Math.PI * dy) / innerHeight) * VELOCITA_ROTAZIONE, 0.05, Math.PI - 0.05);
    off.setFromSpherical(sph);
    camera.position.copy(controlli.target).add(off);
    camera.lookAt(controlli.target);
  }
  function trovaScorrevole(el) {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 2) return p;
    }
    return null;
  }
  function impostaCursore(input, x) {
    const r = input.getBoundingClientRect();
    const f = limita((x - r.left) / r.width, 0, 1);
    const min = parseFloat(input.min || '0'), max = parseFloat(input.max || '100'), passo = parseFloat(input.step || '1');
    let v = min + f * (max - min);
    if (passo > 0) v = Math.round((v - min) / passo) * passo + min;
    input.value = String(limita(v, min, max));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const elementoA = (x, y) => document.elementFromPoint(x, y);
  // pulsanti e voci piccole: se il pizzico cade vicino, si prende l'elemento interattivo più vicino (entro ~24 px)
  function interattivoVicino(x, y) {
    const punti = [[0, 0]];
    for (const r of [12, 24]) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; punti.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (const [dx, dy] of punti) {
      const e = elementoA(x + dx, y + dy);
      const t = e && e.closest(INTERATTIVO);
      if (t) return t;
    }
    return null;
  }
  // piccolo anello che conferma il clic
  function lampeggia(x, y) {
    const el = document.createElement('div');
    el.className = 'tocco-mano';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.append(el);
    setTimeout(() => el.remove(), 500);
  }

  // ------------------------------------------------------------------ pizzico: inizio, movimento, fine
  function iniziaPressione(m, ora) {
    const p0 = m.hist[0] || m.idx; // posizione di un attimo prima: il pizzico sposta un po' la punta dell'indice
    const el = elementoA(p0.x, p0.y);
    const pr = { x: p0.x, y: p0.y, palmo0: { ...m.palmo }, palmoPrec: { ...m.palmo }, t: ora, trascinato: false, modo: 'niente', el: null, scorrevole: null, scroll0: 0 };
    if (el) {
      pr.scorrevole = trovaScorrevole(el);
      const interattivo = el.closest(INTERATTIVO) || (eScena(el) ? null : interattivoVicino(p0.x, p0.y));
      const cursore = interattivo && (interattivo.matches('input[type="range"]') ? interattivo
        : interattivo.matches('label') ? interattivo.querySelector('input[type="range"]') : null);
      if (cursore) { pr.modo = 'cursore'; pr.el = cursore; }
      else if (interattivo) { pr.modo = 'tocco'; pr.el = interattivo; }
      else if (pr.scorrevole) { pr.modo = 'scorri'; pr.el = pr.scorrevole; pr.scroll0 = pr.scorrevole.scrollTop; }
      else if (eScena(el)) pr.modo = 'scena';
    }
    m.press = pr;
    pausaRotazione();
    annullaVolo();
  }

  function muovi(m) {
    const pr = m.press;
    const dx = m.palmo.x - pr.palmo0.x, dy = m.palmo.y - pr.palmo0.y;
    const spost = Math.hypot(dx, dy);
    if (pr.modo === 'scena') {
      if (!pr.trascinato && spost > SOGLIA_TRASCINAMENTO) pr.trascinato = true;
      if (pr.trascinato) ruota(m.palmo.x - pr.palmoPrec.x, m.palmo.y - pr.palmoPrec.y);
    } else if (pr.modo === 'scorri') {
      pr.el.scrollTop = pr.scroll0 - dy;
      if (spost > 12) pr.trascinato = true;
    } else if (pr.modo === 'cursore') {
      impostaCursore(pr.el, m.idx.x);
      pr.trascinato = true;
    } else if (pr.modo === 'tocco' && spost > SOGLIA_TRASCINAMENTO + 6) {
      if (pr.scorrevole) { // si è iniziato su un pulsante ma si sta trascinando: era uno scorrimento
        pr.modo = 'scorri'; pr.el = pr.scorrevole; pr.scroll0 = pr.scorrevole.scrollTop; pr.palmo0 = { ...m.palmo };
      }
      pr.trascinato = true;
    }
    pr.palmoPrec = { ...m.palmo };
  }

  function rilascia(m, ora) {
    const pr = m.press;
    m.press = null;
    if (!pr) return;
    const breve = ora - pr.t < 1800;
    if (pr.modo === 'tocco' && !pr.trascinato && breve) {
      lampeggia(pr.x, pr.y);
      pr.el.click();
    } else if (pr.modo === 'scena' && !pr.trascinato && breve) {
      lampeggia(pr.x, pr.y);
      const n = nodoVicino(pr.x, pr.y);
      if (n) seleziona(n);
      else if (getSelezionato()) deseleziona();
    }
    riprendiRotazione();
  }

  // ------------------------------------------------------------------ zoom con due mani
  function iniziaZoom(coppia) {
    zoom = { d0: Math.max(distanza(coppia[0].palmo, coppia[1].palmo), 40), dist0: camera.position.distanceTo(controlli.target) };
    coppia.forEach((m) => { m.press = null; });
    pausaRotazione();
    annullaVolo();
  }
  function aggiornaZoom(coppia) {
    const d = Math.max(distanza(coppia[0].palmo, coppia[1].palmo), 40);
    const off = camera.position.clone().sub(controlli.target);
    off.setLength(limita((zoom.dist0 * zoom.d0) / d, controlli.minDistance, controlli.maxDistance));
    camera.position.copy(controlli.target).add(off);
  }

  // ------------------------------------------------------------------ elaborazione di ogni fotogramma
  function aggiornaMano(chiave, lm, ora) {
    let m = mani.get(chiave);
    const idx = mappa(lm[8]), pol = mappa(lm[4]), palmo = mappa(lm[9]);
    if (!m) { m = creaMano(chiave); mani.set(chiave, m); m.idx = idx; m.pol = pol; m.palmo = palmo; }
    else { m.idx = liscia(m.idx, idx, LISCIATURA_PUNTA); m.pol = liscia(m.pol, pol, LISCIATURA_PUNTA); m.palmo = liscia(m.palmo, palmo, LISCIATURA_PALMO); }
    const dimensione = Math.hypot(lm[0].x - lm[9].x, lm[0].y - lm[9].y) || 0.1;
    m.rapporto = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / dimensione;
    m.ultimo = ora;
    m.hist.push({ x: m.idx.x, y: m.idx.y, t: ora });
    while (m.hist.length && ora - m.hist[0].t > 160) m.hist.shift();
    if (!m.pinch && m.rapporto < SOGLIA_PIZZICO_ON) { m.pinch = true; m.inizioPinch = true; }
    else if (m.pinch && m.rapporto > SOGLIA_PIZZICO_OFF) { m.pinch = false; m.fineP = true; }
    disegna(m);
  }

  function gestisci(ora) {
    const lista = [...mani.values()];
    const pizzicate = lista.filter((m) => m.pinch);
    if (pizzicate.length === 2) {
      if (!zoom) iniziaZoom(pizzicate); else aggiornaZoom(pizzicate);
      lista.forEach((m) => { m.inizioPinch = false; m.fineP = false; });
      return;
    }
    if (zoom) { zoom = null; riprendiRotazione(); }
    for (const m of lista) {
      if (m.inizioPinch) { m.inizioPinch = false; iniziaPressione(m, ora); }
      if (m.pinch && m.press) muovi(m);
      if (m.fineP) { m.fineP = false; rilascia(m, ora); }
    }
    // al passaggio sopra un punto si vede il nome; il pallino cambia bordo sopra ciò che si può toccare
    if (ora - ultimoHover > 70) {
      ultimoHover = ora;
      let nodoHover = null;
      for (const m of lista) {
        if (m.pinch) continue;
        const el = elementoA(m.idx.x, m.idx.y);
        const sopraElemento = !!(el && (el.closest(INTERATTIVO) || trovaScorrevole(el) || (!eScena(el) && interattivoVicino(m.idx.x, m.idx.y))));
        m.elIdx.classList.toggle('su-elemento', sopraElemento);
        if (!nodoHover && el && eScena(el)) nodoHover = nodoVicino(m.idx.x, m.idx.y);
      }
      impostaSopra(nodoHover);
    }
  }

  function elabora(risultato, ora) {
    const viste = new Set();
    (risultato.landmarks || []).forEach((lm, i) => {
      const etichetta = risultato.handedness?.[i]?.[0]?.categoryName || `m${i}`;
      const chiave = viste.has(etichetta) ? `${etichetta}${i}` : etichetta;
      viste.add(chiave);
      aggiornaMano(chiave, lm, ora);
    });
    for (const [k, m] of [...mani]) if (!viste.has(k) && ora - m.ultimo > 400) rimuoviMano(k);
    gestisci(ora);
  }

  function ciclo() {
    if (!attivo) return;
    rafId = requestAnimationFrame(ciclo);
    if (video.readyState < 2 || video.currentTime === ultimoTempo) return;
    const ora = performance.now();
    if (ora - ultimaRilevazione < 30) return;
    ultimoTempo = video.currentTime;
    ultimaRilevazione = ora;
    try { elabora(landmarker.detectForVideo(video, ora), ora); } catch (e) { console.error(e); }
  }

  // ------------------------------------------------------------------ avvio e arresto
  async function creaLandmarker() {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const opzioni = (delegate) => ({
      baseOptions: { modelAssetPath: MODELLO, delegate },
      runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return await HandLandmarker.createFromOptions(fileset, opzioni('GPU')); }
    catch { return await HandLandmarker.createFromOptions(fileset, opzioni('CPU')); }
  }

  async function avvia() {
    if (attivo) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      stato('Fotocamera non disponibile: serve una connessione sicura (https).', 6000);
      return false;
    }
    stato('Attivo la fotocamera…');
    try {
      flusso = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch {
      stato('Fotocamera non autorizzata: il controllo con le mani resta disattivato.', 6000);
      return false;
    }
    video.srcObject = flusso;
    await video.play().catch(() => {});
    stato('Carico il riconoscimento delle mani…');
    try {
      landmarker = await creaLandmarker();
    } catch (e) {
      console.error(e);
      ferma();
      stato('Non riesco a caricare il riconoscimento delle mani (serve internet).', 6000);
      return false;
    }
    attivo = true;
    video.hidden = !anteprima;
    stato('Mostra le mani: pizzica indice e pollice per cliccare, trascina per ruotare o scorrere.', 7000);
    ciclo();
    return true;
  }

  function ferma() {
    attivo = false;
    cancelAnimationFrame(rafId);
    flusso?.getTracks().forEach((t) => t.stop());
    flusso = null;
    video.srcObject = null;
    video.hidden = true;
    try { landmarker?.close(); } catch { /* niente */ }
    landmarker = null;
    for (const k of [...mani.keys()]) rimuoviMano(k);
    zoom = null;
    impostaSopra(null);
    riprendiRotazione();
    stato('');
  }

  function impostaAnteprima(visibile) {
    anteprima = visibile;
    video.hidden = !(attivo && visibile);
  }

  return { avvia, ferma, attivo: () => attivo, impostaAnteprima };
}
