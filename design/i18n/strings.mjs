// My Call Helper — every fixed on-screen string in English, French and Spanish.
//
// Source: docs/build-packet.md (§0, §3, §4.1–§4.8, §6). Issue #14.
// English is verbatim from the packet. French is Canadian (Québec) French,
// Spanish is neutral Latin American Spanish; both use the formal "vous" /
// "usted", for older adults. Word choices and their sources are in
// design/i18n/README.md.
//
// zone tells how much room a string has:
//   pinned  Advice panel or STOP: never scrolls, measured in the mockups
//   bar     top bar, 60px tall, 18px text: measured in the mockups
//   button  a button label outside the bar (wraps, but must stay one tap target)
//   body    scrolling content: length is not a fit risk
//
// {name}, {email}, {phone}, {word}, {time} are filled in by the app.
// NBSP ( ) is used where French puts a non-breaking space (before ":" and
// inside « », and in "11 h 36"), so a colon or a guillemet never wraps alone.

const N = " ";

export const STRINGS = [
  // ── Top bar and readability (§0, §3) ───────────────────────────────────
  { id: "bar.myCalls", where: "§3 top bar", zone: "bar", en: "My calls", fr: "Mes appels", es: "Mis llamadas" },
  { id: "bar.appName", where: "§3 top bar", zone: "bar", en: "My Call Helper", fr: "My Call Helper", es: "My Call Helper", note: "Product name. Kept in English until RT decides on a local name." },
  { id: "bar.smaller", where: "§3", zone: "bar", en: "Smaller text", fr: "Texte plus petit", es: "Texto más pequeño" },
  { id: "bar.smallest", where: "§3", zone: "bar", en: "Smallest text", fr: "Texte au minimum", es: "Texto mínimo" },
  { id: "bar.bigger", where: "§3", zone: "bar", en: "Bigger text", fr: "Texte plus grand", es: "Texto más grande" },
  { id: "bar.biggest", where: "§3", zone: "bar", en: "Biggest text", fr: "Texte au maximum", es: "Texto máximo" },
  { id: "bar.contrastOff", where: "§3", zone: "bar", en: "High contrast: Off", fr: `Contraste élevé${N}: non`, es: "Alto contraste: No" },
  { id: "bar.contrastOn", where: "§3", zone: "bar", en: "High contrast: On", fr: `Contraste élevé${N}: oui`, es: "Alto contraste: Sí" },
  { id: "bar.textSize", where: "§0", zone: "bar", en: "Text size", fr: "Taille du texte", es: "Tamaño del texto" },
  { id: "bar.aa", where: "§0", zone: "bar", en: "Aa", fr: "Aa", es: "Aa" },
  { id: "bar.aaLabel", where: "§0 (accessible label)", zone: "body", en: "Text size and contrast", fr: "Taille du texte et contraste", es: "Tamaño del texto y contraste" },
  { id: "bar.listening", where: "§4.4 pill", zone: "bar", en: "Listening · 04:12", fr: "J'écoute · 04:12", es: "Escuchando · 04:12" },
  { id: "bar.listeningLabel", where: "§4.4 (accessible label)", zone: "body", en: "Listening, 4 minutes 12 seconds", fr: "J'écoute, 4 minutes 12 secondes", es: "Escuchando, 4 minutos 12 segundos" },
  { id: "bar.stopListening", where: "§4.4", zone: "bar", en: "Stop listening", fr: "Arrêter l'écoute", es: "Dejar de escuchar" },

  // ── 4.1 Welcome ────────────────────────────────────────────────────────
  { id: "welcome.title", where: "§4.1", zone: "body", en: "Welcome to My Call Helper", fr: "Bienvenue dans My Call Helper", es: "Le damos la bienvenida a My Call Helper" },
  { id: "welcome.howTitle", where: "§4.1", zone: "body", en: "How it works", fr: "Comment ça marche", es: "Cómo funciona" },
  { id: "welcome.how1", where: "§4.1", zone: "body", en: "When you're on a phone call, turn on the speaker on your phone.", fr: "Pendant un appel, mettez votre téléphone sur haut-parleur.", es: "Cuando esté en una llamada, ponga su teléfono en altavoz." },
  { id: "welcome.how2", where: "§4.1", zone: "body", en: "Put the phone next to this screen and press Start listening.", fr: "Posez le téléphone à côté de cet écran et appuyez sur Commencer l'écoute.", es: "Ponga el teléfono junto a esta pantalla y toque Empezar a escuchar." },
  { id: "welcome.how3", where: "§4.1", zone: "body", en: "I'll write notes as you talk and warn you if it sounds like a scam.", fr: "Je prendrai des notes pendant que vous parlez et je vous avertirai si ça ressemble à une arnaque.", es: "Tomaré notas mientras habla y le avisaré si parece una estafa." },
  { id: "welcome.goodTitle", where: "§4.1", zone: "body", en: "Good to know", fr: "Bon à savoir", es: "Es bueno saber" },
  { id: "welcome.good1", where: "§4.1", zone: "body", en: "What I hear is sent over the internet so I can write notes. I don't keep the recording.", fr: "Ce que j'entends est envoyé par Internet pour que je puisse prendre des notes. Je ne garde pas l'enregistrement.", es: "Lo que escucho se envía por internet para que pueda tomar notas. No guardo la grabación." },
  { id: "welcome.good2", where: "§4.1", zone: "body", en: "Your notes are saved on this computer or tablet only.", fr: "Vos notes sont gardées seulement sur cet ordinateur ou cette tablette.", es: "Sus notas se guardan solo en esta computadora o tableta." },
  { id: "welcome.good3", where: "§4.1", zone: "body", en: "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.", fr: "Je peux me tromper. Si vous avez un doute sur un appel, raccrochez et rappelez à un numéro de confiance, comme celui sur votre facture ou votre carte bancaire.", es: "Puedo equivocarme. Si no está seguro de una llamada, cuelgue y llame a un número de confianza, como el de su factura o su tarjeta del banco." },
  { id: "welcome.good4", where: "§6", zone: "body", en: "If you clear your browser's history, your notes will be deleted.", fr: "Si vous effacez l'historique de votre navigateur, vos notes seront supprimées.", es: "Si borra el historial de su navegador, sus notas se eliminarán." },
  { id: "welcome.helperTitle", where: "§4.1", zone: "body", en: "Someone I can warn for you (optional)", fr: "Une personne que je peux prévenir (facultatif)", es: "Alguien a quien puedo avisar (opcional)" },
  { id: "welcome.helperText", where: "§4.1", zone: "body", en: "If a call sounds like a scam, I'll email this person so they can check on you.", fr: "Si un appel ressemble à une arnaque, j'enverrai un courriel à cette personne pour qu'elle prenne de vos nouvelles.", es: "Si una llamada parece una estafa, le enviaré un correo a esta persona para que se comunique con usted." },
  { id: "welcome.fieldName", where: "§4.1", zone: "body", en: "Their name", fr: "Son nom", es: "Su nombre" },
  { id: "welcome.fieldNameExample", where: "§4.1", zone: "body", en: "Sarah", fr: "Sarah", es: "Sarah" },
  { id: "welcome.fieldEmail", where: "§4.1", zone: "body", en: "Their email", fr: "Son courriel", es: "Su correo electrónico" },
  { id: "welcome.fieldPhone", where: "§4.1", zone: "body", en: "Their phone number (optional)", fr: "Son numéro de téléphone (facultatif)", es: "Su número de teléfono (opcional)" },
  { id: "welcome.save", where: "§4.1", zone: "button", en: "Save and continue", fr: "Enregistrer et continuer", es: "Guardar y continuar" },
  { id: "welcome.skip", where: "§4.1", zone: "button", en: "Skip for now", fr: "Plus tard", es: "Ahora no" },
  { id: "welcome.emailError", where: "§4.1", zone: "body", en: "Please check the email address.", fr: "Veuillez vérifier l'adresse courriel.", es: "Revise la dirección de correo, por favor." },
  { id: "welcome.saveChanges", where: "§4.1", zone: "button", en: "Save changes", fr: "Enregistrer", es: "Guardar cambios" },

  // ── 4.2 My calls ───────────────────────────────────────────────────────
  { id: "home.title", where: "§4.2", zone: "body", en: "My calls", fr: "Mes appels", es: "Mis llamadas" },
  { id: "home.startHeading", where: "§4.2", zone: "body", en: "On a phone call?", fr: "Vous êtes au téléphone?", es: "¿Está en una llamada?", note: "No space before ? : the OQLF's preferred spacing." },
  { id: "home.startText", where: "§4.2", zone: "body", en: "Turn on your phone's speaker, put it next to this screen, then press Start listening.", fr: "Mettez votre téléphone sur haut-parleur, posez-le à côté de cet écran, puis appuyez sur Commencer l'écoute.", es: "Ponga su teléfono en altavoz, déjelo junto a esta pantalla y toque Empezar a escuchar." },
  { id: "home.start", where: "§4.2", zone: "button", en: "Start listening", fr: "Commencer l'écoute", es: "Empezar a escuchar" },
  { id: "home.starting", where: "§0 button states", zone: "button", en: "Starting…", fr: "Démarrage…", es: "Iniciando…" },
  { id: "home.helper", where: "§4.2", zone: "body", en: "Your helper: {name} ({email})", fr: `Votre personne de confiance${N}: {name} ({email})`, es: "Su persona de confianza: {name} ({email})", note: "\"Helper\" as a person has no short equivalent; \"personne de confiance\" / \"persona de confianza\" is the plain wording." },
  { id: "home.change", where: "§4.2", zone: "body", en: "Change", fr: "Modifier", es: "Cambiar" },
  { id: "home.noHelper", where: "§4.2", zone: "body", en: "No helper set up.", fr: "Aucune personne de confiance.", es: "No hay una persona de confianza." },
  { id: "home.addHelper", where: "§4.2", zone: "body", en: "Add a helper", fr: "Ajouter une personne", es: "Agregar a alguien" },
  { id: "home.findLabel", where: "§4.2", zone: "body", en: "Find a call", fr: "Trouver un appel", es: "Buscar una llamada" },
  { id: "home.findPlaceholder", where: "§4.2", zone: "body", en: "Type a word, like doctor or bank", fr: "Tapez un mot, comme médecin ou banque", es: "Escriba una palabra, como médico o banco" },
  { id: "home.clear", where: "§4.2", zone: "button", en: "Clear", fr: "Effacer", es: "Borrar" },
  { id: "home.noMatch", where: "§4.2", zone: "body", en: "No calls match \"{word}\".", fr: `Aucun appel ne correspond à «${N}{word}${N}».`, es: "Ninguna llamada coincide con «{word}»." },
  { id: "home.today", where: "§4.2", zone: "body", en: "Today", fr: "Aujourd'hui", es: "Hoy" },
  { id: "home.yesterday", where: "§4.2", zone: "body", en: "Yesterday", fr: "Hier", es: "Ayer" },
  { id: "home.dateExample", where: "§4.2", zone: "body", en: "Saturday 12 December", fr: "samedi 12 décembre", es: "sábado 12 de diciembre", note: "Use Intl.DateTimeFormat(locale, {weekday:'long', day:'numeric', month:'long'}); don't hard-code." },
  { id: "home.rowMeta", where: "§4.2", zone: "body", en: "11:30 · 6 min", fr: `11${N}h${N}30 · 6 min`, es: "11:30 · 6 min" },
  { id: "label.ok", where: "§4.2 label", zone: "body", en: "No warning signs", fr: "Aucune alerte", es: "Sin alertas" },
  { id: "label.careful", where: "§4.2 label", zone: "body", en: "Be careful", fr: "Prudence", es: "Cuidado" },
  { id: "label.scam", where: "§4.2 label", zone: "body", en: "Scam warning", fr: "Alerte arnaque", es: "Alerta de estafa" },
  { id: "home.empty", where: "§4.2", zone: "body", en: "No calls yet. When you use Start listening, your calls will show up here.", fr: "Aucun appel pour l'instant. Quand vous utiliserez Commencer l'écoute, vos appels apparaîtront ici.", es: "Todavía no hay llamadas. Cuando use Empezar a escuchar, sus llamadas aparecerán aquí." },
  { id: "home.trySample", where: "§4.2 empty state", zone: "body", en: "Try a sample call", fr: "Essayer un appel d'exemple", es: "Probar una llamada de ejemplo" },
  { id: "home.sampleTitle", where: "§4.4 sample call row title", zone: "body", en: "Sample call", fr: "Appel d'exemple", es: "Llamada de ejemplo" },
  { id: "home.howTo", where: "§4.2", zone: "body", en: "How to use this", fr: "Mode d'emploi", es: "Cómo usarlo" },

  // ── 4.3 Allow the microphone ───────────────────────────────────────────
  { id: "mic.title", where: "§4.3", zone: "body", en: "One more step", fr: "Encore une étape", es: "Un paso más" },
  { id: "mic.text", where: "§4.3", zone: "body", en: "When you press Continue, your browser will ask if this page can use the microphone. Press Allow.", fr: "Quand vous appuierez sur Continuer, votre navigateur vous demandera si cette page peut utiliser le micro. Appuyez sur Autoriser.", es: "Cuando toque Continuar, su navegador le preguntará si esta página puede usar el micrófono. Toque Permitir.", note: "\"Allow\" must match the browser's own button in that language. Safari and Chrome in French show \"Autoriser\"; in Spanish \"Permitir\". Check on the real devices." },
  { id: "mic.continue", where: "§4.3", zone: "button", en: "Continue", fr: "Continuer", es: "Continuar" },

  // ── 4.4 Listening: calm ────────────────────────────────────────────────
  { id: "listen.hearing", where: "§4.4", zone: "pinned", en: "I can hear the call.", fr: "J'entends l'appel.", es: "Oigo la llamada." },
  { id: "listen.notHearing", where: "§4.4", zone: "pinned", en: "I can't hear the call. Turn up your phone's speaker or move the phone closer.", fr: "Je n'entends pas l'appel. Montez le volume du haut-parleur ou rapprochez le téléphone.", es: "No oigo la llamada. Suba el volumen del altavoz o acerque el teléfono." },
  { id: "listen.okTitle", where: "§4.4", zone: "pinned", en: "No warning signs so far", fr: "Aucune alerte jusqu'ici", es: "Sin alertas por ahora" },
  { id: "listen.okTitleShort", where: "§0 rule 6", zone: "pinned", en: "No warning signs", fr: "Aucune alerte", es: "Sin alertas" },
  { id: "listen.okLine", where: "§4.4", zone: "pinned", en: "I'm listening. Talk as you normally would.", fr: "J'écoute. Parlez comme d'habitude.", es: "Estoy escuchando. Hable como siempre." },
  { id: "listen.askTitle", where: "§4.4 reference card", zone: "pinned", en: "Hang up if anyone asks for:", fr: `Raccrochez si on vous demande${N}:`, es: "Cuelgue si le piden:" },
  { id: "listen.ask1", where: "§4.4 reference card", zone: "pinned", en: "A code sent to your phone", fr: "Un code reçu sur votre téléphone", es: "Un código que le llegó al teléfono" },
  { id: "listen.ask2", where: "§4.4 reference card", zone: "pinned", en: "Your password, PIN or card number", fr: "Votre mot de passe, NIP ou numéro de carte", es: "Su contraseña, PIN o número de tarjeta", note: "NIP is the Québec term for PIN (OQLF). Card number added by the #122 ruling." },
  { id: "listen.ask3", where: "§4.4 reference card", zone: "pinned", en: "Gift cards, crypto or a money transfer", fr: "Des cartes-cadeaux, de la cryptomonnaie ou un virement", es: "Tarjetas de regalo, criptomonedas o una transferencia" },
  { id: "listen.ask4", where: "§4.4 reference card", zone: "pinned", en: "To see or control your screen", fr: "Voir ou contrôler votre écran", es: "Ver o controlar su pantalla" },
  { id: "listen.cardSentence", where: "§0 rule 8 (card as one sentence; phones always)", zone: "pinned", en: "Hang up if they ask for a code, a password, a card number, gift cards, or to see your screen.", fr: "Raccrochez si on veut un code, un mot de passe, un numéro de carte, des cartes-cadeaux ou votre écran.", es: "Cuelgue si le piden un código, una contraseña, un número de tarjeta, tarjetas de regalo o ver su pantalla.", note: "The first words are bold in the app: \"Hang up\" / \"Raccrochez\" / \"Cuelgue\"." },
  { id: "listen.sayThis", where: "§4.4 \"Say this\" reminder", zone: "pinned", en: "Say this: \"Just so you know, this call is being recorded.\"", fr: `Dites ceci${N}: «${N}Je vous informe que cet appel est enregistré.${N}»`, es: "Diga esto: «Le informo que esta llamada se está grabando.»" },
  { id: "listen.sayThisShort", where: "§0 rule 8 (reminder short form)", zone: "pinned", en: "\"This call is being recorded.\"", fr: `«${N}Cet appel est enregistré.${N}»`, es: "«Esta llamada se está grabando.»" },
  { id: "listen.saidIt", where: "§4.4 reminder button", zone: "pinned", en: "I said it", fr: "Je l'ai dit", es: "Ya lo dije" },
  { id: "listen.notesSaved", where: "§0 rule 5, §4.4 (phone and iPad portrait, STOP)", zone: "pinned", en: "Your notes are saved. Read them after the call.", fr: "Vos notes sont gardées. Lisez-les après l'appel.", es: "Sus notas están guardadas. Léalas después de la llamada." },
  { id: "listen.samplePill", where: "§4.4 sample call (#23)", zone: "bar", en: "Sample call · 04:12", fr: "Appel d'exemple · 04:12", es: "Llamada de ejemplo · 04:12" },
  { id: "listen.samplePillPhone", where: "§4.4 sample call, phones", zone: "bar", en: "Sample · 04:12", fr: "Exemple · 04:12", es: "Ejemplo · 04:12" },
  { id: "listen.samplePillLabel", where: "§4.4 sample call (accessible name)", zone: "body", en: "Sample call, 4 minutes 12 seconds", fr: "Appel d'exemple, 4 minutes 12 secondes", es: "Llamada de ejemplo, 4 minutos 12 segundos" },
  { id: "listen.notesEmpty", where: "§4.4", zone: "body", en: "Notes will appear here as people talk.", fr: "Les notes apparaîtront ici pendant la conversation.", es: "Las notas aparecerán aquí mientras hablan." },
  { id: "listen.tabNotes", where: "§4.4", zone: "bar", en: "Notes", fr: "Notes", es: "Notas" },
  { id: "listen.tabAll", where: "§4.4", zone: "bar", en: "Everything that was said", fr: "Tout ce qui a été dit", es: "Todo lo que se dijo" },
  { id: "listen.caller", where: "§4.4", zone: "body", en: "Caller", fr: "Appelant", es: "Quien llama" },
  { id: "listen.you", where: "§4.4", zone: "body", en: "You", fr: "Vous", es: "Usted" },
  { id: "listen.jump", where: "§0 rule 4", zone: "button", en: "Jump to newest", fr: "Aller au plus récent", es: "Ir a lo más reciente" },
  { id: "listen.wakeTip", where: "§4.4", zone: "body", en: "Tip: keep this screen awake so I can keep listening.", fr: `Conseil${N}: gardez cet écran allumé pour que je puisse continuer d'écouter.`, es: "Consejo: mantenga esta pantalla encendida para que pueda seguir escuchando." },
  { id: "listen.writing", where: "§4.4, §4.7", zone: "body", en: "Writing your summary…", fr: "J'écris votre résumé…", es: "Estoy escribiendo su resumen…" },

  // ── 4.5 Be careful ─────────────────────────────────────────────────────
  { id: "careful.title", where: "§4.5", zone: "pinned", en: "Be careful", fr: "Prudence", es: "Cuidado" },
  { id: "careful.line", where: "§4.5", zone: "pinned", en: "Something in this call is a warning sign.", fr: "Cet appel montre un signe d'alerte.", es: "Esta llamada tiene una señal de alerta." },
  { id: "careful.todo", where: "§4.5", zone: "pinned", en: "Don't give out any information. Ask who they are and say you'll call back.", fr: "Ne dites rien de personnel. Demandez qui appelle et dites que vous rappellerez.", es: "No dé ninguna información. Pregunte quién es y diga que devolverá la llamada." },
  { id: "careful.todoShort", where: "§0 rule 6, §4.5 step 3", zone: "pinned", en: "Don't give out any information.", fr: "Ne dites rien de personnel.", es: "No dé ninguna información." },

  // ── 4.6 STOP ───────────────────────────────────────────────────────────
  { id: "stop.word", where: "§4.6", zone: "pinned", en: "STOP", fr: "ARRÊT", es: "ALTO", note: "The word on local stop signs. Québec allows ARRÊT or STOP (OQLF); ALTO is used in Mexico, the origin of 57% of US Latinos (Pew). See README." },
  { id: "stop.hang", where: "§4.6", zone: "pinned", en: "Hang up the phone now.", fr: "Raccrochez tout de suite.", es: "Cuelgue el teléfono ahora." },
  { id: "stop.hangShort", where: "§0 rule 6", zone: "pinned", en: "Hang up now.", fr: "Raccrochez.", es: "Cuelgue ya." },
  { id: "stop.codes", where: "§4.6", zone: "pinned", en: "Don't share any codes. Don't install anything.", fr: "Ne donnez aucun code. N'installez rien.", es: "No dé ningún código. No instale nada." },
  { id: "stop.codesShort", where: "§0 rule 6", zone: "pinned", en: "Don't share any codes.", fr: "Ne donnez aucun code.", es: "No dé ningún código." },
  { id: "stop.hungUp", where: "§4.6", zone: "pinned", en: "I hung up", fr: "J'ai raccroché", es: "Ya colgué" },
  { id: "stop.call", where: "§4.6", zone: "pinned", en: "Then call {name}: {phone}", fr: `Puis appelez {name}${N}: {phone}`, es: "Luego llame a {name}: {phone}" },
  { id: "stop.callShort", where: "§0 rule 6", zone: "pinned", en: "Call {name}: {phone}", fr: `Appelez {name}${N}: {phone}`, es: "Llame a {name}: {phone}" },
  { id: "stop.emailing", where: "§4.6", zone: "pinned", en: "Emailing {name}…", fr: "Envoi du courriel à {name}…", es: "Enviando correo a {name}…" },
  { id: "stop.emailed", where: "§4.6", zone: "pinned", en: "I emailed {name} at {time}.", fr: `Courriel envoyé à {name} à {time}.`, es: "Le envié un correo a {name} a las {time}." },
  { id: "stop.emailFailed", where: "§4.6", zone: "pinned", en: "I couldn't email {name}. Please call them.", fr: "Je n'ai pas pu écrire à {name}. Téléphonez-lui.", es: "No pude escribirle a {name}. Llámele." },
  { id: "stop.false", where: "§4.6", zone: "pinned", en: "This is a false alarm", fr: "C'est une fausse alerte", es: "Es una falsa alarma" },
  { id: "stop.falseNote", where: "§4.6", zone: "body", en: "You said this warning was a false alarm.", fr: "Vous avez dit que cette alerte était fausse.", es: "Usted dijo que esta alerta era una falsa alarma." },
  { id: "stop.whyPrefix", where: "§4.6", zone: "pinned", en: "Why:", fr: `Pourquoi${N}:`, es: "Por qué:" },

  // ── 4.7 Call summary ───────────────────────────────────────────────────
  { id: "summary.failed", where: "§4.7", zone: "body", en: "I couldn't write a summary of this call. Everything that was said is saved.", fr: "Je n'ai pas pu résumer cet appel. Tout ce qui a été dit est gardé.", es: "No pude resumir esta llamada. Todo lo que se dijo está guardado." },
  { id: "summary.showAll", where: "§4.7 failed summary", zone: "button", en: "Show everything that was said", fr: "Voir tout ce qui a été dit", es: "Ver todo lo que se dijo" },
  { id: "summary.silent", where: "§4.7", zone: "body", en: "I didn't hear anything on this call.", fr: "Je n'ai rien entendu pendant cet appel.", es: "No escuché nada en esta llamada." },
  { id: "summary.rename", where: "§4.7", zone: "button", en: "Change name", fr: "Renommer", es: "Cambiar nombre" },
  { id: "summary.facts", where: "§4.7", zone: "body", en: "Today, 11:30 · 6 minutes", fr: `Aujourd'hui, 11${N}h${N}30 · 6 minutes`, es: "Hoy, 11:30 · 6 minutos" },
  { id: "summary.tabSummary", where: "§4.7", zone: "button", en: "Summary", fr: "Résumé", es: "Resumen" },
  { id: "summary.tabAll", where: "§4.7", zone: "button", en: "Everything that was said", fr: "Tout ce qui a été dit", es: "Todo lo que se dijo" },
  { id: "summary.okTitle", where: "§4.7", zone: "body", en: "No warning signs.", fr: "Aucune alerte.", es: "Sin alertas." },
  { id: "summary.okLine", where: "§4.7", zone: "body", en: "Nothing in this call looked like a scam.", fr: "Rien dans cet appel ne ressemblait à une arnaque.", es: "Nada en esta llamada parecía una estafa." },
  { id: "summary.carefulTitle", where: "§4.7", zone: "body", en: "Be careful.", fr: "Prudence.", es: "Cuidado." },
  { id: "summary.carefulLine", where: "§4.7", zone: "body", en: "Some things in this call were warning signs. See below.", fr: "Certaines choses dans cet appel étaient des signes d'alerte. Voyez plus bas.", es: "Algunas cosas en esta llamada eran señales de alerta. Vea abajo." },
  { id: "summary.scamTitle", where: "§4.7", zone: "body", en: "Scam warning.", fr: "Alerte arnaque.", es: "Alerta de estafa." },
  { id: "summary.scamLine", where: "§4.7", zone: "body", en: "This call sounded like a scam.", fr: "Cet appel ressemblait à une arnaque.", es: "Esta llamada parecía una estafa." },
  { id: "summary.wellDone", where: "§4.7", zone: "body", en: "You hung up. Well done.", fr: "Vous avez raccroché. Bravo.", es: "Usted colgó. Muy bien." },
  { id: "summary.about", where: "§4.7", zone: "body", en: "What the call was about", fr: "De quoi parlait l'appel", es: "De qué trató la llamada" },
  { id: "summary.signs", where: "§4.7", zone: "body", en: "Warning signs I heard", fr: "Les signes d'alerte que j'ai entendus", es: "Señales de alerta que escuché" },
  { id: "summary.next", where: "§4.7", zone: "body", en: "What to do next", fr: "Quoi faire maintenant", es: "Qué hacer ahora" },
  { id: "summary.bankTodo", where: "§4.7", zone: "body", en: "If you gave out any information, call your bank using the number on your card.", fr: "Si vous avez donné des renseignements, appelez votre banque au numéro inscrit sur votre carte.", es: "Si dio algún dato, llame a su banco al número que aparece en su tarjeta." },
  { id: "summary.readAloud", where: "§4.7", zone: "button", en: "Read aloud", fr: "Lire à voix haute", es: "Leer en voz alta", note: "Speech synthesis must use a voice for the page language (SpeechSynthesisUtterance.lang = fr-CA / es-US)." },
  { id: "summary.stopReading", where: "§4.7", zone: "button", en: "Stop reading", fr: "Arrêter la lecture", es: "Dejar de leer" },
  { id: "summary.emailTo", where: "§4.7", zone: "button", en: "Email to {name}", fr: "Envoyer à {name}", es: "Enviar a {name}" },
  { id: "summary.sending", where: "§0 button states", zone: "button", en: "Sending…", fr: "Envoi…", es: "Enviando…" },
  { id: "summary.emailedTo", where: "§4.7", zone: "body", en: "Emailed to {name} at {time}", fr: "Envoyé à {name} à {time}", es: "Enviado a {name} a las {time}" },
  { id: "summary.sendFailed", where: "§0 button states", zone: "button", en: "Couldn't send. Try again", fr: "Non envoyé. Réessayer", es: "No se envió. Reintentar" },
  { id: "summary.saving", where: "§0 button states", zone: "button", en: "Saving…", fr: "Enregistrement…", es: "Guardando…" },
  { id: "summary.saveFailed", where: "§0 button states", zone: "button", en: "Couldn't save. Try again", fr: "Non enregistré. Réessayer", es: "No se guardó. Reintentar" },
  { id: "summary.delete", where: "§4.7", zone: "button", en: "Delete this call", fr: "Supprimer cet appel", es: "Eliminar esta llamada" },
  { id: "summary.deleteAsk", where: "§4.7", zone: "body", en: "Delete this call? You can't undo this.", fr: "Supprimer cet appel? Vous ne pourrez pas revenir en arrière.", es: "¿Eliminar esta llamada? No se puede deshacer." },
  { id: "summary.deleteYes", where: "§4.7", zone: "button", en: "Delete", fr: "Supprimer", es: "Eliminar" },
  { id: "summary.deleteNo", where: "§4.7", zone: "button", en: "Keep it", fr: "Garder", es: "Conservar" },

  // ── 4.8 Problems ───────────────────────────────────────────────────────
  { id: "problem.micBlockedTitle", where: "§4.8a", zone: "body", en: "I can't use the microphone", fr: "Je ne peux pas utiliser le micro", es: "No puedo usar el micrófono" },
  { id: "problem.micBlockedText", where: "§4.8a", zone: "body", en: "Your browser is blocking the microphone. Click the small icon to the left of the web address, choose Allow for Microphone, then press Try again.", fr: "Votre navigateur bloque le micro. Cliquez sur la petite icône à gauche de l'adresse Web, choisissez Autoriser pour Micro, puis appuyez sur Réessayer.", es: "Su navegador está bloqueando el micrófono. Haga clic en el pequeño ícono a la izquierda de la dirección web, elija Permitir para Micrófono y luego toque Reintentar.", note: "\"Allow\" / \"Microphone\" must match the browser's own labels in that language; check on the real devices." },
  { id: "problem.noMicTitle", where: "§4.8b", zone: "body", en: "I can't find a microphone", fr: "Je ne trouve pas de micro", es: "No encuentro un micrófono" },
  { id: "problem.noMicText", where: "§4.8b", zone: "body", en: "This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in.", fr: "Cet ordinateur ne semble pas avoir de micro. Un portable ou une tablette en a habituellement un intégré.", es: "Esta computadora no parece tener micrófono. Una laptop o tableta casi siempre tiene uno integrado." },
  { id: "problem.offlineTitle", where: "§4.8c", zone: "body", en: "I've lost the internet connection", fr: "J'ai perdu la connexion Internet", es: "Perdí la conexión a internet" },
  { id: "problem.offlineText", where: "§4.8c, d", zone: "body", en: "I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust.", fr: "Je ne peux pas vous conseiller pour le moment. Si vous avez un doute sur cet appel, raccrochez et rappelez à un numéro de confiance.", es: "No puedo darle consejos ahora. Si no está seguro de esta llamada, cuelgue y llame a un número de confianza." },
  { id: "problem.serviceTitle", where: "§4.8d", zone: "body", en: "Something went wrong on our side", fr: "Un problème est survenu de notre côté", es: "Algo falló de nuestro lado" },
  { id: "problem.browserTitle", where: "§4.8e", zone: "body", en: "This browser can't listen", fr: "Ce navigateur ne peut pas écouter", es: "Este navegador no puede escuchar" },
  { id: "problem.browserText", where: "§4.8e", zone: "body", en: "Please open this page in Chrome, Edge or Safari.", fr: "Ouvrez cette page dans Chrome, Edge ou Safari.", es: "Abra esta página en Chrome, Edge o Safari." },
  { id: "problem.tryAgain", where: "§4.8", zone: "button", en: "Try again", fr: "Réessayer", es: "Reintentar" },

  // ── 6 Helper email ─────────────────────────────────────────────────────
  { id: "email.subjectWarning", where: "§6 (Be careful or Scam warning)", zone: "body", en: "A possible scam call. Please check in.", fr: "Un appel frauduleux possible. Prenez des nouvelles, s'il vous plaît.", es: "Una posible llamada de estafa. Por favor, comuníquese.", note: "Language of the email = the language of the app when the helper was saved. Never include the helper's name (§6)." },
  { id: "email.subjectCalm", where: "§6 (calm call)", zone: "body", en: "A call summary from My Call Helper", fr: "Un résumé d'appel de My Call Helper", es: "Un resumen de llamada de My Call Helper" },
  { id: "email.openScam", where: "§6", zone: "body", en: "The person who added you as their helper on My Call Helper had a phone call that sounded like a scam.", fr: "Vous êtes la personne de confiance de quelqu'un dans My Call Helper. Cette personne a eu un appel qui ressemblait à une arnaque.", es: "Usted es la persona de confianza de alguien en My Call Helper. Esa persona tuvo una llamada que parecía una estafa.", note: "French and Spanish are recast as two sentences so no word has to agree with the helper's gender (\"ajouté(e)\")." },
  { id: "email.openCareful", where: "§6", zone: "body", en: "The person who added you as their helper on My Call Helper had a phone call with some warning signs.", fr: "Vous êtes la personne de confiance de quelqu'un dans My Call Helper. Cette personne a eu un appel avec des signes d'alerte.", es: "Usted es la persona de confianza de alguien en My Call Helper. Esa persona tuvo una llamada con algunas señales de alerta." },
  { id: "email.openCalm", where: "§6", zone: "body", en: "The person who added you as their helper on My Call Helper shared a call summary.", fr: "Vous êtes la personne de confiance de quelqu'un dans My Call Helper. Cette personne vous envoie le résumé d'un appel.", es: "Usted es la persona de confianza de alguien en My Call Helper. Esa persona le comparte el resumen de una llamada." },
  { id: "email.callThem", where: "§6", zone: "body", en: "You may want to call them.", fr: "Vous voudrez peut-être l'appeler.", es: "Tal vez quiera llamarle." },
];

// The sample notes and "Be careful" reason shown in the mockups. In the app
// these are generated (#5); they are here only so the FR/ES mockups are
// realistic about length.
export const SAMPLE = {
  notes: {
    en: ["Says he is Kevin from Public Mobile billing.", "Says my account will be cut off today.", "Offers a $50 credit because I'm a loyal customer.", "Wants me to install AnyDesk so he can fix it."],
    fr: ["Dit qu'il est Kevin, de la facturation de Public Mobile.", "Dit que mon compte sera coupé aujourd'hui.", "Offre un crédit de 50 $ parce que je suis une cliente fidèle.", "Veut que j'installe AnyDesk pour régler le problème."],
    es: ["Dice que es Kevin, de facturación de Public Mobile.", "Dice que cortarán mi cuenta hoy.", "Ofrece un crédito de $50 porque soy cliente fiel.", "Quiere que instale AnyDesk para arreglarlo."],
  },
  carefulQuote: { en: "Read me the code we just texted you", fr: "Lisez-moi le code qu'on vient de vous texter", es: "Léame el código que le acabamos de enviar" },
  carefulWhy: { en: "That code unlocks your account. Keep it private.", fr: "Ce code ouvre votre compte. Gardez-le pour vous.", es: "Ese código abre su cuenta. No se lo dé a nadie." },
  stopWhy: { en: "Why: they asked for the code sent to your phone, and to control your screen.", fr: `Pourquoi${N}: on vous a demandé le code reçu sur votre téléphone et le contrôle de votre écran.`, es: "Por qué: le pidieron el código que le llegó al teléfono y controlar su pantalla." },
};

export const LANGS = ["en", "fr", "es"];
export const HTML_LANG = { en: "en", fr: "fr-CA", es: "es-US" };

export function t(id, lang) {
  const s = STRINGS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown string ${id}`);
  return s[lang];
}
