#!/usr/bin/env node
// =====================================================================
//  Verktøy for spillquizer: henter fakta og skjermbilder fra IGDB,
//  og klipper lyd/video fra YouTube med yt-dlp + ffmpeg.
//
//  Bruk (fra rotmappa i repoet):
//    node verktoy/spillquiz.mjs sok "Hollow Knight"      – finn spill og IGDB-id
//    node verktoy/spillquiz.mjs bilder 1234              – lenker til alle skjermbildene til et spill
//    node verktoy/spillquiz.mjs bygg spill-2027          – lager quiz.yml fra spill-2027/spill.yml
//
//  Krever en fil «.igdb.env» i rotmappa (ligger i .gitignore):
//    IGDB_CLIENT_ID=...
//    IGDB_CLIENT_SECRET=...
//  Se verktoy/README.md for hvordan du får disse.
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const yaml = createRequire(import.meta.url)(path.join(ROT, 'motor/vendor/js-yaml.min.js'));

// ---------- IGDB ----------
function lesNokler() {
  const fil = path.join(ROT, '.igdb.env');
  const env = { ...process.env };
  if (fs.existsSync(fil)) {
    for (const linje of fs.readFileSync(fil, 'utf8').split('\n')) {
      const m = linje.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  if (!env.IGDB_CLIENT_ID || !env.IGDB_CLIENT_SECRET) {
    feil('Fant ikke IGDB_CLIENT_ID og IGDB_CLIENT_SECRET. Lag fila .igdb.env i rotmappa (se verktoy/README.md).');
  }
  return env;
}

let token;
async function igdb(endepunkt, sporring) {
  const env = lesNokler();
  if (!token) {
    const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(env.IGDB_CLIENT_ID)}&client_secret=${encodeURIComponent(env.IGDB_CLIENT_SECRET)}&grant_type=client_credentials`;
    const svar = await fetch(url, { method: 'POST' });
    if (!svar.ok) feil(`Innlogging mot Twitch feilet (${svar.status}). Sjekk nøklene i .igdb.env.`);
    token = (await svar.json()).access_token;
  }
  for (let forsok = 0; forsok < 3; forsok++) {
    const svar = await fetch(`https://api.igdb.com/v4/${endepunkt}`, {
      method: 'POST',
      headers: { 'Client-ID': env.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, Accept: 'application/json' },
      body: sporring,
    });
    if (svar.status === 429) { await vent(1000); continue; }
    if (!svar.ok) feil(`IGDB svarte ${svar.status}: ${await svar.text()}`);
    await vent(300); // IGDB tillater 4 kall i sekundet
    return svar.json();
  }
  feil('IGDB: for mange forespørsler. Prøv igjen om litt.');
}

const FELT = 'fields name, first_release_date, total_rating_count, platforms.abbreviation, '
  + 'involved_companies.company.name, involved_companies.developer, involved_companies.publisher, '
  + 'screenshots.image_id, videos.video_id, videos.name, url;';

const sok = navn => igdb('games', `search "${navn.replace(/"/g, '\\"')}"; ${FELT} limit 50;`);
const hentSpill = async id => (await igdb('games', `${FELT} where id = ${Number(id)};`))[0];

const ar = s => s.first_release_date ? new Date(s.first_release_date * 1000).getUTCFullYear() : null;
const selskaper = (s, rolle) => [...new Set((s.involved_companies || []).filter(c => c[rolle]).map(c => c.company?.name).filter(Boolean))];

// Beste treff: eksakt navn først, deretter det mest populære.
function besteTreff(treff, navn) {
  const n = navn.toLowerCase();
  return [...treff].sort((a, b) =>
    (b.name.toLowerCase() === n) - (a.name.toLowerCase() === n)
    || (b.total_rating_count || 0) - (a.total_rating_count || 0))[0];
}

// ---------- Kommandoer ----------
async function kommandoSok(navn) {
  const treff = await sok(navn);
  if (!treff.length) return console.log('Ingen treff.');
  treff.sort((a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0));
  for (const s of treff.slice(0, 8)) {
    console.log(`\n${s.name}  (id ${s.id}, ${ar(s) ?? 'ukjent år'})`);
    console.log(`  Plattformer: ${(s.platforms || []).map(p => p.abbreviation).filter(Boolean).join(', ') || '–'}`);
    console.log(`  Utvikler:    ${selskaper(s, 'developer').join(', ') || '–'}`);
    console.log(`  Utgiver:     ${selskaper(s, 'publisher').join(', ') || '–'}`);
    console.log(`  ${s.screenshots?.length || 0} skjermbilder · ${s.videos?.length || 0} videoer · ${s.url}`);
  }
}

async function kommandoBilder(id) {
  const s = await hentSpill(id);
  if (!s) feil(`Fant ikke spill med id ${id}.`);
  console.log(`${s.name} – åpne lenkene og velg et nummer til «skjermbilde:» i spill.yml\n`);
  (s.screenshots || []).forEach((b, i) => console.log(`  ${i + 1}: https://images.igdb.com/igdb/image/upload/t_1080p/${b.image_id}.jpg`));
  if (s.videos?.length) {
    console.log('\nVideoer:');
    s.videos.forEach(v => console.log(`  https://www.youtube.com/watch?v=${v.video_id}  (${v.name || ''})`));
  }
}

// Felt i spill.yml som styrer verktøyet. Alle andre felt (zoom, effekt, forklaring …) går rett til quiz.yml.
const VERKTOYFELT = ['spill', 'navn', 'igdb', 'skjermbilde', 'bildeurl', 'youtube', 'start', 'lengde', 'ar', 'år', 'selskap', 'godta_selskap', 'hint'];

async function kommandoBygg(mappe) {
  const dir = path.resolve(ROT, mappe);
  const kildefil = path.join(dir, 'spill.yml');
  if (!fs.existsSync(kildefil)) feil(`Fant ikke ${path.relative(ROT, kildefil)}.`);
  let kilde;
  try {
    kilde = yaml.load(fs.readFileSync(kildefil, 'utf8'));
  } catch (e) {
    feil(`Feil i spill.yml, linje ${(e.mark?.line ?? 0) + 1}: ${e.reason || e.message}\n  Tips: navn med kolon (:) må stå i "anførselstegn".`);
  }
  const bufferfil = path.join(dir, 'igdb-data.json');
  const buffer = fs.existsSync(bufferfil) ? JSON.parse(fs.readFileSync(bufferfil, 'utf8')) : {};
  signaturer = buffer._media ||= {};
  fs.mkdirSync(path.join(dir, 'bilder'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });

  const kilder = [];
  const brukt = new Set(['_media']);
  const quiz = { ...kilde.quiz, runder: [] };
  const teller = { bilde: 0, lyd: 0, klipp: 0 };

  for (const runde of kilde.runder) {
    const { type, sporsmal, ...rundefelt } = runde;
    const ut = { ...rundefelt, sporsmal: [] };
    for (const sp of sporsmal) {
      const navn = sp.spill;
      process.stdout.write(`• ${navn} … `);

      // 1. Fakta fra IGDB (lagres i igdb-data.json så vi slipper å spørre på nytt).
      const nokkel = sp.igdb ? `id:${sp.igdb}` : `navn:${navn}`;
      brukt.add(nokkel);
      let info = buffer[nokkel];
      if (!info) {
        const s = sp.igdb ? await hentSpill(sp.igdb) : besteTreff(await sok(navn), navn);
        if (!s) feil(`Fant ikke «${navn}» på IGDB. Bruk «node verktoy/spillquiz.mjs sok "${navn}"» og legg inn igdb: <id>.`);
        info = buffer[nokkel] = {
          id: s.id, navn: s.name, ar: ar(s), url: s.url,
          utvikler: selskaper(s, 'developer'), utgiver: selskaper(s, 'publisher'),
          skjermbilder: (s.screenshots || []).map(b => b.image_id),
          videoer: (s.videos || []).map(v => v.video_id),
        };
      }

      fs.writeFileSync(bufferfil, JSON.stringify(buffer, null, 2) + '\n');

      // 2. Media.
      const q = {};
      if (type === 'bilde') {
        const nr = String(++teller.bilde).padStart(2, '0');
        const fil = `bilder/spill-${nr}.jpg`;
        const valgt = sp.skjermbilde ?? 1;
        const url = sp.bildeurl || (info.skjermbilder[valgt - 1] && `https://images.igdb.com/igdb/image/upload/t_1080p/${info.skjermbilder[valgt - 1]}.jpg`);
        if (!url) feil(`«${navn}» har ikke skjermbilde nr. ${valgt} på IGDB (har ${info.skjermbilder.length}).`);
        await lastNedBilde(url, path.join(dir, fil), `${nokkel}|${url}`);
        q.bilde = fil;
        kilder.push([fil, sp.bildeurl ? url : `IGDB: ${info.navn}, skjermbilde ${valgt} (${url})`]);
      } else if (type === 'lyd' || type === 'video') {
        const lyd = type === 'lyd';
        const nr = String(++teller[lyd ? 'lyd' : 'klipp']).padStart(2, '0');
        const fil = `media/${lyd ? 'lyd' : 'klipp'}-${nr}.${lyd ? 'mp3' : 'mp4'}`;
        const yt = sp.youtube || (info.videoer[0] && `https://www.youtube.com/watch?v=${info.videoer[0]}`);
        if (!yt) feil(`«${navn}» mangler youtube: (og IGDB har ingen video).`);
        const kildeUrl = /^ytsearch/.test(yt) || /^https?:/.test(yt) ? yt : `https://www.youtube.com/watch?v=${yt}`;
        const start = sp.start ?? 0;
        const lengde = sp.lengde ?? (lyd ? 12 : 6);
        await klipp(kildeUrl, path.join(dir, fil), { start, lengde, lyd, signatur: `${kildeUrl}|${start}|${lengde}` });
        fs.writeFileSync(bufferfil, JSON.stringify(buffer, null, 2) + '\n');
        q[lyd ? 'lyd' : 'video'] = fil;
        if (!lyd) q.loop = true;
        kilder.push([fil, `${kildeUrl} (fra ${start} s, ${lengde} s)`]);
      }
      if (sp.hint) q.tekst = sp.hint;

      // 3. Svar: spill, år ±2 og selskap.
      const aar = sp.år ?? sp.ar ?? info.ar;
      const selskap = sp.selskap ? [].concat(sp.selskap) : [...new Set([...info.utvikler, ...info.utgiver])];
      q.svar = {
        Spill: sp.navn || info.navn,
        År: aar ? `${aar} (godtar ${aar - 2}–${aar + 2})` : '???',
        Selskap: selskap.join(' / ') || '???',
      };
      if (sp.godta_selskap) q.godta = [].concat(sp.godta_selskap);
      for (const [k, v] of Object.entries(sp)) if (!VERKTOYFELT.includes(k)) q[k] = v;
      const notat = `IGDB: ${info.url} · Utvikler: ${info.utvikler.join(', ') || '–'} · Utgiver: ${info.utgiver.join(', ') || '–'}`;
      q.notat = q.notat ? `${q.notat}\n${notat}` : notat;

      ut.sporsmal.push(q);
      console.log(`${info.navn} (${aar ?? '?'}) – ${selskap.join(' / ') || '???'}`);
    }
    quiz.runder.push(ut);
  }

  for (const k of Object.keys(buffer)) if (!brukt.has(k)) delete buffer[k];
  fs.writeFileSync(bufferfil, JSON.stringify(buffer, null, 2) + '\n');
  const topp = `# =====================================================================\n`
    + `#  LAGET AUTOMATISK fra spill.yml – ikke rediger denne fila direkte!\n`
    + `#  Endre spill.yml og kjør:  node verktoy/spillquiz.mjs bygg ${mappe}\n`
    + `# =====================================================================\n\n`;
  fs.writeFileSync(path.join(dir, 'quiz.yml'), topp + yaml.dump(quiz, { lineWidth: 120, noRefs: true }));
  fs.writeFileSync(path.join(dir, 'KILDER.md'),
    `# Kilder for ${mappe}\n\nLaget automatisk av verktoy/spillquiz.mjs. Skjermbilder, musikk og videoklipp tilhører sine rettighetshavere `
    + `og brukes i korte utdrag i en quiz i undervisningen.\n\n| Fil | Kilde |\n| --- | --- |\n`
    + kilder.map(([f, k]) => `| ${f} | ${k.replace(/\|/g, '\\|')} |`).join('\n') + '\n');
  console.log(`\nFerdig! Skrev ${path.relative(ROT, path.join(dir, 'quiz.yml'))} og KILDER.md.`);
}

// ---------- Nedlasting ----------
// Hvor hver mediefil kom fra lagres i igdb-data.json, så vi bare laster ned på nytt når noe er endret.
let signaturer = {};
const erOppdatert = (fil, signatur) => fs.existsSync(fil) && signaturer[path.basename(fil)] === signatur;
const lagreSignatur = (fil, signatur) => { signaturer[path.basename(fil)] = signatur; };

async function lastNedBilde(url, fil, signatur) {
  if (erOppdatert(fil, signatur)) return;
  const svar = await fetch(url);
  if (!svar.ok) feil(`Kunne ikke laste ned ${url} (${svar.status}).`);
  fs.writeFileSync(fil, Buffer.from(await svar.arrayBuffer()));
  lagreSignatur(fil, signatur);
}

async function klipp(url, fil, { start, lengde, lyd, signatur }) {
  if (erOppdatert(fil, signatur)) return;
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'spillquiz-'));
  try {
    const slutt = start + lengde + 1;
    kjor('yt-dlp', ['--quiet', '--no-warnings', '--no-playlist',
      '-f', lyd ? 'bestaudio/best' : 'bv*[height<=720][ext=mp4]/bv*[height<=720]/best[height<=720]',
      '--download-sections', `*${start}-${slutt}`, '--force-keyframes-at-cuts',
      '-o', path.join(tmp, 'kilde.%(ext)s'), url]);
    const kildefil = path.join(tmp, fs.readdirSync(tmp).find(f => f.startsWith('kilde.')));
    const args = ['-y', '-loglevel', 'error', '-i', kildefil, '-t', String(lengde)];
    if (lyd) {
      args.push('-vn', '-af', `afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, lengde - 1)}:d=1,loudnorm`, '-c:a', 'libmp3lame', '-q:a', '3');
    } else {
      args.push('-an', '-vf', 'scale=-2:min(720\\,ih)', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
    }
    kjor('ffmpeg', [...args, fil]);
    lagreSignatur(fil, signatur);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function kjor(program, args) {
  try {
    execFileSync(program, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  } catch {
    feil(`${program} feilet. Kommando: ${program} ${args.join(' ')}`);
  }
}

// ---------- Diverse ----------
const vent = ms => new Promise(r => setTimeout(r, ms));
function feil(melding) {
  console.error(`\n✖ ${melding}`);
  process.exit(1);
}

const [kommando, arg] = process.argv.slice(2);
if (kommando === 'sok' && arg) await kommandoSok(arg);
else if (kommando === 'bilder' && arg) await kommandoBilder(arg);
else if (kommando === 'bygg' && arg) await kommandoBygg(arg);
else {
  console.log(`Bruk:
  node verktoy/spillquiz.mjs sok "Hollow Knight"   Finn spill og IGDB-id
  node verktoy/spillquiz.mjs bilder <igdb-id>      Lenker til skjermbildene og videoene til et spill
  node verktoy/spillquiz.mjs bygg <quizmappe>      Lag quiz.yml fra <quizmappe>/spill.yml`);
}
