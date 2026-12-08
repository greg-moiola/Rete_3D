# Rete di conoscenza 3D

Una rete di argomenti in 3D che ha l'aspetto di un singolo neurone: la radice è il soma luminoso, i rami principali sono i dendriti (un colore ciascuno), gli argomenti sono i punti luminosi lungo i rami e ognuno ha la sua spiegazione. Si ruota, si zooma, si clicca. L'assone dorato e i rametti con le spine sono solo decorazione.

## Avvio in Codespace (o in locale)

```bash
npm install
npm run dev
```

In Codespace si apre da solo l'anteprima sulla porta 5173. In locale vai su http://localhost:5173.

## Come si modificano i contenuti

Tutto sta in **`public/data.json`**. Non serve toccare il codice e non serve riavviare: basta salvare e ricaricare la pagina.

```json
{
  "titolo": "Realtà",
  "figli": [
    {
      "id": "1",
      "titolo": "Fondamenti fisici",
      "testo": "Spiegazione del punto. Per andare a capo lascia una riga vuota.",
      "figli": [
        { "id": "1.1", "titolo": "Cosmologia e spazio-tempo", "testo": "...", "figli": [ ... ] }
      ]
    }
  ],
  "collegamenti": [
    ["1.2.4", "1.1.2"]
  ]
}
```

- **`id`**: la numerazione del tuo schema (1, 1.1, 1.1.1). Deve essere unico. Se lo togli viene generato in automatico.
- **`titolo`**: il nome mostrato sul nodo.
- **`testo`**: la spiegazione mostrata nel pannello. Se è vuoto compare un avviso.
- **`figli`**: i sotto-punti, con la stessa struttura. Si può andare in profondità quanto serve.
- **`collegamenti`**: coppie di id da unire con un ramo trasversale (rende la struttura una vera rete e non solo un albero). Quelli presenti ora sono esempi: cancellali o cambiali come vuoi.

Aggiungere il punto 2 significa aggiungere un altro blocco dentro il primo `"figli"` (accanto al punto 1). I colori e le posizioni si calcolano da soli.

## Pubblicare su GitHub Pages

1. Carica il progetto in un repository GitHub (branch `main`).
2. Vai in **Settings → Pages** e in "Source" scegli **GitHub Actions**.
3. A ogni push il workflow `.github/workflows/deploy.yml` costruisce e pubblica il sito.

## Comandi

| Azione | Come |
| --- | --- |
| Ruotare | trascina |
| Zoom | rotella / pizzica |
| Spostare | tasto destro (o due dita) e trascina |
| Aprire un punto | clic / tocco |
| Tornare indietro | Esc, oppure "Vista generale" |
| Cercare | campo in alto a destra |
| Regolare la grafica | pulsante "impostazioni" (bagliore, spessore, punti, profondità, rotazione, etichette) |
| Link diretto a un punto | aggiungi `#1.2.3` all'indirizzo |

## Struttura

```
public/data.json   contenuti (da modificare)
src/layout.js      calcolo di posizioni e colori
src/main.js        scena 3D, interazione, pannello, ricerca
src/style.css      aspetto
```
