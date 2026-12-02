(function () {
  const MANUAL_CSS = `
    #girloniManualOverlay {
      position: fixed;
      inset: 0;
      z-index: 2000;
      background: #080a10;
      color: #f1f5f9;
      display: none;
      flex-direction: column;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    }
    #girloniManualOverlay.is-open {
      display: flex;
    }
    .gm-header {
      flex-shrink: 0;
      background: linear-gradient(180deg, #171c2c 0%, #101420 100%);
      border-bottom: 1px solid #283047;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .gm-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .gm-title {
      font-family: monospace;
      font-size: 17px;
      font-weight: 900;
      color: #22d3ee;
      letter-spacing: 0.05em;
    }
    .gm-sub {
      font-size: 13px;
      color: #94a3b8;
    }
    .gm-close-btn {
      min-height: 40px;
      padding: 0 16px;
      border-radius: 8px;
      border: 1px solid rgba(255, 42, 95, 0.7);
      background: rgba(255, 42, 95, 0.18);
      color: #ffffff;
      font-family: monospace;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
    }
    .gm-close-btn:active {
      background: #ff2a5f;
    }
    .gm-tabs {
      flex-shrink: 0;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      padding: 10px 16px;
      background: #0d1019;
      border-bottom: 1px solid #23293d;
    }
    .gm-tab-btn {
      min-height: 42px;
      border-radius: 8px;
      border: 1px solid #2b3550;
      background: #141928;
      color: #cbd5e1;
      font-family: monospace;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
      padding: 6px 8px;
      transition: all 100ms ease;
    }
    .gm-tab-btn.active {
      background: linear-gradient(180deg, rgba(34, 211, 238, 0.25) 0%, rgba(34, 211, 238, 0.1) 100%);
      border-color: #22d3ee;
      color: #ffffff;
      box-shadow: 0 0 12px rgba(34, 211, 238, 0.3);
    }
    .gm-content {
      flex: 1;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      padding: 18px 16px 40px;
      max-width: 1020px;
      width: 100%;
      margin: 0 auto;
      user-select: text;
      -webkit-user-select: text;
    }
    .gm-panel {
      display: none;
      flex-direction: column;
      gap: 16px;
    }
    .gm-panel.active {
      display: flex;
    }
    .gm-card {
      background: #121622;
      border: 1px solid #283047;
      border-radius: 12px;
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .gm-card.accent-cyan { border-left: 4px solid #22d3ee; }
    .gm-card.accent-violet { border-left: 4px solid #a855f7; }
    .gm-card.accent-pink { border-left: 4px solid #ec4899; }
    .gm-card.accent-orange { border-left: 4px solid #fb923c; }
    .gm-card h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      color: #ffffff;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .gm-card p {
      margin: 0;
      font-size: 14px;
      line-height: 1.55;
      color: #cbd5e1;
    }
    .gm-steps {
      margin: 0;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 14px;
      line-height: 1.55;
      color: #e2e8f0;
    }
    .gm-pill {
      display: inline-block;
      font-family: monospace;
      font-size: 12px;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 5px;
      background: #1e263b;
      border: 1px solid #3b4666;
      color: #22d3ee;
      white-space: nowrap;
    }
    .gm-pill.red { color: #ff85a2; border-color: rgba(255, 42, 95, 0.6); }
    .gm-pill.violet { color: #e9d5ff; border-color: rgba(168, 85, 247, 0.6); }
    .gm-pill.orange { color: #fdba74; border-color: rgba(251, 146, 60, 0.6); }
    .gm-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }
    .gm-tip {
      background: rgba(34, 211, 238, 0.08);
      border: 1px solid rgba(34, 211, 238, 0.35);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 13px;
      color: #e0f2fe;
    }
    @media (max-width: 720px) {
      .gm-tabs { grid-template-columns: repeat(2, 1fr); }
      .gm-grid-2 { grid-template-columns: 1fr; }
    }
  `;

  const MANUAL_HTML = `
    <div class="gm-header">
      <div class="gm-title-wrap">
        <span class="gm-title">MANUALE INTERATTIVO — GIRLONI'S SOUND</span>
        <span class="gm-sub">Guida completa dalla A alla Z con esempi pratici passo-passo</span>
      </div>
      <button id="gmCloseBtn" type="button" class="gm-close-btn">✕ TORNA ALLA CONSOLE</button>
    </div>

    <nav class="gm-tabs" role="tablist">
      <button type="button" class="gm-tab-btn active" data-gm-tab="recipes">🎯 COME FARE (8 GUIDE)</button>
      <button type="button" class="gm-tab-btn" data-gm-tab="glossary">📖 DIZIONARIO FACILE</button>
      <button type="button" class="gm-tab-btn" data-gm-tab="buttons">🎛️ TUTTI I TASTI</button>
      <button type="button" class="gm-tab-btn" data-gm-tab="tips">🛠️ TRUCCHI & IPAD</button>
    </nav>

    <div class="gm-content">
      <!-- TAB 1: 8 RICETTE PRATICHE -->
      <section class="gm-panel active" data-gm-panel="recipes">
        <div class="gm-card accent-cyan">
          <h3>1. Creare il tuo primo ritmo (Beat) in 60 secondi</h3>
          <p>Usiamo i 16 suoni già pronti nel <b>BANK A</b> per registrare un giro di batteria che va da solo.</p>
          <ol class="gm-steps">
            <li>Assicurati di essere nel <span class="gm-pill">BANK A</span> (in alto a sinistra).</li>
            <li>In alto clicca sulla scheda <span class="gm-pill">SEQUENCE</span>.</li>
            <li>Premi <span class="gm-pill violet">METRO: OFF</span> così diventa <b>ON</b>: sentirai un "tic-tac" che ti aiuta ad andare a tempo.</li>
            <li>Premi <span class="gm-pill red">REC LOOP: OFF</span>: diventa rosso e la lucina azzurra inizia a correre sui numeri da <b>1 a 16</b>.</li>
            <li>Mentre scorre, tocca a tempo il pad <b>1 (Kick 808)</b> sui battiti 1 e 9, poi il pad <b>2 (Snare)</b> sui battiti 5 e 13, poi il pad <b>4 (Hat Closed)</b>.</li>
            <li>Quando ti piace, ripremi <span class="gm-pill red">REC LOOP: ON</span> per smettere di registrare e spegni <span class="gm-pill violet">METRO</span>: il tuo ritmo continua a girare da solo!</li>
          </ol>
        </div>

        <div class="gm-card accent-violet">
          <h3>2. Suonare una melodia con la tastiera KEYS (e registrarla)</h3>
          <p>Puoi trasformare qualsiasi suono (es. un basso o un synth) in una tastiera musicale dove è quasi impossibile stonare.</p>
          <ol class="gm-steps">
            <li>Nel <span class="gm-pill">BANK A</span> tocca il pad <b>14 (Synth Lead)</b> oppure il <b>9 (Bass Sub C)</b> per selezionarlo.</li>
            <li>Premi il tasto <span class="gm-pill violet">KEYS</span> sopra ai pad: la griglia si illumina di viola e i 16 pad diventano note musicali (<b>C, D, D#, F, G...</b>).</li>
            <li>Di default è attiva la scala <span class="gm-pill violet">PENTA</span> (Pentatonica: tutte le note stanno bene insieme). Se vuoi tutte le note del pianoforte, tocca <span class="gm-pill violet">PENTA</span> per passare a <b>CROM</b>.</li>
            <li>Se il sequencer è in <span class="gm-pill red">REC LOOP: ON</span>, le note che suoni in <b>KEYS</b> vengono registrate nel ritmo con la loro intonazione esatta!</li>
            <li>Finito? Ripremi <span class="gm-pill violet">KEYS</span> per tornare ai 16 pad normali.</li>
          </ol>
        </div>

        <div class="gm-card accent-pink">
          <h3>3. Registrare la tua voce o uno strumento dal microfono</h3>
          <p>Puoi campionare qualsiasi suono attorno a te e dargli un nome.</p>
          <ol class="gm-steps">
            <li><b>Su un pad vuoto:</b> vai su <span class="gm-pill">BANK B</span>, poi <b>tieni premuto</b> un pad vuoto per mezzo secondo. Appena diventa <b>rosso</b>, parla o suona. Quando lasci il dito, il suono è salvato.</li>
            <li><b>Per sovrascrivere un pad già pieno:</b> accendi <span class="gm-pill red">MIC REC</span> sopra ai pad. Ora puoi tenere premuto su <b>qualsiasi</b> pad (anche pieno) per cancellare il vecchio suono e registrarci sopra. Ricordati poi di spegnere <span class="gm-pill red">MIC REC</span>.</li>
            <li><b>Per cambiargli nome:</b> vai in <span class="gm-pill">SAMPLE</span>, clicca sul nome del pad in alto a sinistra della forma d'onda, scrivi il nuovo nome (es. <i>"Voce Lollo"</i>) e premi Invio.</li>
          </ol>
        </div>

        <div class="gm-card accent-orange">
          <h3>4. Importare un video (YouTube/Spotify) e tagliarlo con CHOP</h3>
          <p>Fai una breve registrazione schermo sul tuo iPad/telefono di un brano che ti piace, poi trasformala in 4 o 8 pad da suonare.</p>
          <ol class="gm-steps">
            <li>Scegli un pad vuoto (es. nel <span class="gm-pill">BANK B</span>) e vai nella scheda <span class="gm-pill">SAMPLE</span>.</li>
            <li>Premi <span class="gm-pill">IMPORTA AUDIO/VIDEO</span> e scegli il file audio o il video (<code>.mp4</code> / <code>.mov</code>): l'app estrae solo l'audio e disegna la forma d'onda arancione.</li>
            <li>Muovi gli slider <span class="gm-pill violet">START</span> ed <span class="gm-pill violet">END</span> sotto alla forma d'onda per isolare solo la parte che ti interessa (es. il ritornello o un giro di chitarra).</li>
            <li>Premi <span class="gm-pill violet">CHOP 4</span> oppure <span class="gm-pill violet">CHOP 8</span>: l'app ritaglia quel pezzo in 4 o 8 fette uguali sui pad vuoti, attivando già <span class="gm-pill orange">C1</span> (Choke 1) così quando suoni una fetta si ferma quella prima!</li>
          </ol>
        </div>

        <div class="gm-card accent-pink">
          <h3>5. Fondere più suoni ed effetti in un solo pad (RESAMPLE)</h3>
          <p>Vuoi creare un accordo speciale o registrare un suono già passato dentro gli effetti <b>PERFORM</b>?</p>
          <ol class="gm-steps">
            <li>Seleziona un pad vuoto dove vuoi salvare il risultato (es. <b>B16</b>).</li>
            <li>Nella scheda <span class="gm-pill">SAMPLE</span> premi <span class="gm-pill red">● RESAMPLE SU PAD</span> (diventa rosso lampeggiante).</li>
            <li>Suona i pad che vuoi combinare (o fai partire il sequencer e muovi gli effetti in <span class="gm-pill">PERFORM</span>).</li>
            <li>Torna in <span class="gm-pill">SAMPLE</span> e ripremi <span class="gm-pill red">■ STOP RESAMPLE</span>: tutto ciò che hai suonato è ora un unico sample pronto sul pad <b>B16</b>!</li>
          </ol>
        </div>

        <div class="gm-card accent-cyan">
          <h3>6. Costruire una canzone vera con gli 8 Pattern e PERFORM</h3>
          <p>Non fermarti a un solo loop: usa <b>P1 – P8</b> per passare da strofa a ritornello dal vivo come un DJ.</p>
          <ol class="gm-steps">
            <li>In <span class="gm-pill">SEQUENCE</span> registra la batteria base sul pattern <span class="gm-pill">P1</span>.</li>
            <li>Tocca <span class="gm-pill">P2</span> (vedrai che <b>P1</b> resta col bordo rosa per ricordarti che è pieno) e registra un ritmo diverso o più carico.</li>
            <li>Vai nella scheda <span class="gm-pill">PERFORM</span>: premi <span class="gm-pill">PLAY</span> e divertiti a cambiare tra <span class="gm-pill">P1</span> e <span class="gm-pill">P2</span> mentre il tempo scorre.</li>
            <li>Trascina verso l'alto gli 8 fader FX (puoi muoverne anche <b>due insieme con due dita</b> su iPad!). Se vuoi che un effetto resti acceso anche quando alzi il dito, premi <span class="gm-pill violet">HOLD: OFF</span> per farlo diventare <b>ON</b>. Per spegnere tutto di colpo premi <span class="gm-pill red">RESET FX</span>.</li>
          </ol>
        </div>

        <div class="gm-card accent-violet">
          <h3>7. Modellare un suono con PAD CTRL (senza errori)</h3>
          <p>In <span class="gm-pill">SAMPLE</span>, sulla destra trovi il pannello <b>PAD CTRL</b> per personalizzare il pad selezionato.</p>
          <ol class="gm-steps">
            <li>Se vuoi regolare un pad senza farlo suonare ogni volta che lo tocchi, accendi <span class="gm-pill orange">SELECT</span> sopra ai pad.</li>
            <li>Muovi <span class="gm-pill">VOL</span> (volume), <span class="gm-pill violet">PITCH</span> (voce più grave o acuta), <span class="gm-pill">PAN</span> (cassa sinistra/destra) e <span class="gm-pill violet">TONE</span> (suono cupo o brillante).</li>
            <li>Se senti un "click" fastidioso all'inizio o alla fine di un taglio, alza leggermente <span class="gm-pill">ATK</span> e <span class="gm-pill">REL</span>.</li>
            <li>Hai esagerato? Tocca il tasto <span class="gm-pill">↺</span> accanto a qualsiasi valore per riportarlo subito al neutro!</li>
          </ol>
        </div>

        <div class="gm-card accent-orange">
          <h3>8. Salvare il Progetto, esportare il Brano e ripartire da zero</h3>
          <ol class="gm-steps">
            <li><b>Salvare per continuare domani:</b> clicca in alto su <span class="gm-pill">Nuovo Progetto ▾</span> → <b>Salva Progetto (.json)</b>, scrivi il nome della tua canzone e salva il file. Domani fai <b>Carica Progetto (.json)</b> e ritrovi tutto identico.</li>
            <li><b>Esportare la canzone audio da ascoltare:</b> premi <span class="gm-pill red">● REC BRANO</span> in alto, fai la tua performance live (pad, pattern, effetti) e ripremi <span class="gm-pill red">■ REC</span>: scaricherai subito il file audio <code>.wav</code>.</li>
            <li><b>Ripartire da zero:</b> clicca <span class="gm-pill">Nuovo Progetto ▾</span> → <span class="gm-pill red">↺ Nuovo (Stadio Zero)</span> per azzerare tutto e ricaricare i 16 suoni di fabbrica sul <b>BANK A</b>.</li>
          </ol>
        </div>
      </section>

      <!-- TAB 2: DIZIONARIO FACILE -->
      <section class="gm-panel" data-gm-panel="glossary">
        <div class="gm-grid-2">
          <div class="gm-card">
            <h3>Sample & Pad</h3>
            <p>Un <b>Sample</b> è un pezzetto di suono (un tamburo, una voce, una nota). Un <b>Pad</b> è uno dei 16 pulsanti quadrati che lo fa partire quando lo tocchi.</p>
          </div>
          <div class="gm-card">
            <h3>Bank (A, B, C, D)</h3>
            <p>Sono <b>4 cassetti</b> da 16 pad ciascuno (64 suoni totali). Il cassetto <b>A</b> ha già 16 suoni di fabbrica pronti; <b>B, C, D</b> sono liberi per i tuoi campionamenti.</p>
          </div>
          <div class="gm-card">
            <h3>BPM & Bars (Battute)</h3>
            <p><b>BPM</b> è la velocità del ritmo (80 = lento, 120 = dance, 160 = veloce). <b>Bars</b> è la lunghezza del giro: 1 bar = 16 step, 2 bar = 32 step.</p>
          </div>
          <div class="gm-card">
            <h3>Loop & Pattern (P1–P8)</h3>
            <p>Un <b>Loop</b> si ripete all'infinito. I <b>Pattern P1–P8</b> sono 8 ritmi diversi che puoi preparare e cambiare dal vivo senza fermare la musica.</p>
          </div>
          <div class="gm-card">
            <h3>Choke Group (C1 / C2)</h3>
            <p>"Soffoca" il suono precedente: se metti <b>C1</b> su più pad (es. piatti o fette di una canzone), appena ne tocchi uno si zittisce subito l'altro.</p>
          </div>
          <div class="gm-card">
            <h3>1-Shot vs Gate</h3>
            <p>Con <b>1-SHOT acceso</b> basta un tocco veloce e il suono va fino in fondo. Con <b>1-SHOT spento</b> il suono si ferma appena alzi il dito.</p>
          </div>
          <div class="gm-card">
            <h3>Attack (ATK) & Release (REL)</h3>
            <p><b>ATK</b> ammorbidisce l'inizio del suono (effetto sfumatura in entrata). <b>REL</b> controlla quanto dolcemente sfuma quando finisce.</p>
          </div>
          <div class="gm-card">
            <h3>Progetto (.json) vs Brano (.wav)</h3>
            <p>Il <b>Progetto (.json)</b> salva tutti i pad e i ritmi per modificarli ancora. Il <b>Brano (.wav)</b> è la canzone audio finita pronta da ascoltare o inviare.</p>
          </div>
        </div>
      </section>

      <!-- TAB 3: MAPPA DI OGNI TASTO -->
      <section class="gm-panel" data-gm-panel="buttons">
        <div class="gm-card accent-cyan">
          <h3>Barra in Alto</h3>
          <p><span class="gm-pill">SAMPLE</span> modifica suoni • <span class="gm-pill">SEQUENCE</span> registra ritmi • <span class="gm-pill">PERFORM</span> 8 effetti live • <span class="gm-pill">Progetto ▾</span> salva/carica/nuovo • <span class="gm-pill red">● REC BRANO</span> registra audio .wav • <span class="gm-pill red">■ STOP ALL</span> ferma tutto all'istante.</p>
        </div>

        <div class="gm-card accent-pink">
          <h3>Legenda Colori dei 16 Pad</h3>
          <ul class="gm-steps">
            <li><b>Scuro spento:</b> pad vuoto (tieni premuto 0,3s per registrare dal microfono).</li>
            <li><b>Bordo e lucina rosa:</b> pad pieno e pronto. La righina azzurra in basso mostra il volume.</li>
            <li><b>Bordo azzurro:</b> pad selezionato (quello che stai modificando).</li>
            <li><b>Tutto viola + LED bianco lampeggiante:</b> il suono sta suonando adesso.</li>
            <li><b>Tutto rosso:</b> sta registrando dal microfono.</li>
          </ul>
        </div>

        <div class="gm-card accent-violet">
          <h3>Gli 8 Effetti Live in PERFORM</h3>
          <div class="gm-grid-2">
            <p><b>LOWPASS:</b> chiude gli acuti, suono "sott'acqua".</p>
            <p><b>HIGHPASS:</b> toglie i bassi, effetto "radio/megafono".</p>
            <p><b>DELAY:</b> aggiunge l'eco a ripetizione.</p>
            <p><b>DRIVE:</b> distorsione calda e grintosa.</p>
            <p><b>REVERB:</b> effetto sala grande / stadio.</p>
            <p><b>CRUSH:</b> suono sporco Lo-Fi / videogioco retro.</p>
            <p><b>CHOP:</b> taglia il volume a mitragliatrice ritmica.</p>
            <p><b>FLANGE:</b> effetto spaziale "aereo che decolla".</p>
          </div>
        </div>
      </section>

      <!-- TAB 4: TRUCCHI & IPAD -->
      <section class="gm-panel" data-gm-panel="tips">
        <div class="gm-card accent-cyan">
          <h3>Come usarla su iPad come una vera App a schermo intero</h3>
          <ol class="gm-steps">
            <li>Apri il link di <b>GIRLONI'S SOUND</b> in <b>Safari</b> su iPad (in orizzontale).</li>
            <li>Tocca il tasto <b>Condividi</b> in alto (il quadrato con la freccia verso l'alto).</li>
            <li>Scegli <b>"Aggiungi alla schermata Home"</b> e conferma.</li>
            <li>D'ora in poi aprila dall'icona sulla Home: sparirà la barra di Safari e avrai tutto lo schermo libero con multi-touch su pad e fader!</li>
          </ol>
        </div>

        <div class="gm-card accent-orange">
          <h3>Risoluzione Problemi Rapida</h3>
          <ul class="gm-steps">
            <li><b>"Un suono o un loop non si ferma":</b> premi sempre <span class="gm-pill red">■ STOP ALL</span> in alto a destra. Ferma tutto all'istante.</li>
            <li><b>"Sento un click quando taglio un brano":</b> alza leggermente <span class="gm-pill">ATK</span> (10–20ms) e <span class="gm-pill">REL</span> (40–60ms) in <b>PAD CTRL</b>.</li>
            <li><b>"Ho paura di cancellare un pad mentre suono":</b> assicurati che <span class="gm-pill red">MIC REC</span> sia spento. Quando è spento, i pad pieni non possono mai essere sovrascritti per sbaglio.</li>
            <li><b>"Dove è finito PAD CTRL?":</b> per lasciare spazio grande su iPad, <b>PAD CTRL</b> appare automaticamente quando sei nella scheda <span class="gm-pill">SAMPLE</span> e si nasconde in <b>SEQUENCE</b> e <b>PERFORM</b>.</li>
          </ul>
        </div>

        <div class="gm-tip">
          <b>Consiglio d'oro:</b> prima di chiudere una bella sessione, fai sempre <span class="gm-pill">Progetto ▾</span> → <b>Salva Progetto (.json)</b>. Così hai una copia sicura sul tuo dispositivo e puoi spostare la stessa canzone tra PC e iPad!
        </div>
      </section>
    </div>
  `;

  function initManual() {
    // Inietta CSS del manuale
    const style = document.createElement("style");
    style.textContent = MANUAL_CSS;
    document.head.appendChild(style);

    // Crea l'overlay a schermo intero
    const overlay = document.createElement("div");
    overlay.id = "girloniManualOverlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = MANUAL_HTML;
    document.body.appendChild(overlay);

    const openManual = () => {
      overlay.classList.add("is-open");
    };

    const closeManual = () => {
      overlay.classList.remove("is-open");
    };

    // Sostituisce il listener del tasto "?" senza toccare app.js
    const oldHelpBtn = document.getElementById("helpBtn");
    if (oldHelpBtn && oldHelpBtn.parentNode) {
      const freshBtn = oldHelpBtn.cloneNode(true);
      oldHelpBtn.parentNode.replaceChild(freshBtn, oldHelpBtn);
      freshBtn.addEventListener("click", openManual);
    }

    // Nasconde definitivamente il vecchio popup se presente
    const oldModal = document.getElementById("helpModal");
    if (oldModal) oldModal.style.display = "none";

    // Chiusura
    overlay.querySelector("#gmCloseBtn").addEventListener("click", closeManual);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.classList.contains("is-open")) {
        closeManual();
      }
    });

    // Navigazione tra le 4 schede
    overlay.querySelector(".gm-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-gm-tab]");
      if (!btn) return;
      const target = btn.dataset.gmTab;
      overlay.querySelectorAll(".gm-tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      overlay.querySelectorAll(".gm-panel").forEach((p) => {
        p.classList.toggle("active", p.dataset.gmPanel === target);
      });
      overlay.querySelector(".gm-content").scrollTop = 0;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initManual);
  } else {
    initManual();
  }
})();
