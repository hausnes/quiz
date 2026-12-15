# Verktøy for spillquizer

`spillquiz.mjs` lager en spillquiz fra en kort liste med spill (`spill.yml`):

- henter **navn, utgivelsesår, utvikler og utgiver** fra [IGDB](https://www.igdb.com)
- laster ned **skjermbilder** fra IGDB
- klipper **lyd** (mp3) og **videoklipp** (mp4 uten lyd, går i loop) fra YouTube
- skriver `quiz.yml` og `KILDER.md`

Krever Node (ingen `npm install`), og `yt-dlp` og `ffmpeg` for lyd og video (`brew install yt-dlp ffmpeg`).

## Første gang: IGDB-nøkler

IGDB eies av Twitch og er gratis å bruke.

1. Slå på tofaktorinnlogging på Twitch-kontoen (kreves for utviklerkonsollen).
2. Gå til <https://dev.twitch.tv/console/apps> og trykk **Register Your Application**.
   - Name: f.eks. `spillquiz-hausnes` (må være unikt)
   - OAuth Redirect URLs: `https://localhost` (brukes ikke av verktøyet, men feltet må fylles ut)
   - Category: `Application Integration`
   - Client Type: `Confidential`
3. Trykk **Manage** på appen. Kopier **Client ID**, og trykk **New Secret** for å få en hemmelighet.
4. Lag fila `.igdb.env` i rotmappa til repoet (den ligger i `.gitignore`, så den blir ikke publisert):

   ```
   IGDB_CLIENT_ID=abc123...
   IGDB_CLIENT_SECRET=xyz789...
   ```

## Arbeidsflyten

```sh
node verktoy/spillquiz.mjs sok "Doom"          # finn riktig spill og id
node verktoy/spillquiz.mjs bilder 7351         # se alle skjermbildene til spillet
node verktoy/spillquiz.mjs bygg spillquiz      # lag quiz.yml fra spillquiz/spill.yml
```

1. Skriv spillene i `<quizmappe>/spill.yml` (se kommentarene øverst i fila).
2. Kjør `bygg`. Den skriver hvilket spill den fant for hvert navn – sjekk at treffene er riktige.
3. Se gjennom quizen i nettleseren (`python3 -m http.server 8000`) og trykk `S` for lærervisningen.
   Der står IGDB-lenken, utvikler og utgiver for hvert spørsmål.
4. Juster i `spill.yml` (annet skjermbilde, annen starttid, `år:`/`selskap:` …) og kjør `bygg` på nytt.
   Bare bilder og klipp som er endret, lastes ned på nytt.

**Rediger aldri `quiz.yml` direkte** i en spillquiz – den skrives over hver gang. Felt som `zoom`,
`effekt` og `forklaring` legger du i `spill.yml`, så blir de med over.

## Tips

- Skjermbilder med spillnavnet eller logoen synlig avslører svaret – velg et annet nummer, eller bruk `zoom`.
- IGDB sitt år er første utgivelse i verden (ofte Japan). Bruk `år:` hvis du mener noe annet, f.eks. en bestemt versjon.
- IGDB tar med alle utgivere, også de som ga ut spillet i andre land eller på andre plattformer.
  Bruk `selskap:` for å korte ned listen, og `godta_selskap:` for gamle navn (f.eks. Square → Square Enix).
- `ytsearch1:` tar første treff på YouTube. Hør og se gjennom alle klippene – og bytt til en fast lenke hvis treffet er dårlig.
- MobyGames har også et gratis API for ikke-kommersiell bruk, og er ofte bedre på gamle og obskure spill.
  Fra MobyGames kan du foreløpig bare bruke et bilde via `bildeurl:`.
