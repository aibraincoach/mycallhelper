// Slice 49 (issue 14), phase (b): Spanish (neutral Latin American / US, "usted"),
// DRAFTED BY THE BUILDER. Not reviewed: every string's REVIEWED flag
// (es.reviewed.ts) is false until the reviewer seat passes it. Until the whole
// language is reviewed it is not offered; it is reachable with ?lang=es for review only.
//
// Rules (the reviewer's LANGUAGE-REVIEW.md, Part 0):
// - "usted" everywhere (cuelgue, comparta, su); never tú forms.
// - No gendered pronoun for the helper ("llame a {name}", never "llámelo/la").
// - No "a las {time}" (wrong at 1 o'clock): the time goes in brackets.
// - Opening ¿ and ¡. Never certainty: "parecía", "posible", "señal de alerta".
// - Typed `Messages`: a missing or extra key is a compile error.

import type { Messages } from "./index";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const es: Messages = {
  meta: {
    title: "My Call Helper",
    description: "Notas y avisos de estafa mientras está en una llamada.",
  },

  format: {
    locale: "es-US",
    quote: (text: string) => `“${text}”`,
    quoteOpen: "“",
    quoteClose: "”",
    colon: ":",
  },

  time: {
    today: "Hoy",
    yesterday: "Ayer",
    callFacts: (day: string, time: string, minutes: number) => `${day}, ${time} · ${plural(minutes, "minuto", "minutos")}`,
    rowMeta: (dayPrefix: string, time: string, minutes: number) => `${dayPrefix}${time} · ${minutes} min`,
    v5RowMeta: (time: string, minutes: number) => `${time} · ${plural(minutes, "minuto", "minutos")}`,
    spokenElapsed: (prefix: string, minutes: number, seconds: number) =>
      `${prefix}, ${minutes ? `${plural(minutes, "minuto", "minutos")} ` : ""}${plural(seconds, "segundo", "segundos")}`,
  },

  topBar: {
    appName: "My Call Helper",
    site: "mycallhelper.vercel.app",
    myCalls: "Mis llamadas",
    backToMyCalls: "Volver a Mis llamadas",
    listeningWord: "Escuchando · ",
    sampleLong: "Llamada de ejemplo · ",
    sampleShort: "Ejemplo · ",
    spokenListening: "Escuchando",
    spokenSample: "Llamada de ejemplo",
    stopListening: "Dejar\u00a0de escuchar",
    saving: "Guardando…",
    problemWord: "Problema · ",
    spokenProblem: "Problema",
    stoppedWord: "Detenido · ",
    spokenStopped: "Detenido",
  },

  textControls: {
    triggerLabel: "Tamaño del texto, contraste e idioma",
    aa: "Aa",
    textSize: "Tamaño del texto",
    smallest: "Texto mínimo",
    smaller: "Texto más pequeño",
    biggest: "Texto máximo",
    bigger: "Texto más grande",
    highContrast: (on: boolean) => `Alto contraste: ${on ? "activado" : "desactivado"}`,
    language: "Idioma",
    display: "Pantalla",
    highContrastLabel: "Alto contraste",
    close: "Cerrar",
  },

  welcome: {
    personTitle: "¿A quién le digo que llame?",
    /** Warm boards (issue 236): the Welcome hero. Builder's Spanish; flagged false until the reviewer passes it. */
    hero: {
      eyebrow: "Pensado para llamadas tranquilas",
      title: "Sus notas para cada llamada.",
      body: "Ponga la llamada en altavoz. Anoto lo que se dice y le aviso si parece una estafa.",
      privacy: "No se graba nada. Las notas se quedan en este dispositivo.",
    },
    title: "Le damos la bienvenida a My Call Helper",
    howTitle: "Cómo funciona",
    steps: {
      speaker: "Cuando esté en una llamada, active el altavoz de su teléfono.",
      press: { before: "Ponga el teléfono junto a esta pantalla y presione ", bold: "Empezar a escuchar", after: "." },
      notes: "Tomaré notas mientras habla y le avisaré si la llamada parece una estafa.",
    },
    goodToKnowTitle: "Para tener en cuenta",
    goodToKnow: {
      sent: "Lo que escucho se envía por internet para que pueda tomar notas. No guardo la grabación.",
      storageWide: "Sus notas se guardan solo en esta computadora o tableta. Si borra el historial de su navegador, se eliminarán.",
      storagePhone: "Sus notas se guardan solo en este teléfono. Si borra el historial de su navegador, se eliminarán.",
      mistakes:
        "Puedo equivocarme. Si tiene dudas sobre una llamada, cuelgue y vuelva a llamar a un número de confianza, como el de su factura o su tarjeta bancaria.",
    },
    sayThisTitle: "Diga esto al empezar a escuchar",
    sayThisNote: "Algunos lugares lo exigen. Un estafador podría colgar al oírlo.",
    helperTitleLive: "Alguien a quien puedo avisar por usted",
    helperIntroLive: "Si una llamada parece una estafa, le enviaré un correo electrónico a esta persona para que se comunique con usted.",
    helperTitleOff: "Alguien a quien llamar si algo le preocupa",
    helperIntroOff:
      "Si una llamada parece una estafa, le recordaré que llame a esta persona. Todavía no puedo enviarle un correo por usted.",
    optional: "(opcional)",
    nameLabel: "Nombre de la persona",
    emailLabel: "Correo electrónico",
    emailLabelOptional: "Correo electrónico (opcional)",
    phoneLabel: "Teléfono (opcional)",
    personFirstNameLabel: "Su nombre (opcional)",
    hints: {
      name: "Por ejemplo, Sarah",
      email: "Por ejemplo, nombre@ejemplo.com",
      phone: "Para que pueda llamar a esa persona",
      personFirstName: "Para que esa persona sepa que el correo es sobre usted",
    },
    firstNameOnlyError: "Por favor agregue primero el nombre y el correo de esa persona. Su propio nombre solo aparece en el correo que esa persona recibe.",
    emailPlaceholder: "nombre@ejemplo.com",
    nameError: "Por favor agregue el nombre.",
    emailError: "Por favor revise el correo electrónico.",
    saveError: "No pude guardarlo. Por favor inténtelo de nuevo.",
    unreadable: "No pude leer los datos de la persona que guardó. No se han eliminado. Por favor inténtelo más tarde o agregue a la persona de nuevo aquí.",
    actionsLabel: "Guardar u omitir",
    saveChanges: "Guardar los cambios",
    saveAndContinue: "Guardar y continuar",
    skip: "Omitir por ahora",
    save: "Guardar",
    notNow: "Ahora no",
    /** Issue 278: builder's Spanish; flagged false until the reviewer passes it. */
    front: {
      tagFree: "Gratis",
      tag: "Sin iniciar sesión. Funciona en su navegador.",
      title: "Una ayuda tranquila que escucha cada llamada con usted.",
      lede: "Ponga la llamada en altavoz. My Call Helper escribe lo que se dice y le indica que cuelgue si parece una estafa.",
      trySample: "Probar una llamada de ejemplo",
      open: "Abrir My Call Helper",
      privacyLine: "No guardo ninguna grabación. Sus notas se guardan en su dispositivo.",
      sceneAlt: "Una mesa de cocina: una tableta con notas, un teléfono en altavoz, una taza, unos anteojos y una foto familiar junto a una ventana.",
      mock: {
        listening: "Escuchando · 04:12",
        ok: "✓ Sin señales de alerta",
        notesTab: "Notas",
        everythingTab: "Todo lo dicho",
        n1: "Quien llama dice que es del equipo antifraude del banco.",
        n2: "Dice que hay un cargo de US$480 en una tienda de electrónica.",
        n3: "Usted dijo que no hizo esa compra.",
        n4: "Le pide confirmar su nombre completo y su fecha de nacimiento.",
        stopWord: "ALTO",
        stopHang: "Cuelgue ahora.",
        stopWhy: "Pidió el código que el banco le envió por mensaje.",
        stopCall: "Llamar a Sarah",
      },
      toolLabel: "La herramienta",
      toolTitle: "My Call Helper",
      toolLedeBold: "Ayuda al teléfono, en letra grande.",
      toolLede: "Ponga la llamada en altavoz junto a un iPad o una computadora y presione Empezar a escuchar. Las notas aparecen en palabras sencillas mientras habla. Si quien llama pide un código, tarjetas de regalo o el control de su pantalla, un ALTO rojo le indica que cuelgue.",
      points: {
        free: "Gratis. Sin cuenta y sin iniciar sesión.",
        sent: "Lo que usted escucha se envía por internet para escribir las notas y detectar estafas. Las notas se guardan en su dispositivo y no guardo ninguna grabación.",
        big: "Texto hasta el doble de grande y un modo de alto contraste.",
      },
      trySampleFirst: "Probar primero una llamada de ejemplo",
      whyLabel: "Por qué importa",
      whyTitle: "Las estafas por teléfono les cuestan miles de millones a las personas mayores",
      stats: {
        fbi: {
          value: "US$7,700 millones",
          label: "perdidos por estadounidenses de 60 años o más en 2025, cerca de un 60 % más que en 2024.",
          source: "Centro de Denuncias de Delitos en Internet del FBI, según AARP",
          href: "https://www.aarp.org/money/scams-fraud/fbi-ftc-report-2025-losses",
        },
        ftcTotal: {
          value: "Hasta US$81,500 millones",
          label: "lo que el fraude pudo costar a las personas mayores en EE. UU. en 2024, contando las pérdidas no denunciadas.",
          source: "Informe de la FTC al Congreso, diciembre de 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        ftcPhone: {
          value: "US$2,210",
          label: "la pérdida mediana de las personas mayores cuando una estafa empieza con una llamada. En redes sociales es US$650.",
          source: "Informe de la FTC al Congreso, diciembre de 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        cafc: {
          value: "5 a 10 %",
          label: "de los fraudes en Canadá se denuncian. Aun así, se denunciaron pérdidas de 704 millones de dólares canadienses en 2025.",
          source: "Centro Antifraude de Canadá, marzo de 2026",
          href: "https://antifraudcentre-centreantifraude.ca/news-nouvelles/2026/2026-03-06-eng.htm",
        },
      },
      sourceLabel: "Fuente:",
      howLabel: "Cómo funciona",
      howTitle: "Tres pasos sencillos",
      steps: {
        speaker: "Cuando esté en una llamada, active el altavoz de su teléfono.",
        pressBefore: "Ponga el teléfono junto a esta pantalla y presione ",
        pressBold: "Empezar a escuchar",
        pressAfter: ".",
        notes: "Escribiré notas mientras habla y le avisaré si parece una estafa.",
      },
      privacyLabel: "Privacidad",
      privacyTitle: "Qué pasa con lo que usted dice",
      privacy: {
        saved: "Sus notas se guardan en esta computadora, tableta o teléfono. Si borra el historial del navegador, se eliminan. Si agregó a una persona, mis correos a esa persona pueden citar la llamada.",
        mistakes: "Puedo equivocarme. Si tiene dudas sobre una llamada, cuelgue y vuelva a llamar a un número de confianza, como el de su factura o su tarjeta bancaria.",
      },
      lostTitle: "Si perdió dinero",
      lostBody: "Damos información general, no asesoría legal ni financiera. Si perdió dinero, comuníquese con su banco y luego denúncielo:",
      us: {
        label: "EE. UU.:",
        before: "denúncielo en",
        link: "ReportFraud.ftc.gov",
        middle: "o llame a la línea de ayuda AARP Fraud Watch al",
        phone: "1-877-908-3360",
      },
      ca: {
        label: "Canadá:",
        before: "Centro Antifraude de Canadá al",
        phone: "1-888-495-8501",
      },
    },
    onboarding: {
      headline: "Le aviso cuando una llamada parece una estafa.",
      subline:
        "Ponga su teléfono en altavoz junto a esta pantalla. Si quien llama pide dinero, un código o tarjetas de regalo, muestro ALTO.",
      realCall: "Usar en una llamada real",
      privacy: "Gratis. No guardo ninguna grabación.",
      howTitle: "Cómo funciona",
      rows: {
        speaker: {
          title: "Teléfono en altavoz",
          line: "Mantenga esta página abierta junto al teléfono.",
        },
        notes: {
          title: "Anoto lo que se dice",
          line: "Con palabras sencillas y letra grande, durante la llamada.",
        },
        stop: {
          title: "Cuelgue si ve ALTO",
          line: "Luego llame a alguien de confianza.",
        },
      },
    },
  },

  myCalls: {
    v5: {
      person: "Su persona de confianza",
      personUnreadable: "No pude leer a quién guardó",
      waiting: "esperando su respuesta",
      yes: "dijo que sí",
      no: "dijo que no",
      emptyTitle: "Todavía no hay llamadas",
      readFailedTitle: "No pude leer sus llamadas",
      readFailed: "Es posible que sigan en este dispositivo. Por favor, inténtelo de nuevo.",
      saving: "Guardando…",
      search: "Buscar",
      close: "Cerrar",
      add: "Agregar",
    },
    startListening: "Empezar a escuchar",
    onCallTip:
      "¿Está en una llamada? Por favor active el altavoz de su teléfono, póngalo junto a esta pantalla y presione Empezar a escuchar.",
    yourHelper: "Su persona de confianza:",
    /** Warm boards (issue 236): builder's Spanish; flagged false until the reviewer passes it. */
    personAdd: "Agregar a alguien a quien llamar",
    personAddCall: "Si una llamada parece una estafa, le diré que llame a esa persona.",
    personAddEmail: "Si una llamada parece una estafa, le enviaré un correo a esa persona.",
    personSavedCall: "La persona a quien llamar si una llamada parece una estafa.",
    personSavedEmail: "La persona a quien escribir si una llamada parece una estafa.",
    // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
    waitingConsent: (name: string) => `Espero el sí de ${name}. Hasta entonces, solo le escribo si una llamada parece una estafa.`,
    saidNo: (name: string) => `${name} pidió no recibir correos. Igual le diré que le llame.`,
    change: "Cambiar",
    noHelper: "No ha agregado ninguna persona de confianza.",
    addHelper: "Agregar una persona de confianza",
    title: "Mis llamadas",
    howToUse: "Cómo se usa",
    searchLabel: "Buscar una llamada",
    searchHint: "Por ejemplo, médico",
    searchClear: "Borrar",
    searchCancel: "Cancelar",
    noMatch: (query: string) => `Ninguna llamada coincide con “${query}”.`,
    empty: "Todavía no hay llamadas. Cuando presione Empezar a escuchar, sus llamadas aparecerán aquí.",
    trySample: "Probar una llamada de ejemplo",
    sampleTitle: "Llamada de ejemplo",
    untitled: "Llamada",
    /** Issue 394: builder draft Spanish (usted); flagged false until reviewed. */
    deleteAllCalls: "Eliminar todas las llamadas",
    deleteAllTitle: "¿Eliminar todas sus llamadas?",
    deleteAllLine: (n: number) =>
      `Esto elimina las ${plural(n, "llamada", "llamadas")} y sus notas de este dispositivo. No se puede deshacer.`,
    /** Issue 394: one saved call. Builder draft; flags false. */
    deleteAllTitleOne: "¿Eliminar su llamada guardada?",
    deleteAllLineOne: "Esto elimina su llamada guardada y sus notas de este dispositivo. No se puede deshacer.",
    deleteAllKeep: "Conservar mis llamadas",
    deleteAllKeepOne: "Conservar mi llamada",
    deleteAllConfirm: "Eliminar todas",
    deleteAllConfirmOne: "Eliminar",
    verdict: {
      ok: "Sin señales de alerta",
      careful: "Tenga cuidado",
      stop: "Alerta de estafa",
      none: "No se oyó nada",
      notChecked: "Sin verificar",
    },
  },

  allowMicrophone: {
    step: "Paso 1 de 2",
    title: "Déjeme escuchar la llamada.",
    lead: {
      before: "Su navegador le pedirá usar el micrófono. Presione ",
      bold: "Permitir",
      after: ".",
    },
    drawingAsk: "Usar su micrófono",
    drawingBlock: "Bloquear",
    drawingAllow: "Permitir",
    continue: "Permitir el micrófono",
    blocked: "Micrófono bloqueado. Por favor actívelo con el ícono junto a la dirección web y pulse Intentar de nuevo.",
    blockedLink: "Presioné Bloquear por error",
  },

  pageScroll: {
    moreBelow: "Más abajo",
    notesBelow: "Notas abajo",
  },

  problems: {
    pageTitle: "Cuando algo sale mal",
    tryAgain: "Intentar de nuevo",
    tryingAgain: "Reintentando…",
    retryFailed: "Lo siento, no volvió a funcionar. Por favor presione Intentar de nuevo.",
    a: {
      title: "Lo siento, no puedo usar el micrófono.",
      text: "Su navegador está bloqueando el micrófono. Por favor presione el pequeño ícono a la izquierda de la dirección web, elija Permitir para el micrófono y luego presione Intentar de nuevo.",
      rich: {
        before: "Su navegador está bloqueando el micrófono. Por favor presione el pequeño ícono a la izquierda de la dirección web, elija ",
        bold: "Permitir",
        after: " para el micrófono y luego presione Intentar de nuevo.",
      },
    },
    b: {
      title: "Lo siento, no encuentro ningún micrófono.",
      text: "Esta computadora no parece tener micrófono. Una laptop o una tableta suele tener uno integrado. ¿Podría probar con una de ellas?",
    },
    c: {
      title: "Perdí la conexión a internet",
      text: "No puedo darle consejos en este momento. Si tiene dudas sobre esta llamada, por favor cuelgue y vuelva a llamar a un número de confianza.",
    },
    d: {
      title: "Algo salió mal de nuestro lado",
      text: "No puedo darle consejos en este momento. Si tiene dudas sobre esta llamada, por favor cuelgue y vuelva a llamar a un número de confianza.",
    },
    e: {
      title: "Este navegador no puede escuchar",
      text: "¿Podría abrir esta página en Chrome, Edge o Safari?",
    },
    f: {
      title: "El micrófono se detuvo",
      text: "Se detuvo cuando se bloqueó la pantalla o pasó a otra aplicación. Por favor presione Intentar de nuevo para seguir escuchando.",
    },
    goToMyCalls: "Ir a Mis llamadas",
  },

  callNotFound: {
    title: "Lo siento, no encuentro esta llamada.",
    text: "Las llamadas se guardan solo en el dispositivo que las escuchó. Es posible que esta llamada esté en otro dispositivo.",
    goToMyCalls: "Ir a Mis llamadas",
  },

  notFound: {
    title: "No encuentro esta página.",
    line: "Esta página no está aquí. Es posible que el enlace sea antiguo o esté mal escrito.",
    bandTitle: "Vea cómo funciona en un minuto.",
  },

  // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
  helperConfirm: {
    agreeTitle: (person: string) => `¿Recibir correos para ${person}?`,
    agreeTitleNoName: "¿Recibir correos de My Call Helper?",
    agreeLine: (person: string) => `Solo le escribiré si una llamada de ${person} parece una posible estafa.`,
    agreeLineNoName: "Solo le escribiré si una de sus llamadas parece una posible estafa.",
    yesButton: "Sí, escríbame",
    noButton: "No, gracias",
    afterYes: "Gracias. Solo sabrá de nosotros si una llamada parece una estafa.",
    afterNo: "No recibirá ningún correo de My Call Helper.",
    stopTitle: "¿Dejar de recibir estos correos?",
    stopLine: (person: string) => `Ya no le escribiré sobre las llamadas de ${person}.`,
    stopLineNoName: "Ya no le escribiré sobre sus llamadas.",
    stopButton: "Dejar de recibir estos correos",
    stoppedTitle: "Ya no recibirá más correos",
    stoppedLine: (person: string) =>
      `Ya no le escribiré sobre las llamadas de ${person}. Si fue un error, abra la invitación de nuevo y pulse Sí.`,
    stoppedLineNoName:
      "Ya no le escribiré sobre sus llamadas. Si fue un error, abra la invitación de nuevo y pulse Sí.",
    failedLine: "No pude guardar su respuesta. Inténtelo de nuevo.",
    tryAgain: "Intentar de nuevo",
    expiredTitle: "Este enlace ya no funciona",
    expiredLine: "Pida a la persona que le añadió que le añada de nuevo.",
  },

  sampleEnd: {
    practice: "Era una llamada de práctica.",
    realLine: "En una llamada real, guardo notas como estas para usted.",
    startReal: "Usar en una llamada real",
    addPersonLine: "Antes de una llamada real, por favor agregue a una persona para que yo pueda decirle a quién llamar.",
    addPersonLink: "Agregar a alguien a quien llamar",
  },

  /** #326: draft, not reviewer-passed. */
  facts: {
    source: "Fuente:",
    checked: "· comprobado el {date}",
  },

  summary: {
    v5: {
      startReal: "Iniciar una llamada real",
      warningsTitle: "Señales de alerta",
      aboutTitle: "Lo que se dijo",
      practiceTitle: "Era una llamada de práctica",
      practiceBefore: "En una llamada real, habría visto ",
      practiceAfter: ".",
      emptyName: "Por favor, introduzca un nombre.",
    },
    writing: "Escribiendo su resumen…",
    slowSaveIntro: "Lo siento, no pude escribir un resumen de esta llamada.",
    slowSavePending: "Todavía estoy guardando lo que se dijo, así que mantenga esta página abierta, por favor.",
    menuSavingReason: "Todavía estoy guardando esta llamada. Por favor, inténtelo de nuevo en un momento.",
    menuWritingReason: "Todavía estoy escribiendo el resumen. Por favor, inténtelo de nuevo en un momento.",
    menuLostReadReason: "No pude guardar parte de esta llamada, así que no puedo leerla en voz alta.",
    menuLostEmailReason: "No pude guardar parte de esta llamada, así que no puedo enviarla por correo electrónico.",
    checkingSavedTitle: "Estoy comprobando esta llamada",
    checkingSavedBody: "Por favor, espere un momento. Le mostraré aquí lo que encontré.",
    transcriptSaving: "Todavía estoy guardando lo que se dijo. Por favor, mantenga esta página abierta.",
    transcriptMissing: "Es posible que falte parte de lo que se dijo. No pude guardarlo todo en este dispositivo.",
    slowSaveSaved: "Todo lo que se dijo está guardado.",
    wordsSaveFailed: "Lo siento, no pude guardar toda esta llamada en este dispositivo, así que puede faltar parte de lo que se dijo. No pude escribir un resumen.",
    showSavedWords: "Ver lo que guardé",
    failed: "Lo siento, no pude escribir un resumen de esta llamada. Todo lo que se dijo está guardado.",
    showEverythingSaid: "Mostrar todo lo que se dijo",
    nothingHeard: "No escuché nada en esta llamada. Si estaba hablando con alguien, por favor inténtelo de nuevo con el teléfono más cerca.",
    noWords: {
      heading: "No escuché nada",
      line: "No pude oír ninguna palabra en esta llamada, así que no puedo decirle si era segura. Si tiene dudas, por favor llame a la empresa al número que aparece en su sitio web o en su factura.",
      tip: "La próxima vez, por favor ponga su teléfono en altavoz, junto a esta pantalla.",
    },
    unchecked: {
      heading: "No pude verificar esta llamada",
      line: "Oí las palabras, pero no pude revisarlas para buscar señales de alerta. Por favor lea «Todo lo dicho». Si algo le preocupó, por favor llame a la empresa a un número de confianza.",
    },
    uncheckedPartly: {
      heading: "No pude verificar toda esta llamada",
      line: "Comprobé parte de esta llamada en busca de señales de alerta, pero no pude comprobarla por completo. Por favor, lea Todo lo que se dijo. Si algo le preocupó, llame a la empresa a un número de confianza.",
    },
    verdict: {
      ok: { heading: "Sin señales de alerta", body: "Nada en esta llamada parecía una estafa." },
      careful: { heading: "Tenga cuidado", body: "Algunas cosas en esta llamada eran señales de alerta. Vea abajo." },
      stop: { heading: "Alerta de estafa", body: "Esta llamada parecía una estafa.", hungUpExtra: "Colgó. ¡Bien hecho! Gracias por confiar en mí en esta llamada." },
    },
    hungUpMeta: "Colgó",
    falseAlarmHeading: "Usted indicó que esta advertencia era una falsa alarma. Gracias por avisarme.",
    bankTodo: "Si compartió alguna información, por favor llame a su banco al número que aparece en su tarjeta.",
    callNameLabel: "Nombre de la llamada",
    changeName: "Cambiar el nombre",
    more: "Más",
    readAloud: "Leer en voz alta",
    stopReading: "Dejar de leer",
    tabsLabel: "Qué mostrar",
    tabSummary: "Resumen",
    tabEverything: "Todo lo dicho",
    aboutTitle: "De qué se trató la llamada",
    warningsTitle: "Señales de alerta que escuché",
    moreWarnings: (n: number) => `Y ${n} más en Todo lo dicho`,
    todoTitle: "Qué hacer ahora",
    deleteCall: "Eliminar esta llamada",
    deleteConfirmText: "¿De verdad quiere eliminar esta llamada? No se puede deshacer.",
    deleteConfirm: "Eliminar",
    deleteKeep: "Conservarla",
    cancelRename: "Cancelar",
    renameFailed: "Lo siento, no pude guardar el nuevo nombre. Por favor inténtelo de nuevo.",
    yourHelper: "su persona de confianza",
  },

  helperEmail: {
    pleaseCall: (name: string) => `Llame a ${name}.`,
    summaryEmailed: (name: string, time: string) => `Enviado por correo a ${name} (${time})`,
    summaryEmailedTo: (name: string) => `Enviado por correo a ${name}`,
    stopEmailed: (name: string, time: string) => `Le envié un correo a ${name} (${time}).`,
    emailing: (name: string) => `Enviando correo a ${name}…`,
    stopFailed: (name: string) => `No pude enviarle un correo a ${name}. Llame a ${name}.`,
    // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
    notConfirmed: (name: string) => `${name} pidió no recibir correos, así que no le escribí.`,
    sendLabel: (name: string) => `Enviar por correo a ${name}`,
    sending: "Enviando…",
    sendFailed: "No se pudo enviar. Inténtelo de nuevo.",
    sampleEmail: (name: string) => `En una llamada real, le enviaría un correo a ${name} ahora.`,
    sampleNoPerson: "En una llamada real, le recordaría que llame a alguien de confianza.",
  },

  demo: {
    barTitle: "Llamada de ejemplo",
    title: "Pruebe primero una llamada de práctica.",
    lede: "Escuchará una llamada de estafa inventada. Vea cómo escribo notas y luego muestro ALTO.",
    ticks: ["Aproximadamente un minuto", "No usa su micrófono", "Se guarda en Mis llamadas como ejemplo"],
    start: "Empezar la llamada de práctica",
    hint: "Suba el volumen para poder oírla.",
  },

  listening: {
    heading: "Escuchando su llamada",
    listening: "Escuchando",
    callInProgress: "Llamada en curso",
    connecting: {
      title: "Preparándose para escuchar",
      line: "Conectando…",
      hint: "Esto tarda unos segundos.",
      tellThem: "Cuando empiece, por favor dígales que la llamada se está grabando.",
      slow: "Sigue conectando. Mantenga esta página abierta.",
      failedTitle: "No pude empezar a escuchar",
      failedText: "Revise su conexión a Internet y luego presione Intentar de nuevo.",
      tryAgain: "Intentar de nuevo",
      tryingAgain: "Reintentando…",
      goBack: "Volver",
      cancel: "Cancelar",
      close: "Cerrar",
    },
    stopButton: "Parar",
    hangUpRule: "Cuelgue si le piden un código, una contraseña, un número de tarjeta, tarjetas de regalo o su pantalla.",
    /** V4 call screen (issue 318): fixed warning space, its calm tip card and the meta line. */
    v4: {
      watchFor: "QUÉ VIGILAR",
      sayThisFirst: "DIGA PRIMERO",
      watchCalm: "Si escucho algo, se lo diré aquí mismo.",
      theySaid: "LO QUE DIJERON",
      metaSample: (date: string) => `Llamada de ejemplo · ${date}`,
      metaCall: (date: string) => date,
      stopped: "Escucha detenida",
      /** Issue 435: the app isn't hearing the call. The label and, in calm, the bottom bar. */
      notListening: "Sin escuchar",
      /** Issue 435: still hearing, but the advice is down. In calm, the bottom bar. */
      notChecking: "Sin verificar",
      checking: "Verificando…",
      /** Issue 435: the row under Be careful and STOP. */
      cantHearNow: "No puedo escuchar la llamada en este momento.",
      stop: {
        word: "ALTO",
        buzz: "1\u00a0vibración suave",
        notesBelow: "Sus notas siguen abajo.",
      },
      after: {
        wellDone: "Colgó. Bien hecho.",
        stillBelow: "Todo lo que dijeron sigue abajo.",
        countdown: (n: number) => `Resumen en ${n} ${n === 1 ? "segundo" : "segundos"}`,
        waitTitle: "El resumen esperará.",
        waitLine: "Ábralo cuando quiera.",
        opening: "Abriendo su resumen…",
        openingLine: "Sus notas van con él.",
        stayHere: "Quedarme aquí",
        openNow: "Abrir ahora",
        seeSummary: "Ver el resumen",
        hungUpNote: "Colgó.",
        stoppedTitle: "He dejado de escuchar.",
        realTitle: "Su llamada",
      },
    },
    v5: {
      exitHelp: "Un momento, por favor. Estoy comprobando las últimas palabras y después abriré Ayuda.",
      exitCalls: "Un momento, por favor. Estoy comprobando las últimas palabras y después abriré Mis llamadas.",
      callEnded: "Llamada terminada",
      checkStopped: "He dejado de buscar señales de alerta",
      checkStoppedLine: "Todavía puedo escuchar la llamada, pero ahora no puedo advertirle. Por favor, tenga cuidado.",
      calmTitle: "Todavía no hay señales de alerta",
      calmRule: "Si le piden un código, una contraseña, un número de tarjeta, tarjetas de regalo o ver su pantalla, por favor cuelgue.",
      sayThis: "Diga esto primero",
      notesTitle: "Lo que dijeron",
      saidJustNow: "Acaban de decir",
      whatToDo: "Qué hacer",
      reconnecting: "Reconectando…",
      quietFix: "Por favor suba el volumen del altavoz de su teléfono o acerque el teléfono.",
    },
    quietCard: {
      title: "No puedo oír la llamada",
      fix: "Suba el volumen del altavoz o acerque el teléfono.",
      why: "No puedo buscar señales de alerta hasta poder oírla.",
    },
    helpSheet: {
      title: "Si no puedo oír la llamada",
      steps: [
        "Ponga su teléfono en altavoz.",
        "Suba el volumen de su teléfono.",
        "Ponga el teléfono junto a esta pantalla.",
        "Asegúrese de que esta página pueda usar el micrófono.",
      ],
      back: "Volver a la llamada",
      readAll: "Leer toda la ayuda",
    },
    sessionStopped: {
      title: "Dejé de escuchar por ahora",
      startAgain: "Empezar de nuevo",
      max: "Escucho durante 45 minutos seguidos. Por favor presione Empezar de nuevo para seguir.",
      trust: "Si tiene dudas sobre esta llamada, por favor cuelgue y vuelva a llamar a un número de confianza.",
      quiet: "No escuché ninguna llamada durante 10 minutos. Cuando esté en una llamada, por favor presione Empezar de nuevo.",
    },
    hearing: {
      hearing: "Escucho la llamada.",
      quiet: "Todavía no escucho la llamada. ¿Podría subir el volumen del altavoz o acercar el teléfono?",
    },
    wakeTip: "Consejo: mantenga esta pantalla encendida para que pueda seguir escuchando.",
    notesSaved: "Sus notas están guardadas. Léalas después de la llamada.",
    falseAlarmNote: "Usted indicó que esta advertencia era una falsa alarma. Gracias por avisarme.",
    advice: {
      label: "Consejos",
      recordingLine: "Le informo que esta llamada se está grabando.",
      recordingLineShort: "Esta llamada se está grabando.",
      sayThis: "Diga esto: ",
      sayThisFirst: "Diga primero: ",
      saidIt: "Ya lo dije",
      calm: {
        title: { long: "Sin señales de alerta por ahora", short: "Sin señales de alerta" },
        line: "Estoy escuchando. Hable como siempre.",
      },
      reference: {
        label: "Por favor cuelgue si alguien le pide:",
        phone: {
          bold: "Por favor cuelgue",
          after: " si le piden un código, una contraseña, un número de tarjeta, tarjetas de regalo o ver su pantalla.",
        },
        title: "Por favor cuelgue si alguien le pide:",
        list: [
          "Un código enviado a su teléfono",
          "Su contraseña, PIN o número de tarjeta",
          "Tarjetas de regalo, criptomonedas o una transferencia de dinero",
          "Ver o controlar su pantalla",
        ],
      },
      careful: {
        title: "Tenga cuidado",
        line: "Algo en esta llamada es una señal de alerta.",
        theySaid: "Le dijeron: ",
        todo: {
          long: "No dé ninguna información. Por favor, pregunte quién llama y diga que devolverá la llamada.",
          short: "No dé ninguna información.",
        },
      },
      stop: {
        // PM ruling on LANGUAGE-REVIEW Part 3, Q1: "ALTO" (US and Mexico usage).
        word: "Esto parece una estafa.",
        hangUp: { long: "Cuelgue el teléfono ahora.", short: "Cuelgue ahora." },
        codes: { long: "No comparta ningún código. No instale nada.", short: "No comparta ningún código." },
        hungUp: "Ya colgué",
        noCallBack: "No les devuelva la llamada.",
        saving: "Guardando…",
        call: { long: "Luego llame a ", short: "Llame a " },
        callSomeone: "Llame a alguien de confianza.",
        theyAsked: "Le pidieron: ",
        theySaidLabel: "DIJERON",
        why: (why: string) => why,
        falseAlarm: "Es una falsa alarma",
        falseAlarmShort: "Falsa alarma",
      },
    },
    notes: {
      label: "Notas",
      title: "Notas",
      chipNotes: "Notas ▾",
      chipEverything: "Todo lo dicho ▾",
      saidJustNow: "HACE UN MOMENTO",
      saidNothingYet: "Verá las palabras aquí.",
      tabNotes: "Notas",
      tabEverything: "Todo lo dicho",
      everythingLabel: "Todo lo que se dijo",
      voicesNote: "No puedo distinguir las voces en un altavoz, así que no digo quién dijo qué.",
      empty: "Las notas aparecerán aquí mientras hablan.",
      saveFailed: "Ahora mismo no puedo guardar notas en este dispositivo. Sigo escuchando y le seguiré avisando.",
    },
  },

  email: {
    named: {
      subjectStop: "{personName} recibió una advertencia durante una llamada telefónica",
      subjectSummary: "Un resumen de la llamada telefónica de {personName}",
      opening:
        "{personName} agregó su correo como persona de confianza en My Call Helper, una herramienta gratuita de AI Braintrust Foundation que toma notas durante las llamadas telefónicas y advierte sobre estafas. Por eso recibe este correo.",
      happenedStop: "Durante una llamada telefónica el {time} (hora de {personName}), My Call Helper le indicó que colgara de inmediato.",
      happenedCareful: "Durante una llamada telefónica el {time} (hora de {personName}), My Call Helper le indicó que tuviera cuidado.",
      happenedOk:
        "{personName} le envió un resumen de una llamada telefónica del {time} (hora de {personName}). My Call Helper no encontró ninguna señal de alerta.",
      whatToDo:
        "Llame a {personName} al número que ya tiene. Pregúntele si está bien, y si pagó algo o compartió algún código o contraseña. Si pagó o compartió algo, ayúdele a llamar a su banco al número que aparece en el reverso de su tarjeta. My Call Helper solo toma notas y advierte. No puede saber si se pagó o se compartió algo.",
      toStop: "Para dejar de recibir estos correos, pídale a {personName} que quite su correo como persona de confianza en My Call Helper.",
      reasonAdvice: 'My Call Helper le dijo a {personName}: "{reasonWhy}"',
    },
    noName: {
      subjectStop: "Una advertencia de My Call Helper sobre una llamada telefónica",
      subjectSummary: "Un resumen de My Call Helper sobre una llamada telefónica",
      opening:
        "Una persona agregó su correo como persona de confianza en My Call Helper, una herramienta gratuita de AI Braintrust Foundation que toma notas durante las llamadas telefónicas y advierte sobre estafas. Por eso recibe este correo.",
      happenedStop: "Durante una llamada telefónica el {time} (hora de esa persona), My Call Helper le indicó a la persona que agregó su correo que colgara de inmediato.",
      happenedCareful: "Durante una llamada telefónica el {time} (hora de esa persona), My Call Helper le indicó a la persona que agregó su correo que tuviera cuidado.",
      happenedOk:
        "Una persona que agregó su correo como persona de confianza le envió un resumen de una llamada telefónica del {time} (hora de esa persona). My Call Helper no encontró ninguna señal de alerta.",
      whatToDo:
        "Llame a la persona que agregó su correo, al número que ya tiene. Pregúntele si está bien, y si pagó algo o compartió algún código o contraseña. Si pagó o compartió algo, ayúdele a llamar a su banco al número que aparece en el reverso de su tarjeta. My Call Helper solo toma notas y advierte. No puede saber si se pagó o se compartió algo.",
      toStop: "Para dejar de recibir estos correos, pídale a esa persona que quite su correo como persona de confianza en My Call Helper.",
      reasonAdvice: 'My Call Helper le dijo: "{reasonWhy}"',
    },
    verdictLine: {
      stop: "Alerta de estafa. Esta llamada parecía una estafa.",
      careful: "Tenga cuidado. Algunas cosas en esta llamada eran señales de alerta.",
    },
    headingHappened: "Qué pasó",
    headingWhy: "Por qué la advertencia",
    headingWhatToDo: "Qué puede hacer",
    headingReal: "Cómo saber que este correo es real",
    sentTheMoment: "My Call Helper envió este correo en cuanto apareció la advertencia.",
    summaryAbout: "De qué trató la llamada: {summaryTitle}",
    reasonQuote: 'Quien llamó dijo: "{reasonQuote}"',
    real: "Este correo no tiene enlaces ni archivos adjuntos. My Call Helper nunca le pide dinero, códigos ni contraseñas. Si un correo que se parece a este le pide algo de eso, no lo responda.",
    /** Ver realAsk en inglés: la advertencia sin la primera frase. */
    realAsk: "My Call Helper nunca le pide dinero, códigos ni contraseñas. Si un correo que se parece a este le pide algo de eso, no lo responda.",
    utcZone: "UTC (hora mundial)",
    removedWebAddress: "[dirección web eliminada]",
    removedEmailAddress: "[dirección de correo eliminada]",
    removedNumber: "[número eliminado]",
  },

  /** Issue 344: builder draft Spanish (usted); flagged false until reviewed. */
  privacyNotice: {
    sent: "El sonido y las palabras de su llamada se envían por internet a OpenAI y a Fireworks, para que yo pueda escribir notas y detectar estafas. No guardo ninguna grabación.",
    why: "Necesitamos esta información para protegerle. Usamos estos datos para mejorar, y los usamos solo con fines éticos.",
    who: "El sonido va a OpenAI, que lo convierte en palabras. Las palabras van a Fireworks, o a OpenAI si Fireworks no responde. Cada empresa tiene sus propias reglas sobre lo que guarda. También envío a OpenAI un código aleatorio cada vez que abre la aplicación, para que puedan ayudar a evitar el uso indebido. El código no dice quién es usted.",
    improve: "Lo que guardo para mejorar es cuánto tardó cada revisión y si funcionó, nunca sus palabras.",
  },

  /** Issue 283 / 279: builder draft Spanish (usted); flagged false until reviewed. */
  help: {
    label: "Ayuda",
    title: "Preguntas",
    heading: "AYUDA",
    frontLink: "¿Preguntas? Lea la ayuda",
    moreAboutPrivacy: "Más sobre privacidad",
    moreHelp: "Más ayuda",
    stillStuck: "¿Aún tiene dudas? Pregunte a su persona de confianza o pruebe una llamada de ejemplo para ver cómo funciona.",
    addMyPerson: "Agregar a mi persona de confianza",
    backLabel: "Volver",
    items: {
      start: {
        q: "¿Cómo empiezo?",
        p1: "Ponga su teléfono en altavoz y colóquelo junto a esta pantalla.",
        p2: { before: "Presione ", bold1: "Empezar a escuchar", mid: ". Cuando su navegador pregunte, presione ", bold2: "Permitir", after: "." },
        p3: "Hable con normalidad. Yo anoto lo que se dice.",
      },
      stop: {
        q: "¿Qué significa ALTO?",
        p1: "ALTO significa que la llamada parece una estafa. Cuelgue de inmediato.",
        p2: "No dé ningún código, contraseña, número de tarjeta, tarjeta de regalo ni control de su pantalla.",
        p3: "Luego llame a alguien de confianza usando un número que ya conozca.",
      },
      recorded: {
        q: "¿Se graba la llamada?",
        p1: "No guardo ninguna grabación. Solo escucho mientras esta página está abierta.",
        p3: "Sus notas se guardan en este dispositivo, en este navegador y en ningún otro lugar. El navegador aún puede borrarlas, por ejemplo si borra el historial de navegación o si el dispositivo se queda sin espacio. Si agregó a una persona, mis correos a esa persona pueden citar la llamada. Esos correos pasan por una empresa llamada Resend.",
        // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
        p4: "Para enviar estos correos uso un servicio llamado Resend. Guarda su dirección para que puedan decir que sí o dejar de recibir los correos en cualquier momento.",
        sayThisIntro: "Como escribo lo que se dice, cuando empiece una llamada le pediré que diga: ",
      },
      person: {
        q: "¿Cómo agrego a mi persona de confianza?",
        p1: { before: "Vaya a ", bold1: "Mis llamadas", mid: " y presione ", bold2: "Agregar a alguien a quien llamar", after: ", debajo del título." },
        p2: { before: "Escriba su nombre y correo electrónico, luego presione ", bold: "Guardar", after: "." },
        p3: "Si una llamada parece una estafa, le envío un correo para que se comunique con usted.",
      },
      cost: {
        q: "¿Tiene algún costo?",
        p1: "No. Es gratis y no requiere iniciar sesión.",
      },
      cantHear: {
        q: "¿Y si no escucha la llamada?",
        p1: "Suba el volumen del altavoz de su teléfono o acérquelo más a esta pantalla.",
        p2: "No puedo buscar señales de alerta hasta que pueda escuchar la llamada.",
      },
      whoMade: {
        q: "¿Quién creó esta herramienta?",
        p1: "La creó Hold On, Check First, y forma parte de AI Braintrust Foundation.",
        p2: "La fundación es canadiense. Puede leer sobre Hold On, Check First en holdoncheckfirst.org.",
      },
    },
  },
};
