# Quiz

Quizer for fagene om teknologi, IT og programmering. Laget med [reveal.js](https://revealjs.com/).
Publiseres på **https://hausnes.no/quiz/**.

Hver quiz er én mappe med en `quiz.yml`-fil. Motoren lager presentasjonen automatisk:
tittel → regler → rundene → **fasit for alt til slutt** → poengoversikt.

## Under quizen

| Tast | Hva skjer |
| --- | --- |
| `→` / `mellomrom` | Neste lysbilde (i fasiten: vis svaret) |
| `F` | Fullskjerm |
| `S` | Lærervisning – viser svaret i notatene på hvert spørsmål |
| `O` / `Esc` | Oversikt over alle lysbildene |
| `B` | Svart skjerm (pause) |

Ekstra visninger av samme quiz:

- `…/jul-2026/?svarark` – svarark til elevene, klart for utskrift
- `…/jul-2026/?fasit` – fasit på ett ark til deg som lærer

## Legge til et spørsmål

Åpne `quiz.yml` i quizmappa, kopier et spørsmål som ligner og endre det:

```yaml
      - tekst: HDMI
        svar: High-Definition Multimedia Interface
```

Spørsmålene nummereres automatisk, og poengene telles opp automatisk.

### Alle feltene i et spørsmål

| Felt | Hva det gjør |
| --- | --- |
| `tekst` | Spørsmålet. Kort tekst (som «HDMI») vises ekstra stort. |
| `sitat` | Et sitat, vist med anførselstegn. |
| `strofe` | En sangtekst, vist med noter. |
| `bilde` | Sti til et bilde, f.eks. `bilder/spill-01.svg`. |
| `effekt` | `silhuett`, `uskarp` eller `gratone`. Fjernes i fasiten. |
| `zoom` + `fokus` | Zoom inn på en del av bildet, f.eks. `zoom: 3` og `fokus: 20% 70%`. |
| `lys` | `true` gir hvit bakgrunn bak bildet (for mørke logoer). |
| `kode` | Programkode (bruk `kode: \|` og skriv koden på linjene under). |
| `alternativer` | Flervalg, f.eks. `[HTML, CSS, Python]`. Svaret kan være bokstaven (`C`). |
| `lyd` / `video` | Sti til en lyd- eller videofil. |
| `loop` | `true` gjør at videoen spilles av automatisk, uten lyd, i loop. |
| `svar` | Svaret. Flere deler gir ett poeng per del – se under. |
| `godta` | Andre svar som også gir poeng (vises i fasiten). |
| `forklaring` | Ekstra info som vises i fasiten. |
| `poeng` | Overstyr antall poeng (per del av svaret). |
| `bonus` | `true` gjør det til et bonusspørsmål. |
| `notat` | Bare synlig i lærervisningen (`S`). |

Svar i flere deler (f.eks. film, karakter og skuespiller):

```yaml
      - sitat: The same procedure as every year, James!
        svar:
          Film: Grevinnen og hovmesteren
          Karakter: Miss Sophie
          Skuespiller: May Warden
```

Se `_mal/quiz.yml` for et eksempel på hver spørsmålstype.

### Felt for runder og quizen

- Quiz: `tittel`, `undertittel`, `ikon`, `tema` (`standard` eller `jul`), `fag` (filter på forsiden),
  `beskrivelse`, `regler`, `fasit` (`enkel` = ett svar per lysbilde, `liste` = flere svar per lysbilde).
- Runde: `tittel`, `ikon`, `bilde`, `instruks`, `poeng`, `fasit`, `sporsmal`.

### Tips

- **Gi bildene nøytrale filnavn** (`spill-01.png`, ikke `minecraft.png`) – ellers kan elevene se svaret.
- Innrykk betyr noe i YAML. Bruk mellomrom, ikke tab.
- Har teksten et kolon (`:`) eller starter med et spesialtegn, setter du den i `"anførselstegn"`.
- Linjeskift i tekst: `"Første linje\nAndre linje"`.
- `**fet**`, `*kursiv*` og `` `kode` `` fungerer i alle tekster.
- Hvis noe er feil, viser siden hvilken linje i `quiz.yml` feilen er på. Ukjente feltnavn
  (skrivefeil) gir et lite ⚠-merke nede til venstre.

## Lage en ny quiz

1. Kopier mappa `_mal` og gi kopien et nytt navn, f.eks. `it2-nettverk`.
   Navnet blir adressen: `hausnes.no/quiz/it2-nettverk/`.
2. Skriv spørsmålene i `quiz.yml`, og legg bildene i `bilder/`.
3. Legg mappenavnet til i `quizer.yml`, så kommer quizen på forsiden.

## Spillquiz med skjermbilder, lyd og video

`spillquiz/` lages med et eget verktøy som henter fakta og skjermbilder fra IGDB og klipper lyd og video.
Se [verktoy/README.md](verktoy/README.md).

## Teste lokalt

Nettleseren kan ikke lese `quiz.yml` når du åpner en fil direkte fra disken. Start en liten webserver i stedet:

```sh
python3 -m http.server 8000
```

Åpne så http://localhost:8000/.

## Struktur

```
index.html        Forsiden med alle quizene
quizer.yml        Hvilke quizer som vises på forsiden
motor/            Felles motor (quiz.js, quiz.css) og reveal.js/js-yaml i vendor/
_mal/             Mal for nye quizer
jul-2026/         Én mappe per quiz: index.html + quiz.yml + bilder/
```

Utseendet ligger i `motor/quiz.css`. Et nytt tema lager du ved å kopiere `.tema-jul`-blokka.
reveal.js og js-yaml ligger lokalt i `motor/vendor/`, så quizen virker selv om et CDN er blokkert på skolenettet.
