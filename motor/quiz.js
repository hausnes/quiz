/* ==========================================================================
   Quizmotor
   Leser quiz.yml fra mappen siden ligger i og bygger en reveal.js-presentasjon:
     tittel → (regler) → runde 1 … runde N → fasit for alle runder → poengoversikt
   Andre visninger av samme quiz:
     ?svarark  – utskriftsvennlig svarark til elevene
     ?fasit    – utskriftsvennlig fasit til læreren
   Du skal ikke trenge å endre denne fila for å lage nye quizer.
   ========================================================================== */
(() => {
  'use strict';

  const MOTOR = new URL('.', document.currentScript.src).href;
  const params = new URLSearchParams(location.search);
  const advarsler = [];

  // ---------- Små hjelpere ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Enkel formatering i tekster: **fet**, *kursiv*, `kode` og linjeskift.
  const fmt = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
  const flertall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;

  const lastCss = href => new Promise((ok, feil) => {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
    l.onload = ok; l.onerror = () => feil(new Error(`Klarte ikke å laste ${href}`));
    document.head.append(l);
  });
  const lastJs = src => new Promise((ok, feil) => {
    const s = Object.assign(document.createElement('script'), { src });
    s.onload = ok; s.onerror = () => feil(new Error(`Klarte ikke å laste ${src}`));
    document.head.append(s);
  });

  // ---------- Les og kontroller quiz.yml ----------
  const RUNDE_FELT = ['tittel', 'ikon', 'bilde', 'instruks', 'poeng', 'sporsmal', 'fasit'];
  const SP_FELT = ['tekst', 'sitat', 'strofe', 'bilde', 'effekt', 'zoom', 'fokus', 'lys', 'bildetekst', 'kode',
    'alternativer', 'lyd', 'video', 'loop', 'svar', 'godta', 'forklaring', 'poeng', 'bonus', 'notat'];
  const ALIAS = { 'spørsmål': 'sporsmal', 'spørsmal': 'sporsmal', 'sporsmål': 'sporsmal', 'spm': 'sporsmal' };

  function vaskNokler(obj) {
    for (const [fra, til] of Object.entries(ALIAS)) {
      if (fra in obj && !(til in obj)) { obj[til] = obj[fra]; delete obj[fra]; }
    }
    return obj;
  }

  function svarDeler(svar) {
    if (svar === undefined || svar === null || svar === '') return [];
    if (Array.isArray(svar)) return svar.map(v => [null, v]);
    if (typeof svar === 'object') return Object.entries(svar);
    return [[null, svar]];
  }

  function normaliser(data) {
    if (!data || typeof data !== 'object') throw new Error('quiz.yml er tom, eller har ikke riktig oppbygning.');
    vaskNokler(data);
    if (!Array.isArray(data.runder) || !data.runder.length) {
      throw new Error('Fant ingen runder. quiz.yml må ha «runder:» med minst én runde under seg.');
    }
    data.fasit = data.fasit || 'enkel';
    data.runder = data.runder.map((r, i) => {
      vaskNokler(r);
      r.nr = i + 1;
      r.navn = `Runde ${r.nr}${r.tittel ? ` («${r.tittel}»)` : ''}`;
      r.poeng = r.poeng ?? 1;
      r.fasit = r.fasit || data.fasit;
      for (const k of Object.keys(r)) if (![...RUNDE_FELT, 'nr', 'navn'].includes(k)) advarsler.push(`${r.navn}: ukjent felt «${k}» (skrivefeil?)`);
      if (!Array.isArray(r.sporsmal) || !r.sporsmal.length) throw new Error(`${r.navn} mangler spørsmål. Legg dem i en liste under «sporsmal:».`);
      let teller = 0;
      r.sporsmal = r.sporsmal.map((s, j) => {
        if (typeof s !== 'object' || s === null) s = { tekst: s };
        vaskNokler(s);
        s.bonus = !!s.bonus;
        s.nr = s.bonus ? null : ++teller;
        s.ref = `${r.navn}, spørsmål ${j + 1}`;
        for (const k of Object.keys(s)) if (![...SP_FELT, 'nr', 'ref'].includes(k)) advarsler.push(`${s.ref}: ukjent felt «${k}» (skrivefeil?)`);
        if (!['tekst', 'sitat', 'strofe', 'bilde', 'kode', 'lyd', 'video'].some(k => s[k] !== undefined)) advarsler.push(`${s.ref}: har ikke noe innhold å vise (tekst, sitat, strofe, bilde, kode …)`);
        s.deler = svarDeler(s.svar);
        if (!s.deler.length) advarsler.push(`${s.ref}: mangler «svar:»`);
        s.poengPerDel = s.poeng ?? r.poeng;
        s.maks = s.deler.length * s.poengPerDel;
        if (s.alternativer && !Array.isArray(s.alternativer)) { advarsler.push(`${s.ref}: «alternativer» må være en liste`); s.alternativer = null; }
        return s;
      });
      r.antall = teller;
      r.maks = r.sporsmal.filter(s => !s.bonus).reduce((sum, s) => sum + s.maks, 0);
      r.bonusMaks = r.sporsmal.filter(s => s.bonus).reduce((sum, s) => sum + s.maks, 0);
      return r;
    });
    data.antall = data.runder.reduce((sum, r) => sum + r.antall, 0);
    data.maks = data.runder.reduce((sum, r) => sum + r.maks, 0);
    data.bonusMaks = data.runder.reduce((sum, r) => sum + r.bonusMaks, 0);
    return data;
  }

  // ---------- Byggeklosser for lysbilder ----------
  const ikonHtml = ikon => {
    if (!ikon) return '';
    return /\.(svg|png|jpe?g|gif|webp)$/i.test(ikon) ? `<div class="stort-ikon"><img src="${esc(ikon)}" alt=""></div>` : `<div class="stort-ikon">${esc(ikon)}</div>`;
  };

  function bildeHtml(s, { fasit = false } = {}) {
    if (!s.bilde) return '';
    const klasser = ['bilde'];
    if (s.lys) klasser.push('lys');
    let stil = '';
    if (!fasit) {
      if (s.effekt) {
        const effekt = String(s.effekt).toLowerCase();
        if (['silhuett', 'uskarp', 'gratone'].includes(effekt)) klasser.push(`effekt-${effekt}`);
        else advarsler.push(`${s.ref}: ukjent effekt «${s.effekt}» (bruk silhuett, uskarp eller gratone)`);
      }
      if (s.zoom) stil = ` style="transform: scale(${Number(s.zoom) || 1}); transform-origin: ${esc(s.fokus || '50% 50%')}"`;
    }
    const tekst = s.bildetekst ? `<div class="bildetekst">${fmt(s.bildetekst)}</div>` : '';
    return `<div class="${klasser.join(' ')}"><img src="${esc(s.bilde)}" alt="" data-kilde="${esc(s.bilde)}"${stil}></div>${tekst}`;
  }

  function innholdHtml(s, { fasit = false } = {}) {
    const deler = [];
    if (s.tekst !== undefined) {
      const t = String(s.tekst);
      deler.push(`<div class="tekst${t.length <= 14 && !t.includes('\n') ? ' kort' : ''}">${fmt(t)}</div>`);
    }
    if (!(fasit && s.__toKol)) deler.push(bildeHtml(s, { fasit }));
    if (s.sitat !== undefined) deler.push(`<blockquote class="sitat">${fmt(s.sitat)}</blockquote>`);
    if (s.strofe !== undefined) deler.push(`<blockquote class="strofe">${fmt(s.strofe)}</blockquote>`);
    if (s.kode !== undefined) deler.push(`<pre class="kode"><code>${esc(String(s.kode).replace(/\n$/, ''))}</code></pre>`);
    if (s.alternativer) {
      const riktige = new Set(s.deler.map(([, v]) => String(v).trim().toUpperCase()));
      deler.push(`<ol class="alternativer">${s.alternativer.map((a, i) => {
        const bokstav = String.fromCharCode(65 + i);
        const riktig = fasit && (riktige.has(bokstav) || riktige.has(String(a).trim().toUpperCase()));
        return `<li${riktig ? ' class="riktig"' : ''}><b>${bokstav}</b><span>${fmt(a)}</span></li>`;
      }).join('')}</ol>`);
    }
    // Lyd og video vises også i fasiten, så klassen kan «gjenoppleve» klippene når svaret kommer.
    if (s.lyd) deler.push(`<div class="lyd"><audio controls preload="${fasit ? 'metadata' : 'auto'}" src="${esc(s.lyd)}"></audio></div>`);
    if (!(fasit && s.__toKol)) deler.push(videoHtml(s, { fasit }));
    return deler.filter(Boolean).join('');
  }

  function videoHtml(s, { fasit = false } = {}) {
    if (!s.video) return '';
    // loop: true – spilles av automatisk, uten lyd og uten kontroller (reveal.js starter den når lysbildet vises).
    // I fasiten får løkkevideoene kontroller, så læreren kan skru på lyden eller spole.
    if (s.loop) return `<div class="video"><video data-autoplay muted loop playsinline${fasit ? ' controls' : ''} preload="${fasit ? 'metadata' : 'auto'}" src="${esc(s.video)}"></video></div>`;
    return `<div class="video"><video controls preload="metadata" src="${esc(s.video)}"></video></div>`;
  }

  const etiketter = s => s.deler.map(([k]) => k).filter(Boolean);

  function poengTekst(s) {
    const e = etiketter(s);
    if (e.length > 1) return `${e.join(' · ')} — ${flertall(s.poengPerDel, 'poeng', 'poeng')} for hver`;
    if (s.deler.length > 1) return `${s.deler.length} svar — ${flertall(s.poengPerDel, 'poeng', 'poeng')} for hvert`;
    return flertall(s.maks, 'poeng', 'poeng');
  }

  function svarHtml(s) {
    const deler = s.deler.map(([k, v]) => k
      ? `<div class="svar-del"><span class="etikett">${esc(k)}</span>${fmt(v)}</div>`
      : `<div class="svar-del uten-etikett">${fmt(v)}</div>`).join('');
    const godta = s.godta ? `<div class="godta">Godtar også: ${[].concat(s.godta).map(fmt).join(' · ')}</div>` : '';
    return `<div class="svar">${deler}${godta}</div>`;
  }

  const svarTekst = s => s.deler.map(([k, v]) => (k ? `${k}: ${v}` : String(v))).join(' | ');
  const nrTekst = s => (s.bonus ? 'Bonus' : `${s.nr}`);

  // ---------- Lysbilder ----------
  function tittelSlide(q) {
    const runder = flertall(q.runder.length, 'runde', 'runder');
    return `<section class="tittel" data-state="tittel"><div class="ramme">
      ${ikonHtml(q.ikon)}
      <h1>${fmt(q.tittel || 'Quiz')}</h1>
      ${q.undertittel ? `<p class="undertittel">${fmt(q.undertittel)}</p>` : ''}
      <div class="meta"><span class="brikke">${runder}</span><span class="brikke">${flertall(q.antall, 'spørsmål', 'spørsmål')}</span><span class="brikke">Fasit til slutt</span></div>
    </div></section>`;
  }

  function reglerSlide(q) {
    if (!q.regler) return '';
    const liste = [].concat(q.regler).map(r => `<li>${fmt(r)}</li>`).join('');
    return `<section class="skille"><div class="ramme"><h2>Slik gjør vi det</h2><ul class="regler">${liste}</ul></div></section>`;
  }

  function rundeSlide(r) {
    const bonus = r.bonusMaks ? ` (+${r.bonusMaks} bonus)` : '';
    return `<section class="runde-intro" data-state="runde"><div class="ramme">
      <div class="runde-nr">Runde ${r.nr}</div>
      ${r.bilde ? `<div class="bilde"><img src="${esc(r.bilde)}" alt=""></div>` : ikonHtml(r.ikon)}
      <h2>${fmt(r.tittel || `Runde ${r.nr}`)}</h2>
      ${r.instruks ? `<p class="instruks">${fmt(r.instruks)}</p>` : ''}
      <div class="meta"><span class="brikke">${flertall(r.antall, 'spørsmål', 'spørsmål')}</span><span class="brikke">Maks ${r.maks} poeng${bonus}</span></div>
    </div></section>`;
  }

  function sporsmalSlide(r, s) {
    const nr = s.bonus ? '<span class="sp-nr bonus">Bonus</span>' : `<span class="sp-nr">${s.nr} / ${r.antall}</span>`;
    const notat = `Svar: ${svarTekst(s)}${s.forklaring ? `\n${s.forklaring}` : ''}${s.notat ? `\n${s.notat}` : ''}`;
    const medTekst = s.bilde && (s.tekst !== undefined || s.sitat !== undefined || s.alternativer);
    return `<section class="sporsmal">
      <header class="sp-topp"><span>Runde ${r.nr} · ${esc(r.tittel || '')}</span>${nr}</header>
      <div class="ramme"><div class="sp-innhold${medTekst ? ' med-tekst' : ''}">${innholdHtml(s)}</div></div>
      <footer class="sp-bunn">${r.instruks ? `${fmt(r.instruks)} · ` : ''}${poengTekst(s)}</footer>
      <aside class="notes">${esc(notat)}</aside>
    </section>`;
  }

  function fasitSlides(r) {
    const intro = `<section class="runde-intro" data-state="fasit"><div class="ramme">
      <div class="runde-nr">Fasit · Runde ${r.nr}</div>${ikonHtml(r.ikon)}<h2>${fmt(r.tittel || `Runde ${r.nr}`)}</h2>
      <div class="meta"><span class="brikke">Maks ${r.maks} poeng</span></div></div></section>`;

    if (r.fasit === 'liste') {
      const biter = [];
      for (let i = 0; i < r.sporsmal.length; i += 8) biter.push(r.sporsmal.slice(i, i + 8));
      return intro + biter.map(bit => `<section class="fasit"><div class="ramme">
        <ol class="fasit-liste">${bit.map(s => `<li value="${s.nr ?? ''}"><span class="sp-ref">${s.bonus ? 'Bonus: ' : ''}${fmt(kortSporsmal(s))} → </span><strong>${fmt(svarTekst(s))}</strong></li>`).join('')}</ol>
      </div></section>`).join('');
    }

    return intro + r.sporsmal.map(s => {
      const topp = `<header class="sp-topp"><span>Fasit · Runde ${r.nr} · ${esc(r.tittel || '')}</span><span class="sp-nr${s.bonus ? ' bonus' : ''}">${s.bonus ? 'Bonus' : `${s.nr} / ${r.antall}`}</span></header>`;
      const forklaring = s.forklaring ? `<div class="forklaring fragment">${fmt(s.forklaring)}</div>` : '';
      // Bilde eller video til venstre og svaret til høyre, så alt får plass på ett lysbilde.
      const toKol = (s.bilde || s.video) && (s.deler.length > 1 || s.tekst || s.sitat || s.forklaring);
      if (toKol) {
        const kopi = { ...s, __toKol: true };
        return `<section class="fasit">${topp}<div class="ramme"><div class="fasit-to-kol">
          ${s.bilde ? bildeHtml(s, { fasit: true }) : videoHtml(s, { fasit: true })}
          <div class="sp-innhold">${innholdHtml(kopi, { fasit: true })}<div class="fragment">${svarHtml(s)}</div>${forklaring}</div>
        </div></div></section>`;
      }
      return `<section class="fasit">${topp}<div class="ramme"><div class="sp-innhold">
        ${innholdHtml(s, { fasit: true })}<div class="fragment">${svarHtml(s)}</div>${forklaring}
      </div></div></section>`;
    }).join('');
  }

  function kortSporsmal(s) {
    if (s.tekst !== undefined) return String(s.tekst).split('\n')[0];
    if (s.sitat !== undefined) return `«${String(s.sitat).slice(0, 50)}${String(s.sitat).length > 50 ? '…' : ''}»`;
    if (s.strofe !== undefined) return `«${String(s.strofe).slice(0, 50)}${String(s.strofe).length > 50 ? '…' : ''}»`;
    if (s.bilde) return 'Bilde';
    return '';
  }

  function sluttSlide(q) {
    const rader = q.runder.map(r => `<tr><td>Runde ${r.nr}: ${esc(r.tittel || '')}</td><td>${r.maks}${r.bonusMaks ? ` + ${r.bonusMaks}` : ''}</td></tr>`).join('');
    return `<section class="slutt" data-state="slutt"><div class="ramme">
      <div class="stort-ikon">🏆</div><h2>Tell opp poengene!</h2>
      <table class="poengtabell">${rader}<tr class="sum"><td>Totalt</td><td>${q.maks}${q.bonusMaks ? ` + ${q.bonusMaks} bonus` : ''}</td></tr></table>
    </div></section>`;
  }

  function byggPresentasjon(q) {
    const deler = [tittelSlide(q), reglerSlide(q)];
    for (const r of q.runder) deler.push(rundeSlide(r), ...r.sporsmal.map(s => sporsmalSlide(r, s)));
    deler.push(`<section class="skille" data-state="skille"><div class="ramme">
      <div class="stort-ikon">${q.tema === 'jul' ? '🎁' : '✅'}</div><h1>Fasit</h1>
      <p class="undertittel">Bytt ark med en annen gruppe – nå skal det rettes!</p></div></section>`);
    for (const r of q.runder) deler.push(fasitSlides(r));
    deler.push(sluttSlide(q));
    return `<div class="reveal"><div class="slides">${deler.join('')}</div></div>`;
  }

  // ---------- Svarark og fasit for utskrift ----------
  function byggArk(q, medSvar) {
    const runder = q.runder.map(r => {
      // Egne kolonner (f.eks. Film | Skuespiller | Karakter) bare når alle spørsmålene i runden har dem.
      const e = r.sporsmal.every(s => etiketter(s).length) ? [...new Set(r.sporsmal.flatMap(etiketter))] : [];
      const kolonner = e.length ? e : [''];
      const hode = `<tr><th>Nr</th>${kolonner.map(k => `<th>${esc(k)}</th>`).join('')}<th>Poeng</th></tr>`;
      const rader = r.sporsmal.map(s => {
        const celler = medSvar
          ? (e.length
            ? kolonner.map(k => `<td>${fmt(s.deler.find(([kk]) => kk === k)?.[1] ?? '')}</td>`).join('')
            : `<td><span class="ref">${fmt(kortSporsmal(s))} → </span><strong>${fmt(svarTekst(s))}</strong>${s.godta ? ` <span class="ref">(godtar også: ${[].concat(s.godta).map(fmt).join(', ')})</span>` : ''}</td>`)
          : kolonner.map(() => '<td></td>').join('');
        return `<tr><td class="nr">${nrTekst(s)}</td>${celler}<td class="poeng">${medSvar ? s.maks : `&nbsp;/${s.maks}`}</td></tr>`;
      }).join('');
      return `<h2>Runde ${r.nr}: ${fmt(r.tittel || '')}</h2>
        ${r.instruks ? `<p class="instruks-ark">${fmt(r.instruks)}</p>` : ''}
        <table class="${medSvar ? 'fasit-ark' : ''}">${hode}${rader}</table>`;
    }).join('');
    return `<div class="verktoy"><button onclick="print()">🖨 Skriv ut</button><a href="./">← Til presentasjonen</a></div>
      <main>
        <h1>${fmt(q.tittel || 'Quiz')}${medSvar ? ' – fasit' : ''}</h1>
        ${medSvar ? '' : '<div class="navnelinje"><span>Lag / navn:</span><span>Klasse:</span></div>'}
        ${runder}
        <p class="totalt">Totalt: ${medSvar ? '' : '______ / '}${q.maks} poeng${q.bonusMaks ? ` (+ ${q.bonusMaks} bonus)` : ''}</p>
      </main>`;
  }

  // ---------- Snø (kun tema: jul) ----------
  function startSno() {
    const c = Object.assign(document.createElement('canvas'), { id: 'sno' });
    document.body.prepend(c);
    const ctx = c.getContext('2d');
    let fnugg = [];
    const tilpass = () => {
      c.width = innerWidth; c.height = innerHeight;
      fnugg = Array.from({ length: Math.round(innerWidth / 12) }, () => ({
        x: Math.random() * c.width, y: Math.random() * c.height, r: Math.random() * 2.4 + .6,
        v: Math.random() * .6 + .25, d: Math.random() * Math.PI * 2,
      }));
    };
    tilpass(); addEventListener('resize', tilpass);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    (function tegn() {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (const f of fnugg) {
        f.y += f.v; f.d += .01; f.x += Math.sin(f.d) * .3;
        if (f.y > c.height) { f.y = -5; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(tegn);
    })();
  }

  function visAdvarsler() {
    if (!advarsler.length) return;
    advarsler.forEach(a => console.warn('[quiz]', a));
    const d = document.createElement('details');
    d.id = 'advarsler';
    d.innerHTML = `<summary>⚠ ${flertall(advarsler.length, 'advarsel', 'advarsler')} i quiz.yml</summary><ul>${advarsler.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`;
    document.body.append(d);
  }

  function visFeil(feil) {
    document.body.className = 'feilmelding';
    let hjelp = '';
    if (location.protocol === 'file:') {
      hjelp = `<p>Det ser ut som du har åpnet fila direkte fra disken. Nettlesere tillater ikke at siden leser quiz.yml da.
        Start en liten webserver i quiz-mappen i stedet:</p><pre>python3 -m http.server 8000</pre><p>… og åpne <a href="http://localhost:8000/">http://localhost:8000/</a>.</p>`;
    }
    const linje = feil.mark ? `<p>Feilen er i <strong>quiz.yml, linje ${feil.mark.line + 1}</strong>. Sjekk innrykk, kolon og anførselstegn.</p>` : '';
    document.body.innerHTML = `<div class="feilside"><h1>Quizen kunne ikke vises</h1>${linje}<pre>${esc(feil.message)}</pre>${hjelp}</div>`;
  }

  // ---------- Oppstart ----------
  async function start() {
    try {
      await Promise.all([lastCss(MOTOR + 'vendor/reveal.css'), lastCss(MOTOR + 'quiz.css'), lastJs(MOTOR + 'vendor/js-yaml.min.js')]);
      const svar = await fetch('quiz.yml', { cache: 'no-cache' });
      if (!svar.ok) throw new Error(`Fant ikke quiz.yml i denne mappen (HTTP ${svar.status}).`);
      const q = normaliser(jsyaml.load(await svar.text()));

      document.title = q.tittel || 'Quiz';
      document.documentElement.lang = q.sprak || 'no';
      document.body.classList.add(`tema-${q.tema || 'standard'}`);
      if (q.tema === 'jul') {
        lastCss('https://fonts.googleapis.com/css2?family=Mountains+of+Christmas:wght@700&family=Space+Grotesk:wght@500;700&display=swap').catch(() => {});
      } else {
        lastCss('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=JetBrains+Mono&display=swap').catch(() => {});
      }

      if (params.has('svarark') || params.has('fasit')) {
        document.body.classList.add('ark');
        document.body.innerHTML = byggArk(q, params.has('fasit'));
        visAdvarsler();
        return;
      }

      document.body.innerHTML = byggPresentasjon(q);
      if (q.tema === 'jul') startSno();
      document.querySelectorAll('.reveal img[data-kilde]').forEach(img => {
        img.addEventListener('error', () => {
          advarsler.push(`Fant ikke bildet «${img.dataset.kilde}»`);
          img.parentElement.outerHTML = `<div class="mangler">Mangler bilde: ${esc(img.dataset.kilde)}</div>`;
        }, { once: true });
      });

      await Promise.all([lastJs(MOTOR + 'vendor/reveal.js'), lastJs(MOTOR + 'vendor/notes.js')]);
      await Reveal.initialize({
        hash: true,
        width: 1280, height: 720, margin: 0.02,
        center: false,
        slideNumber: 'c/t',
        transition: 'slide',
        backgroundTransition: 'fade',
        plugins: [RevealNotes],
      });
      // Stopp lyd/video når man blar videre.
      Reveal.on('slidechanged', e => e.previousSlide?.querySelectorAll('audio, video').forEach(m => m.pause()));
      setTimeout(visAdvarsler, 1500);
    } catch (feil) {
      console.error(feil);
      visFeil(feil);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
