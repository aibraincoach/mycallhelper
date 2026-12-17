# French and Spanish (#14)

Every fixed on-screen string in [the build packet](../../docs/build-packet.md), in English, Canadian French and Spanish, and proof that the listening screen still fits at every text size.

| File | What it is |
|---|---|
| [strings.mjs](strings.mjs) | **The source.** 151 strings with an id, the packet section, the zone (how much room it has), and EN/FR/ES. The app can import it as its message catalogue. |
| [translations.md](translations.md) | The same strings as tables for review, with the length of each translation against English and a ⚠ where a space-limited string runs over 20% longer. Generated: `node design/tools/build-translations.mjs`. |
| [../mockups/fr/](../mockups/fr/) and [../mockups/es/](../mockups/es/) | The four listening-screen mockups (52 panels each) rebuilt in French and Spanish from the same template as English: `node design/tools/build-mockups.mjs fr` (or `es`). Each file measures itself on load. |

## Does it fit? (static mockups, Dec 16)

These mockups use the Dec 15 layout. The shipped listening screen changed in slice 26, so for the calm card the real-app measurement in the next section is the one that counts.

Each mockup file runs the same measuring script as the English set: panel overflow, clipped Advice or STOP, a clipped top bar, the newest note hidden, words broken mid-word, sideways clipping and the palette. Results in headless Chromium:

| | iPad landscape | iPad portrait | Laptop | Phone |
|---|---|---|---|---|
| English | 0 of 13 panels overflow | 0 | 0 | 0 |
| Français | 0 | 0 | 0 | 0 |
| Español | 0 | 0 | 0 | 0 |

The check works: making two French labels longer on purpose ("J'ai raccroché le téléphone maintenant tout de suite", "Agrandir le texte de cette page maintenant") made the banner report 4 clipped iPad top bars and 2 phone STOP panels that don't fit.

**Where French or Spanish needs more of the allowed drop steps than English** (the drop orders in packet §0 rule 5 and §4.5; nothing on the never-dropped list is touched):

| Panel | English drops | French drops | Spanish drops |
|---|---|---|---|
| Phone STOP 175% | hearing line | hearing line, "Don't share any codes." | none |
| Phone STOP 200% | hearing line, "Don't share any codes." | the same, plus the email status | the same, plus the email status |
| Phone "Be careful" 100%, high contrast | none | none | the reason block |

Everything else uses the same steps as English.

**Tightest spots:**
- **Phone top bar in Spanish:** 18px to spare ("Dejar de escuchar"), against 57px in English and 39px in French. A call over an hour ("1:04:12") would clip it; that was already a known gap in English (design/DESIGN.md, "Residue for the #7 build").
- **iPad landscape top bar:** 199px to spare in Spanish and 212px in French, against 348px in English. No risk at 18px fixed bar text.

## The "Hang up if…" card after the #122 ruling (measured in the real app, Dec 17)

The card now has four items, item 2 is "Your password, PIN or card number", item 5 and the "I'll call you back" tip are gone from the card (the tip's advice stays on Welcome, in "Be careful" and on the problem cards), and the one-sentence form exists in all three languages.

**How it was measured.** [probe/card-fit.spec.ts](probe/card-fit.spec.ts) opens the real listening screen from `main` (scripted audio and checks, as `tests/24-listening-matrix.spec.ts` does), swaps the calm Advice panel's English for French or Spanish (the card, both card forms, the "Say this" reminder and its short form, "I said it", the hearing line and the status card), re-runs the app's own live fit, and records what the fit engine did. 5 surfaces at 200% text × reminder showing / after "I said it" × 3 languages = 30 cells. Run: `npx playwright test -c design/i18n/probe/playwright.config.ts`. Results: [probe/card-fit-results.tsv](probe/card-fit-results.tsv).

**Result: 30 of 30 fit**, after two French fixes the probe found (below). What the card does at 200%, identical in all three languages:

| Surface (visible size) | Card at 200% |
|---|---|
| iPad landscape (1180×740), laptop (1366×630 and ×480) | one sentence (the app's `short-reference` step); the four-item list doesn't fit beside the notes at 200% in English either |
| iPad portrait (820×1100) | the four-item list; item 2 takes two lines in all three languages |
| Phone (360×700) | dropped (the app's last calm step), in English too |

**French fixes the probe forced:**
- **The one sentence was one line too long on the laptop at 480px with the reminder showing** (card 238px of 187px, so it scrolled inside itself, which the packet forbids). English fits there with 0px to spare. Measured alternatives: "… des cartes-cadeaux ou voir votre écran." is 238px; "… ou votre écran." is 187px. The sentence is now "Raccrochez si on veut un code, un mot de passe, un numéro de carte, des cartes-cadeaux ou votre écran." It keeps every item; "voir" (to see) is the word that went.
- **"Rien d'inquiétant" was 7px too wide for the phone at 200%** (status title 315px of 308px, after "I said it"). The calm wording is now **"Aucune alerte"** ("no alert") everywhere it appeared: the status title (long form "Aucune alerte jusqu'ici"), the call label and the summary verdict.

**Other strings added from the packet since this PR opened:** the "Say this" reminder, its short form and "I said it"; "Your notes are saved. Read them after the call."; the sample call's link, pill and row title; the new failed-summary text, its button and the silent-call line; and the helper email's new subjects and openings (the old subject named the person, which §6 now forbids). In French and Spanish the email openings are two sentences, so no word has to agree with the helper's gender.

## Found while checking: the helper's phone number split across lines (all languages)

In the English mockups the STOP line "Call Sarah: 416-555-0123" broke at a hyphen on the phone at 200% ("416-555-" / "0123"). A split number is easy to misread and misdial, so the mockups now keep the number on one line (`.nowrap`). Measured on phone STOP 200%, the unbroken number then runs **6px (normal) and 10px (high contrast) into the panel's 12px inner padding**. It is not clipped, but it touches the red panel's edge. The packet says never to shrink this line, so this is reported, not fixed. The build (#7) needs a decision: allow the number to sit in the padding at 200% on phones, or cap the number's size like the STOP word.

## Word choices and why

- **Canadian French, not France French.** The launch is Canada first. Québec terms per the Office québécois de la langue française: *courriel* for email ([OQLF](https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/8353974/courriel)), *texto* / *texter* for a text message ([OQLF](https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/8349275/texter)), *NIP* for PIN ([OQLF](https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/8371791/numero-didentification-personnel)). Spacing follows the [OQLF's table](https://vitrinelinguistique.oqlf.gouv.qc.ca/22039/la-typographie/espacement/espacement-avant-et-apres-les-signes-de-ponctuation-et-les-symboles): a non-breaking space before ":" and inside « », none before "?", and times as "11 h 36" with non-breaking spaces, so nothing wraps alone.
- **Spanish is neutral Latin American,** for US Spanish speakers: *computadora*, *correo*, *altavoz*, the formal *usted*.
- **Formal address in both** (*vous*, *usted*). The users are older adults.
- **The STOP word follows local stop signs.** French: **ARRÊT**. Québec allows ARRÊT or STOP on stop signs, but not both on one sign ([OQLF, "panneau ARRÊT"](https://vitrinelinguistique.oqlf.gouv.qc.ca/redirection/ficheuid/8366697)). Spanish: **ALTO**, the word on Mexican stop signs; 57% of US Latinos were of Mexican origin in 2024 ([Pew Research](https://www.pewresearch.org/short-reads/2025/10/22/key-facts-about-us-latinos/)). Other countries use PARE or STOP, so ALTO is a choice for the US market, not a universal word. "STOP" also fits in both if RT prefers one word everywhere.
- **"No warning signs" became "Aucune alerte" / "Sin alertas"** ("no alerts"). A literal "Aucun signe d'alerte pour l'instant" is 35 characters against 23, and "Rien d'inquiétant" was measured 7px too wide on the phone at 200%. Both keep packet §1 rule 4: they never say the call is safe.
- **"Don't give out any information" became "Ne dites rien de personnel."** The literal "Ne donnez aucun renseignement." puts a 13-letter word on the phone's narrowest line at 200%, where English "information." already fits with no room to spare (design/DESIGN.md, decision 8).
- **"Helper" became "personne de confiance" / "persona de confianza"** ("trusted person"). There's no short, plain word for a helper as a person in either language.
- **The product name stays "My Call Helper"** in all three until RT decides on local names.

## What engineering still needs to do (not done here)

- **Dates and times** come from `Intl.DateTimeFormat` with `fr-CA` / `es-US`, not hard-coded strings.
- **"Read aloud"** must set `SpeechSynthesisUtterance.lang` to `fr-CA` / `es-US` so it uses a voice in that language.
- **The microphone screens (4.3, 4.8a)** name the browser's own "Allow" button. The French and Spanish words (*Autoriser*, *Permitir*) must be checked against Safari and Chrome on real devices in those languages.
- **Generated text** (notes, reasons, titles, summaries) comes from the prompts in #5, which must ask for the user's language. The quotes stay word for word in the caller's language.
- **The helper email** goes out in the language the app was in when the helper was saved.
- **Picking the language:** not specified in the packet. Proposed: follow the browser's language on first visit; how a user changes it is RT's call.
