// Slice 49 (issue 14), phase (b): French (Canadian), DRAFTED BY THE BUILDER.
// Not reviewed: every string's REVIEWED flag (fr.reviewed.ts) is false until the
// reviewer seat passes it. Until the whole language is reviewed it is not offered;
// it is reachable with ?lang=fr for review only.
//
// Rules (the reviewer's LANGUAGE-REVIEW.md, Part 0):
// - No gendered address to the user ("Attention", "Si vous avez un doute").
// - "courriel", "texto", "raccrocher"; "NIP" only where the English says PIN.
// - A no-break space (\u00A0) before ":" and inside « ».
// - Never certainty: "ressemblait à", "possible", "signe d'alerte".
// - Typed `Messages`: a missing or extra key is a compile error.

import type { Messages } from "./index";

/** French counts 0 and 1 as singular. */
const plural = (n: number, one: string, many: string) => `${n} ${n <= 1 ? one : many}`;

const NB = "\u00A0";

export const fr: Messages = {
  meta: {
    title: "My Call Helper",
    description: "Des notes et des avertissements de fraude pendant vos appels.",
  },

  format: {
    locale: "fr-CA",
    quote: (text: string) => `«${NB}${text}${NB}»`,
    quoteOpen: `«${NB}`,
    quoteClose: `${NB}»`,
    colon: `${NB}:`,
  },

  time: {
    today: "Aujourd'hui",
    yesterday: "Hier",
    callFacts: (day: string, time: string, minutes: number) => `${day}, ${time} · ${plural(minutes, "minute", "minutes")}`,
    rowMeta: (dayPrefix: string, time: string, minutes: number) => `${dayPrefix}${time} · ${minutes} min`,
    v5RowMeta: (time: string, minutes: number) => `${time} · ${plural(minutes, "minute", "minutes")}`,
    spokenElapsed: (prefix: string, minutes: number, seconds: number) =>
      `${prefix}, ${minutes ? `${plural(minutes, "minute", "minutes")} ` : ""}${plural(seconds, "seconde", "secondes")}`,
  },

  topBar: {
    appName: "My Call Helper",
    site: "mycallhelper.vercel.app",
    myCalls: "Mes appels",
    backToMyCalls: "Retour à Mes appels",
    listeningWord: "Écoute · ",
    sampleLong: "Appel d'exemple · ",
    sampleShort: "Exemple · ",
    spokenListening: "Écoute en cours",
    spokenSample: "Appel d'exemple",
    stopListening: "Arrêter l'écoute",
    saving: "Sauvegarde en cours…",
    problemWord: "Problème · ",
    spokenProblem: "Problème",
    stoppedWord: "Arrêté · ",
    spokenStopped: "Arrêté",
  },

  textControls: {
    v5: {
      preview: 'Voici la taille des mots.',
      smaller: 'Plus petit', bigger: 'Plus grand',
      step: (n: number) => `Taille ${n} sur 5`,
      smallestReason: 'C’est la plus petite taille.', largestReason: 'C’est la plus grande taille.',
      done: 'Terminé',
    },
    triggerLabel: "Taille du texte, contraste et langue",
    aa: "Aa",
    textSize: "Taille du texte",
    smallest: "Texte le plus petit",
    smaller: "Texte plus petit",
    biggest: "Texte le plus grand",
    bigger: "Texte plus grand",
    highContrast: (on: boolean) => `Contraste élevé${NB}: ${on ? "activé" : "désactivé"}`,
    language: "Langue",
    display: "Affichage",
    highContrastLabel: "Contraste élevé",
    close: "Fermer",
  },

  welcome: {
    cancel: 'Annuler',
    personTitle: "Qui dois-je vous dire d'appeler?",
    /** Warm boards (issue 236): the Welcome hero. Builder's Canadian French; flagged false until the reviewer passes it. */
    hero: {
      eyebrow: "Pour des appels en toute tranquillité",
      title: "Vos notes pour chaque appel.",
      body: "Mettez l'appel sur le haut-parleur. Je note ce qui se dit et je vous préviens si ça ressemble à une fraude.",
      privacy: "Rien n'est enregistré. Les notes restent sur cet appareil.",
    },
    title: "Bienvenue dans My Call Helper",
    howTitle: "Comment ça marche",
    steps: {
      speaker: "Pendant un appel, activez le haut-parleur de votre téléphone.",
      press: { before: "Placez le téléphone près de cet écran et appuyez sur ", bold: "Écouter", after: "." },
      notes: "J'écrirai des notes pendant que vous parlez et je vous avertirai si l'appel ressemble à une fraude.",
    },
    goodToKnowTitle: "Bon à savoir",
    goodToKnow: {
      sent: "Ce que j'entends est envoyé par Internet pour que je puisse écrire des notes. Je ne garde pas l'audio.",
      storageWide:
        "Vos notes sont gardées sur cet ordinateur ou cette tablette seulement. Si vous effacez l'historique de votre navigateur, elles seront supprimées.",
      storagePhone:
        "Vos notes sont gardées sur ce téléphone seulement. Si vous effacez l'historique de votre navigateur, elles seront supprimées.",
      mistakes:
        "Je peux me tromper. Si vous avez un doute sur un appel, raccrochez et rappelez à un numéro de confiance, comme celui de votre facture ou de votre carte bancaire.",
    },
    sayThisTitle: "Dites ceci quand vous commencez l'écoute",
    sayThisNote: "Certains endroits l'exigent. Un fraudeur pourrait raccrocher en l'entendant.",
    helperTitleLive: "Quelqu'un que je peux avertir pour vous",
    helperIntroLive: "Si un appel ressemble à une fraude, j'enverrai un courriel à cette personne pour qu'elle prenne de vos nouvelles.",
    helperTitleOff: "Quelqu'un à appeler en cas d'inquiétude",
    helperIntroOff:
      "Si un appel ressemble à une fraude, je vous rappellerai d'appeler cette personne. Je ne peux pas encore lui envoyer de courriel pour vous.",
    optional: "(facultatif)",
    nameLabel: "Son nom",
    emailLabel: "Son courriel",
    emailLabelOptional: "Son courriel (facultatif)",
    phoneLabel: "Son numéro de téléphone (facultatif)",
    personFirstNameLabel: "Votre prénom (facultatif)",
    hints: {
      name: "Par exemple, Sarah",
      email: "Par exemple, nom@exemple.com",
      phone: "Pour pouvoir l'appeler",
      personFirstName: "Pour que cette personne sache que le courriel vous concerne",
    },
    firstNameOnlyError: "Veuillez d'abord ajouter son nom et son courriel. Votre prénom figure seulement dans le courriel qui lui est envoyé.",
    emailPlaceholder: "nom@exemple.com",
    nameError: "Veuillez ajouter son nom.",
    emailError: "Veuillez vérifier l'adresse courriel.",
    unreadableNameError: "Veuillez saisir son nom.",
    unreadableEmailError: "Veuillez saisir son adresse courriel.",
    unreadablePhoneError: "Veuillez saisir son numéro de téléphone.",
    unreadablePhoneLabel: "Son numéro de téléphone",
    saveError: "Je n'ai pas pu l'enregistrer. Veuillez réessayer.",
    unreadable: "Je n'ai pas pu lire les coordonnées de la personne que vous avez ajoutée. Elles n'ont pas été supprimées. Veuillez réessayer plus tard ou ajouter la personne de nouveau ici.",
    actionsLabel: "Enregistrer ou passer",
    saveChanges: "Enregistrer les changements",
    saveAndContinue: "Enregistrer et continuer",
    skip: "Passer pour l'instant",
    save: "Enregistrer",
    notNow: "Pas maintenant",
    /** Issue 278: builder's Canadian French; flagged false until the reviewer passes it. */
    front: {
      v5: {
        headline: "Mettez l'appel sur haut-parleur. J'écouterai et vous dirai si cela ressemble à une fraude.",
        privacyLine: "Gratuit. Aucune connexion. Je ne garde pas d'enregistrement. Vos notes sont gardées sur votre appareil.",
        startReal: "Commencer un vrai appel",
        example: "Exemple d'appel",
        exampleWarning: "Ce n'est pas un vrai avertissement. Voici ce que vous verriez lors d'un appel frauduleux.",
        exampleShort: "Pas un vrai avertissement",
        stopWhy: "On vous a demandé le code que la banque vous a envoyé par texto. Une vraie banque ne le demande jamais.",
        n1: "Dit qu'il s'appelle Kevin.",
        n2: "Dit qu'il travaille au service de prévention de la fraude de la banque.",
        n3: "Dit qu'il y a un débit de 480 $ chez un marchand d'électronique.",
        n4: "Dit que votre compte sera bloqué aujourd'hui.",
        n5: "Vous demande de lire le code que la banque vous a envoyé par texto.",
        statsTitle: "Les fraudes coûtent des milliards aux personnes âgées",
        whoListens: "Qui écoute",
        computer: "C'est un programme informatique qui écoute, pas une personne.",
        whoMade: "Qui a créé cet outil",
      },
      tagFree: "Gratuit",
      tag: "Aucun compte à créer. Fonctionne dans votre navigateur.",
      title: "Une aide calme qui écoute chaque appel avec vous.",
      lede: "Mettez l'appel sur haut-parleur. My Call Helper écrit ce qui se dit, et vous dit de raccrocher si ça ressemble à une fraude.",
      trySample: "Essayer un appel d'exemple",
      open: "Ouvrir My Call Helper",
      privacyLine: "Je ne garde pas d'enregistrement. Vos notes sont gardées sur votre appareil.",
      sceneAlt: "Une table de cuisine : une tablette avec des notes, un téléphone sur haut-parleur, une tasse, des lunettes et une photo de famille près d'une fenêtre.",
      mock: {
        listening: "À l'écoute · 04:12",
        ok: "✓ Aucun signe d'alerte",
        notesTab: "Notes",
        everythingTab: "Tous les mots",
        n1: "L'appelant dit qu'il fait partie de l'équipe antifraude de la banque.",
        n2: "Il dit qu'il y a un achat de 480 $ dans un magasin d'électronique.",
        n3: "Vous avez dit ne pas avoir fait cet achat.",
        n4: "Il demande de confirmer votre nom complet et votre date de naissance.",
        stopWord: "ARRÊT",
        stopHang: "Raccrochez maintenant.",
        stopWhy: "Il a demandé le code que la banque vous a envoyé par texto.",
        stopCall: "Appeler Sarah",
      },
      toolLabel: "L'outil",
      toolTitle: "My Call Helper",
      toolLedeBold: "De l'aide au téléphone, en gros caractères.",
      toolLede: "Mettez l'appel sur haut-parleur près d'un iPad ou d'un ordinateur et appuyez sur Écouter. Les notes s'affichent en mots simples pendant que vous parlez. Si l'appelant demande un code, des cartes-cadeaux ou le contrôle de votre écran, un ARRÊT rouge vous dit de raccrocher.",
      points: {
        free: "Gratuit. Aucun compte ni mot de passe.",
        sent: "Ce que vous entendez est envoyé par Internet pour écrire les notes et repérer les fraudes. Les notes sont gardées sur votre appareil, et je ne garde pas d'enregistrement.",
        big: "Texte jusqu'à deux fois plus gros, et un mode contraste élevé.",
      },
      trySampleFirst: "Essayer d'abord un appel d'exemple",
      whyLabel: "Pourquoi c'est important",
      whyTitle: "La fraude par téléphone coûte des milliards aux personnes aînées",
      stats: {
        fbi: {
          value: "7,7 milliards $\u00a0US",
          label: "perdus par les Américains de 60 ans et plus en 2025, environ 60 % de plus qu'en 2024.",
          source: "FBI Internet Crime Complaint Center, selon l'AARP",
          href: "https://www.aarp.org/money/scams-fraud/fbi-ftc-report-2025-losses",
        },
        ftcTotal: {
          value: "Jusqu'à 81,5 milliards $\u00a0US",
          label: "le coût possible de la fraude pour les Américains âgés en 2024, en comptant les pertes jamais signalées.",
          source: "Rapport de la FTC au Congrès, décembre 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        ftcPhone: {
          value: "2\u00a0210 $\u00a0US",
          label: "la perte médiane des personnes aînées quand la fraude commence par un appel. Sur les réseaux sociaux, c'est 650 $\u00a0US.",
          source: "Rapport de la FTC au Congrès, décembre 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        cafc: {
          value: "5 à 10 %",
          label: "des fraudes au Canada sont signalées. Malgré cela, les pertes déclarées ont atteint 704 millions de dollars canadiens en 2025.",
          source: "Centre antifraude du Canada, mars 2026",
          href: "https://antifraudcentre-centreantifraude.ca/news-nouvelles/2026/2026-03-06-fra.htm",
        },
      },
      sourceLabel: "Source :",
      howLabel: "Comment ça marche",
      howTitle: "Trois petites étapes",
      steps: {
        speaker: "Pendant un appel, mettez votre téléphone sur haut-parleur.",
        pressBefore: "Placez le téléphone près de cet écran et appuyez sur ",
        pressBold: "Écouter",
        pressAfter: ".",
        notes: "J'écris des notes pendant que vous parlez et je vous avertis si ça ressemble à une fraude.",
      },
      privacyLabel: "Confidentialité",
      privacyTitle: "Ce qui arrive à ce que vous dites",
      privacy: {
        saved: "Vos notes sont gardées sur cet ordinateur, cette tablette ou ce téléphone. Si vous effacez l'historique du navigateur, elles sont supprimées. Si vous avez ajouté une personne, mes courriels à cette personne peuvent citer l'appel.",
        mistakes: "Je peux faire des erreurs. En cas de doute sur un appel, raccrochez et rappelez à un numéro de confiance, comme celui sur votre facture ou votre carte bancaire.",
      },
      lostTitle: "Si vous avez perdu de l'argent",
      lostBody: "Nous donnons des renseignements généraux, pas des conseils juridiques ou financiers. Si vous avez perdu de l'argent, communiquez avec votre banque, puis signalez la fraude :",
      us: {
        label: "États-Unis :",
        before: "signalez-la sur",
        link: "ReportFraud.ftc.gov",
        middle: "ou appelez la ligne d'aide AARP Fraud Watch au",
        phone: "1-877-908-3360",
      },
      ca: {
        label: "Canada :",
        before: "Centre antifraude du Canada au",
        phone: "1-888-495-8501",
      },
    },
    onboarding: {
      headline: "Je vous préviens quand un appel ressemble à une fraude.",
      subline:
        "Mettez votre téléphone sur haut-parleur à côté de cet écran. Si l'appelant demande de l'argent, un code ou des cartes-cadeaux, j'affiche ARRÊT.",
      realCall: "L'utiliser pour un vrai appel",
      privacy: "Gratuit. Je ne garde pas d'enregistrement.",
      howTitle: "Comment ça marche",
      rows: {
        speaker: {
          title: "Téléphone sur haut-parleur",
          line: "Gardez cette page ouverte à côté du téléphone.",
        },
        notes: {
          title: "Je note l'appel par écrit",
          line: "En gros caractères et en mots simples, pendant l'appel.",
        },
        stop: {
          title: "Raccrochez si vous voyez ARRÊT",
          line: "Puis appelez une personne de confiance.",
        },
      },
    },
  },

  myCalls: {
    v5: {
      person: "Votre personne de confiance",
      personUnreadable: "Je n’ai pas pu lire qui vous avez enregistré",
      waiting: "en attente de sa réponse",
      yes: "a dit oui",
      no: "a dit non",
      emptyTitle: "Aucun appel pour le moment",
      readFailedTitle: "Je n'ai pas pu lire vos appels",
      readFailed: "Ils se trouvent peut-être encore sur cet appareil. Veuillez réessayer.",
      saving: "Sauvegarde en cours…",
      search: "Rechercher",
      close: "Fermer",
      add: "Ajouter",
    },
    startListening: "Écouter",
    onCallTip:
      "Vous êtes en appel? Veuillez activer le haut-parleur de votre téléphone, le placer près de cet écran, puis appuyer sur Écouter.",
    yourHelper: `Votre personne-ressource${NB}:`,
    /** Warm boards (issue 236): builder's French; flagged false until the reviewer passes it. */
    personAdd: "Ajouter quelqu'un à appeler",
    personAddCall: "Si un appel ressemble à une fraude, je vous dirai de l'appeler.",
    personAddEmail: "Si un appel ressemble à une fraude, je lui enverrai un courriel.",
    personSavedCall: "La personne à appeler si un appel ressemble à une fraude.",
    personSavedEmail: "La personne à qui écrire si un appel ressemble à une fraude.",
    // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
    waitingConsent: (name: string) => `J'attends le oui de ${name}. D'ici là, je ne lui écris que si un appel ressemble à une fraude.`,
    saidNo: (name: string) => `${name} a demandé à ne pas recevoir de courriels. Je vous dirai quand même de l'appeler.`,
    change: "Modifier",
    noHelper: "Aucune personne-ressource.",
    addHelper: "Ajouter une personne-ressource",
    title: "Mes appels",
    howToUse: "Comment l'utiliser",
    searchLabel: "Trouver un appel",
    searchHint: "Par exemple, médecin",
    searchClear: "Effacer",
    searchCancel: "Annuler",
    noMatch: (query: string) => `Aucun appel ne correspond à «${NB}${query}${NB}».`,
    empty: "Aucun appel pour l'instant. Quand vous appuierez sur Écouter, vos appels apparaîtront ici.",
    trySample: "Essayer un appel d'exemple",
    sampleTitle: "Appel d'exemple",
    untitled: "Appel",
    /** Issue 394: builder draft Canadian French; flagged false until reviewed. */
    deleteAllCalls: "Supprimer tous les appels",
    deleteAllTitle: "Supprimer tous vos appels?",
    deleteAllLine: (n: number) =>
      `Cela supprime les ${plural(n, "appel", "appels")} et leurs notes de cet appareil. C'est irréversible.`,
    /** Issue 394: one saved call. Builder draft; flags false. */
    deleteAllTitleOne: "Supprimer votre appel?",
    deleteAllLineOne: "Cela supprime votre appel et ses notes de cet appareil. C'est irréversible.",
    deleteAllKeep: "Garder mes appels",
    deleteAllKeepOne: "Garder mon appel",
    deleteAllConfirm: "Tout supprimer",
    deleteAllConfirmOne: "Supprimer",
    verdict: {
      ok: "Aucun signe d'alerte",
      careful: "Attention",
      stop: "Alerte à la fraude",
      none: "Rien entendu",
      notChecked: "Pas vérifié",
    },
  },

  allowMicrophone: {
    v5: {
      title: "Laissez-moi entendre l'appel",
      lead: "Quand vous appuierez sur le bouton, votre navigateur vous demandera d'utiliser le microphone. Veuillez appuyer sur ",
      how: "Comment je l'utilise",
    },
    step: "Étape 1 sur 2",
    title: "Laissez-moi entendre l'appel.",
    lead: {
      before: "Votre navigateur demandera d'utiliser le microphone. Appuyez sur ",
      bold: "Autoriser",
      after: ".",
    },
    drawingAsk: "Utiliser votre microphone",
    drawingBlock: "Bloquer",
    drawingAllow: "Autoriser",
    continue: "Autoriser le microphone",
    blocked: "Le microphone est bloqué. Veuillez appuyer sur l'icône à côté de l'adresse Web, activer le microphone, puis appuyer sur Réessayer.",
    blockedLink: "J'ai appuyé sur Bloquer par erreur",
  },

  pageScroll: {
    moreBelow: "Plus bas",
    notesBelow: "Notes plus bas",
  },

  problems: {
    pageTitle: "En cas de problème",
    tryAgain: "Réessayer",
    tryingAgain: "Nouvelle tentative…",
    retryFailed: "Il n'a pas redémarré — je suis désolé. Veuillez appuyer sur Réessayer.",
    a: {
      title: "Je suis désolé — je ne peux pas utiliser le microphone.",
      text: "Votre navigateur bloque le microphone. Veuillez appuyer sur la petite icône à gauche de l'adresse Web, choisir Autoriser pour le microphone, puis appuyer sur Réessayer.",
      rich: {
        before: "Votre navigateur bloque le microphone. Veuillez appuyer sur la petite icône à gauche de l'adresse Web, choisir ",
        bold: "Autoriser",
        after: " pour le microphone, puis appuyer sur Réessayer.",
      },
    },
    b: {
      title: "Je suis désolé — je ne trouve pas de microphone.",
      text: "Cet ordinateur ne semble pas avoir de microphone. Un ordinateur portable ou une tablette a habituellement un microphone intégré — pourriez-vous essayer avec l'un de ces appareils?",
    },
    c: {
      title: "J'ai perdu la connexion Internet",
      text: "Je ne peux pas vous conseiller pour le moment. Si vous avez un doute sur cet appel, veuillez raccrocher et rappeler à un numéro de confiance.",
    },
    d: {
      title: "Un problème est survenu de notre côté",
      text: "Je ne peux pas vous conseiller pour le moment. Si vous avez un doute sur cet appel, veuillez raccrocher et rappeler à un numéro de confiance.",
    },
    e: {
      title: "Ce navigateur ne peut pas écouter",
      text: "Pourriez-vous ouvrir cette page dans Chrome, Edge ou Safari?",
    },
    f: {
      title: "Le micro s'est arrêté",
      text: "Il s'est arrêté quand l'écran s'est verrouillé ou quand vous avez changé d'application. Veuillez appuyer sur Réessayer pour continuer l'écoute.",
    },
    goToMyCalls: "Aller à Mes appels",
  },

  callNotFound: {
    title: "Je suis désolé — je ne trouve pas cet appel.",
    text: "Les appels sont gardés seulement sur l'appareil qui les a entendus. Cet appel est peut-être sur un autre appareil.",
    goToMyCalls: "Aller à Mes appels",
  },

  notFound: {
    title: "Je ne trouve pas cette page.",
    line: "Cette page n'existe pas. Le lien est peut-être ancien ou mal tapé.",
  },

  // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
  helperConfirm: {
    agreeTitle: (person: string) => `Recevoir des courriels pour ${person}${NB}?`,
    agreeTitleNoName: "Recevoir ces courriels?",
    agreeLine: (person: string) => `Je vous écrirai seulement si un appel de ${person} ressemble à une fraude possible.`,
    agreeLineNoName: "Je vous écrirai seulement si un appel ressemble à une fraude possible.",
    yesButton: "Oui, écrivez-moi",
    noButton: "Non, merci",
    afterYes: "Merci",
    afterNo: "Vous ne recevrez aucun courriel",
    noLine: (person: string) => `Je ne vous écrirai pas au sujet des appels de ${person}. Si c'est une erreur, ouvrez l'invitation de nouveau et appuyez sur Oui.`,
    noLineNoName: "Je ne vous écrirai pas au sujet de ces appels. Si c'est une erreur, ouvrez l'invitation de nouveau et appuyez sur Oui.",
    loading: "Un moment, s'il vous plaît.",
    stopTitle: "Arrêter ces courriels?",
    stopLine: (person: string) => `Je ne vous écrirai plus au sujet des appels de ${person}.`,
    stopLineNoName: "Je ne vous écrirai plus au sujet de ces appels.",
    stopButton: "Arrêter ces courriels",
    stoppedTitle: "Vous ne recevrez plus aucun courriel",
    stoppedLine: (person: string) =>
      `Je ne vous écrirai plus au sujet des appels de ${person}. Si c'est une erreur, ouvrez l'invitation de nouveau et appuyez sur Oui.`,
    stoppedLineNoName:
      "Je ne vous écrirai plus au sujet de ces appels. Si c'est une erreur, ouvrez l'invitation de nouveau et appuyez sur Oui.",
    failedLine: "Je n'ai pas pu enregistrer votre réponse. Veuillez réessayer.",
    tryAgain: "Réessayer",
    expiredTitle: "Ce lien ne fonctionne plus",
    expiredLine: "Veuillez demander à la personne qui vous a ajouté de vous ajouter de nouveau.",
  },

  sampleEnd: {
    practice: "C'était un appel d'essai.",
    realLine: "Lors d'un vrai appel, je garde des notes comme celles-ci pour vous.",
    startReal: "L'utiliser pour un vrai appel",
    addPersonLine: "Avant un vrai appel, veuillez ajouter quelqu'un. Je pourrai alors vous dire de l'appeler.",
    addPersonLink: "Ajouter quelqu'un à appeler",
  },

  /** #326: draft, not reviewer-passed. */
  facts: {
    source: "Source :",
    checked: "· vérifié le {date}",
  },

  summary: {
    v5: {
      startReal: "Commencer un vrai appel",
      warningsTitle: "Signes d'alerte",
      aboutTitle: "Ce qui a été dit",
      practiceTitle: "C'était un appel d'essai",
      practiceBefore: "Lors d’un vrai appel, vous auriez vu ",
      practiceAfter: ".",
      emptyName: "Veuillez entrer un nom.",
    },
    writing: "Rédaction de votre résumé…",
    slowSaveIntro: "Je suis désolé — je n'ai pas pu écrire le résumé de cet appel.",
    slowSavePending: "Je suis toujours en train de sauvegarder ce qui a été dit. Veuillez donc garder cette page ouverte.",
    menuSavingReason: "Je suis toujours en train de sauvegarder cet appel. Veuillez réessayer dans un instant.",
    menuWritingReason: "Je suis toujours en train de rédiger le résumé. Veuillez réessayer dans un instant.",
    menuLostReadReason: "Il n’a pas été possible de sauvegarder une partie de cet appel, alors je ne peux pas le lire à voix haute.",
    menuLostEmailReason: "Il n’a pas été possible de sauvegarder une partie de cet appel, alors je ne peux pas l’envoyer par courriel.",
    checkingSavedTitle: "Je vérifie cet appel",
    checkingSavedBody: "Veuillez patienter un instant. Je vous montrerai ici ce que j’ai trouvé.",
    transcriptSaving: "Je suis toujours en train de sauvegarder ce qui a été dit. Veuillez garder cette page ouverte.",
    transcriptMissing: "Il manque peut-être une partie de ce qui a été dit. Je n'ai pas pu tout sauvegarder sur cet appareil.",
    slowSaveSaved: "Tout ce qui a été dit est conservé.",
    wordsSaveFailed: "Je suis désolé — je n'ai pas pu sauvegarder tout cet appel sur cet appareil, donc une partie de ce qui a été dit pourrait manquer. Je n'ai pas pu écrire de résumé.",
    showSavedWords: "Voir ce que j'ai sauvegardé",
    failed: "Je suis désolé — je n'ai pas pu écrire le résumé de cet appel. Tout ce qui a été dit est conservé.",
    showEverythingSaid: "Afficher tout ce qui a été dit",
    nothingHeard: "Je n'ai rien entendu pendant cet appel. Si vous parliez avec quelqu'un, veuillez réessayer en rapprochant le téléphone.",
    noWords: {
      heading: "Je n'ai rien entendu",
      line: "Je n'ai entendu aucun mot pendant cet appel, alors je ne peux pas vous dire s'il était sans danger. En cas de doute, veuillez appeler l'entreprise au numéro indiqué sur son site Web ou sur votre facture.",
      tip: "La prochaine fois, veuillez mettre votre téléphone sur haut-parleur, à côté de cet écran.",
    },
    unchecked: {
      heading: "Je n'ai pas pu vérifier cet appel",
      line: "J'ai entendu les mots, mais je n'ai pas pu y chercher des signes d'alerte. Veuillez lire « Tout ce qui s'est dit ». Si quelque chose vous a inquiété, veuillez appeler l'entreprise à un numéro de confiance.",
    },
    uncheckedPartly: {
      heading: "Je n'ai pas pu vérifier tout cet appel",
      line: "J’ai vérifié une partie de cet appel pour repérer les signes d’arnaque, mais je n’ai pas pu tout vérifier. Veuillez lire Tout ce qui a été dit. Si quelque chose vous a inquiété, veuillez appeler l’entreprise à un numéro auquel vous faites confiance.",
    },
    verdict: {
      ok: { heading: "Aucun signe d'alerte", body: "Rien dans cet appel ne ressemblait à une fraude." },
      careful: { heading: "Attention", body: "Certaines choses dans cet appel étaient des signes d'alerte. Voir plus bas." },
      stop: { heading: "Alerte à la fraude", body: "Cet appel ressemblait à une fraude.", hungUpExtra: "Vous avez raccroché. Bravo — merci de m'avoir fait confiance pour cet appel." },
    },
    hungUpMeta: "Vous avez raccroché",
    falseAlarmHeading: "Vous avez indiqué que cet avertissement était une fausse alerte. Merci de me l'avoir signalé.",
    bankTodo: "Si vous avez donné des renseignements, veuillez appeler votre banque au numéro inscrit sur votre carte.",
    callNameLabel: "Nom de l'appel",
    changeName: "Modifier le nom",
    more: "Plus",
    readAloud: "Lire à voix haute",
    stopReading: "Arrêter la lecture",
    tabsLabel: "Que voulez-vous afficher?",
    tabSummary: "Résumé",
    tabEverything: "Tout ce qui s'est dit",
    aboutTitle: "De quoi parlait l'appel",
    warningsTitle: "Signes d'alerte que j'ai entendus",
    moreWarnings: (n: number) => `Et ${n} ${n <= 1 ? "autre" : "autres"} dans Tout ce qui s'est dit`,
    todoTitle: "Que faire maintenant",
    deleteCall: "Supprimer cet appel",
    deleteConfirmText: "Voulez-vous vraiment supprimer cet appel? C'est irréversible.",
    deleteConfirm: "Supprimer",
    deleteKeep: "Le garder",
    cancelRename: "Annuler",
    renameFailed: "Impossible d'enregistrer le nouveau nom — je suis désolé. Veuillez réessayer.",
    yourHelper: "votre personne-ressource",
  },

  helperEmail: {
    pleaseCall: (name: string) => `Appelez ${name}.`,
    summaryEmailed: (name: string, time: string) => `Envoyé par courriel à ${name} à ${time}`,
    summaryEmailedTo: (name: string) => `Envoyé par courriel à ${name}`,
    stopEmailed: (name: string, time: string) => `J'ai envoyé un courriel à ${name} à ${time}.`,
    emailing: (name: string) => `Envoi du courriel à ${name}…`,
    stopFailed: (name: string) => `Je n'ai pas pu envoyer de courriel à ${name}. Appelez ${name}.`,
    // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
    notConfirmed: (name: string) => `${name} a demandé à ne pas recevoir de courriels, alors je ne lui ai pas écrit.`,
    sendLabel: (name: string) => `Envoyer par courriel à ${name}`,
    sending: "Envoi…",
    sendFailed: "Échec de l'envoi. Réessayez.",
    sampleEmail: (name: string) => `Lors d'un vrai appel, j'enverrais un courriel à ${name} maintenant.`,
    sampleNoPerson: "Lors d'un vrai appel, je vous rappellerais d'appeler une personne de confiance.",
  },

  demo: {
    barTitle: "Appel d'exemple",
    title: "Commencez par un appel d'essai.",
    lede: "Vous entendrez un appel frauduleux inventé. Regardez-moi écrire des notes, puis afficher ARRÊT.",
    ticks: ["Environ une minute", "Il n'utilise pas votre microphone", "Il est conservé dans Mes appels comme exemple"],
    start: "Commencer l'appel d'essai",
    hint: "Montez le volume pour pouvoir l'entendre.",
  },

  listening: {
    heading: "Écoute de votre appel",
    listening: "À l'écoute",
    callInProgress: "Appel en cours",
    connecting: {
      title: "Je me prépare à écouter",
      line: "Connexion…",
      hint: "Cela prend quelques secondes.",
      tellThem: "Quand l'écoute commencera, veuillez leur dire que l'appel est enregistré.",
      slow: "Connexion en cours. Gardez cette page ouverte.",
      failedTitle: "Je n'ai pas pu commencer l'écoute",
      failedText: "Vérifiez votre connexion Internet, puis appuyez sur Réessayer.",
      tryAgain: "Réessayer",
      tryingAgain: "Nouvel essai…",
      goBack: "Retour",
      cancel: "Annuler",
      close: "Fermer",
    },
    stopButton: "Arrêter",
    hangUpRule: "Raccrochez si on vous demande un code, un mot de passe, un numéro de carte, des cartes-cadeaux ou votre écran.",
    /** V4 call screen (issue 318): fixed warning space, its calm tip card and the meta line. */
    v4: {
      watchFor: "À SURVEILLER",
      sayThisFirst: "DITES D'ABORD",
      watchCalm: "Si j'entends quelque chose, je vous le dirai ici même.",
      theySaid: "CE QU'ILS ONT DIT",
      metaSample: (date: string) => `Appel d'exemple · ${date}`,
      metaCall: (date: string) => date,
      stopped: "Écoute arrêtée",
      /** Issue 435: the app isn't hearing the call. The label and, in calm, the bottom bar. */
      notListening: "Pas à l'écoute",
      /** Issue 435: still hearing, but the advice is down. In calm, the bottom bar. */
      notChecking: "Pas de vérification",
      checking: "Vérification…",
      /** Issue 435: the row under Be careful and STOP. */
      cantHearNow: "Je n'entends pas l'appel en ce moment.",
      stop: {
        word: "ARRÊT",
        buzz: "1\u00a0vibration légère",
        notesBelow: "Vos notes sont toujours ci-dessous.",
      },
      after: {
        wellDone: "Vous avez raccroché. Bravo.",
        stillBelow: "Tout ce qu'ils ont dit est toujours ci-dessous.",
        countdown: (n: number) => `Résumé dans ${n} ${n === 1 ? "seconde" : "secondes"}`,
        waitTitle: "Le résumé attendra.",
        waitLine: "Ouvrez-le quand vous voulez.",
        opening: "Ouverture de votre résumé…",
        openingLine: "Vos notes l'accompagnent.",
        stayHere: "Rester ici",
        openNow: "Ouvrir maintenant",
        seeSummary: "Voir le résumé",
        hungUpNote: "Vous avez raccroché.",
        stoppedTitle: "J'ai arrêté d'écouter.",
        realTitle: "Votre appel",
      },
    },
    v5: {
      exitHelp: "Un instant, s'il vous plaît. Je vérifie les derniers mots, puis j'ouvrirai l'aide.",
      exitCalls: "Un instant, s'il vous plaît. Je vérifie les derniers mots, puis j'ouvrirai Mes appels.",
      callEnded: "Appel terminé",
      checkStopped: "J'ai cessé de vérifier les signes d'alerte",
      checkStoppedLine: "J'entends toujours l'appel, mais je ne peux pas vous avertir pour le moment. Veuillez faire attention.",
      calmTitle: "Aucun signe d'alerte pour le moment",
      calmRule: "Si on vous demande un code, un mot de passe, un numéro de carte, des cartes-cadeaux ou de voir votre écran, veuillez raccrocher.",
      sayThis: "Dites d'abord ceci",
      notesTitle: "Ce qui a été dit",
      saidJustNow: "À l'instant",
      whatToDo: "Que faire",
      reconnecting: "Reconnexion…",
      quietFix: "Veuillez monter le volume du haut-parleur de votre téléphone ou rapprocher le téléphone.",
    },
    quietCard: {
      title: "Je n'entends pas l'appel",
      fix: "Montez le volume du haut-parleur ou rapprochez le téléphone.",
      why: "Je ne peux pas repérer de signes d'alerte tant que je ne l'entends pas.",
    },
    helpSheet: {
      title: "Si je n'entends pas l'appel",
      steps: [
        "Mettez votre téléphone sur haut-parleur.",
        "Montez le volume de votre téléphone.",
        "Placez le téléphone à côté de cet écran.",
        "Assurez-vous que cette page peut utiliser le microphone.",
      ],
      back: "Retour à l'appel",
      readAll: "Lire toute l'aide",
    },
    sessionStopped: {
      title: "J'ai arrêté d'écouter pour l'instant",
      startAgain: "Recommencer",
      max: "J'écoute pendant 45 minutes à la fois. Veuillez appuyer sur Recommencer pour continuer.",
      trust: "Si vous avez un doute sur cet appel, veuillez raccrocher et rappeler à un numéro de confiance.",
      quiet: `Je n'ai pas entendu d'appel pendant 10 minutes. Quand vous êtes en appel, veuillez appuyer sur Recommencer.`,
    },
    hearing: {
      hearing: "J'entends l'appel.",
      quiet: "Je n'entends pas encore l'appel. Pourriez-vous monter le volume du haut-parleur ou rapprocher le téléphone?",
    },
    wakeTip: `Conseil${NB}: gardez cet écran allumé pour que je puisse continuer d'écouter.`,
    notesSaved: "Vos notes sont gardées. Lisez-les après l'appel.",
    falseAlarmNote: "Vous avez indiqué que cet avertissement était une fausse alerte. Merci de me l'avoir signalé.",
    advice: {
      label: "Conseils",
      recordingLine: "Sachez que cet appel est enregistré.",
      recordingLineShort: "Cet appel est enregistré.",
      sayThis: `Dites ceci${NB}: `,
      sayThisFirst: `Dites d'abord${NB}: `,
      saidIt: "Je l'ai dit",
      calm: {
        title: { long: "Aucun signe d'alerte pour l'instant", short: "Aucun signe d'alerte" },
        line: "J'écoute. Parlez comme d'habitude.",
      },
      reference: {
        label: `Veuillez raccrocher si on vous demande${NB}:`,
        phone: {
          bold: "Veuillez raccrocher",
          after: " si on vous demande un code, un mot de passe, un numéro de carte, des cartes-cadeaux ou de voir votre écran.",
        },
        title: `Veuillez raccrocher si on vous demande${NB}:`,
        list: [
          "Un code envoyé par texto",
          "Votre mot de passe, NIP ou numéro de carte",
          "Des cartes-cadeaux, de la cryptomonnaie ou un virement",
          "De voir ou de contrôler votre écran",
        ],
      },
      careful: {
        title: "Attention",
        line: "Quelque chose dans cet appel est un signe d'alerte.",
        theySaid: `On vous a dit${NB}: `,
        todo: {
          long: "Ne donnez aucune information. Veuillez demander qui appelle et dites que vous rappellerez.",
          short: "Ne donnez aucune information.",
        },
      },
      stop: {
        // PM ruling on LANGUAGE-REVIEW Part 3, Q1: "ARRÊT" (the Quebec stop-sign word).
        word: "Cela ressemble à une fraude.",
        hangUp: { long: "Raccrochez maintenant.", short: "Raccrochez." },
        codes: { long: "Ne donnez aucun code. N'installez rien.", short: "Ne donnez aucun code." },
        hungUp: "J'ai raccroché",
        noCallBack: "Ne les rappelez pas.",
        saving: "Sauvegarde en cours…",
        call: { long: "Puis appelez ", short: "Appelez " },
        callSomeone: "Appelez une personne de confiance.",
        theyAsked: `On vous a demandé${NB}: `,
        theySaidLabel: "ILS ONT DIT",
        why: (why: string) => why,
        falseAlarm: "C'est une fausse alerte",
        falseAlarmShort: "Fausse alerte",
      },
    },
    notes: {
      label: "Notes",
      title: "Notes",
      chipNotes: "Notes ▾",
      chipEverything: "Tous les mots ▾",
      saidJustNow: "DIT À L'INSTANT",
      saidNothingYet: "Les mots s'écriront ici.",
      tabNotes: "Notes",
      tabEverything: "Tous les mots",
      everythingLabel: "Tout ce qui a été dit",
      voicesNote: "Je ne peux pas distinguer les voix sur un haut-parleur, alors je ne dis pas qui a dit quoi.",
      empty: "Les notes apparaîtront ici pendant la conversation.",
      saveFailed: "Je ne peux pas enregistrer les notes sur cet appareil en ce moment. Je continue d'écouter et je vous avertirai au besoin.",
    },
  },

  email: {
    named: {
      subjectStop: "{personName} a reçu un avertissement lors d'un appel téléphonique",
      subjectSummary: "Un résumé de l'appel téléphonique de {personName}",
      opening:
        "{personName} a indiqué votre adresse comme personne-ressource dans My Call Helper, un outil gratuit de l'AI Braintrust Foundation qui prend des notes pendant les appels téléphoniques et met en garde contre la fraude. C'est pourquoi vous recevez ce courriel.",
      happenedStop: "Lors d'un appel téléphonique le {time} (heure de {personName}), My Call Helper lui a dit d'arrêter et de raccrocher.",
      happenedCareful: "Lors d'un appel téléphonique le {time} (heure de {personName}), My Call Helper lui a dit de faire attention.",
      happenedOk:
        "{personName} vous a envoyé un résumé d'un appel téléphonique du {time} (heure de {personName}). My Call Helper n'a trouvé aucun signe d'alerte.",
      whatToDo:
        "Appelez {personName} au numéro que vous avez déjà. Demandez-lui si tout va bien, et si un paiement a été fait ou si des codes ou des mots de passe ont été donnés. Si c'est le cas, aidez {personName} à appeler sa banque au numéro inscrit au dos de sa carte. My Call Helper ne fait que prendre des notes et avertir. Il ne peut pas savoir si un paiement a été fait ou si quelque chose a été donné.",
      toStop: "Pour ne plus recevoir ces courriels, demandez à {personName} de vous retirer comme personne-ressource dans My Call Helper.",
      reasonAdvice: `My Call Helper a dit à {personName}${NB}: «${NB}{reasonWhy}${NB}»`,
    },
    noName: {
      subjectStop: "Un avertissement de My Call Helper au sujet d'un appel téléphonique",
      subjectSummary: "Un résumé de My Call Helper au sujet d'un appel téléphonique",
      opening:
        "Une personne a indiqué votre adresse comme personne-ressource dans My Call Helper, un outil gratuit de l'AI Braintrust Foundation qui prend des notes pendant les appels téléphoniques et met en garde contre la fraude. C'est pourquoi vous recevez ce courriel.",
      happenedStop: "Lors d'un appel téléphonique le {time} (heure de cette personne), My Call Helper a dit à la personne qui a indiqué votre adresse d'arrêter et de raccrocher.",
      happenedCareful: "Lors d'un appel téléphonique le {time} (heure de cette personne), My Call Helper a dit à la personne qui a indiqué votre adresse de faire attention.",
      happenedOk:
        "Une personne qui a indiqué votre adresse comme personne-ressource vous a envoyé un résumé d'un appel téléphonique du {time} (heure de cette personne). My Call Helper n'a trouvé aucun signe d'alerte.",
      whatToDo:
        "Appelez la personne qui a indiqué votre adresse, au numéro que vous avez déjà. Demandez-lui si tout va bien, et si un paiement a été fait ou si des codes ou des mots de passe ont été donnés. Si c'est le cas, aidez-la à appeler sa banque au numéro inscrit au dos de sa carte. My Call Helper ne fait que prendre des notes et avertir. Il ne peut pas savoir si un paiement a été fait ou si quelque chose a été donné.",
      toStop: "Pour ne plus recevoir ces courriels, demandez à la personne qui a indiqué votre adresse de vous retirer comme personne-ressource dans My Call Helper.",
      reasonAdvice: `My Call Helper lui a dit${NB}: «${NB}{reasonWhy}${NB}»`,
    },
    verdictLine: {
      stop: "Alerte à la fraude. Cet appel ressemblait à une fraude.",
      careful: "Attention. Certaines choses dans cet appel étaient des signes d'alerte.",
    },
    headingHappened: "Ce qui s'est passé",
    headingWhy: "Pourquoi cet avertissement",
    headingWhatToDo: "Ce que vous pouvez faire",
    headingReal: "Comment savoir que ce courriel est authentique",
    sentTheMoment: "My Call Helper a envoyé ce courriel dès que l'avertissement est apparu.",
    summaryAbout: `De quoi parlait l'appel${NB}: {summaryTitle}`,
    reasonQuote: `La personne qui appelait a dit${NB}: «${NB}{reasonQuote}${NB}»`,
    real: "Ce courriel ne contient aucun lien ni aucune pièce jointe. My Call Helper ne vous demande jamais d'argent, de code ni de mot de passe. Si un courriel qui ressemble à celui-ci vous demande l'un de ces éléments, n'y répondez pas.",
    /** Voir realAsk en anglais : l'avertissement sans la première phrase. */
    realAsk: "My Call Helper ne vous demande jamais d'argent, de code ni de mot de passe. Si un courriel qui ressemble à celui-ci vous demande l'un de ces éléments, n'y répondez pas.",
    utcZone: "UTC (heure universelle)",
    removedWebAddress: "[adresse Web supprimée]",
    removedEmailAddress: "[adresse courriel supprimée]",
    removedNumber: "[numéro supprimé]",
  },

  /** Issue 344: builder draft Canadian French; flagged false until reviewed. */
  privacyNotice: {
    sent: "Le son et les mots de votre appel sont envoyés par Internet à OpenAI et à Fireworks, pour que je puisse écrire les notes et repérer les fraudes. Je ne garde pas d'enregistrement.",
    why: "Nous avons besoin de ces renseignements pour vous protéger. Nous utilisons ces données pour nous améliorer, et nous les utilisons à des fins éthiques seulement.",
    who: "Le son va à OpenAI, qui le transforme en mots. Les mots vont à Fireworks, ou à OpenAI si Fireworks ne répond pas. Chaque entreprise a ses propres règles sur ce qu'elle garde. J'envoie aussi à OpenAI un code aléatoire chaque fois que vous ouvrez l'application, pour qu'ils puissent aider à prévenir les abus. Le code ne dit pas qui vous êtes.",
    improve: "Pour m'améliorer, je note combien de temps chaque vérification a pris et si elle a fonctionné, jamais vos mots.",
  },

  /** Issue 283 / 279: builder draft Canadian French; flagged false until reviewed. */
  help: {
    tryIt: 'Essayez',
    label: "Aide",
    title: "Questions",
    heading: "AIDE",
    frontLink: "Des questions? Lire l'aide",
    moreAboutPrivacy: "En savoir plus sur la confidentialité",
    moreHelp: "Plus d'aide",
    stillStuck: "Encore besoin d'aide? Demandez à votre personne de confiance ou essayez un appel d'exemple pour voir comment ça fonctionne.",
    addMyPerson: "Ajouter quelqu’un à appeler",
    backLabel: "Retour",
    items: {
      start: {
        q: "Comment commencer?",
        p1: "Mettez votre téléphone sur haut-parleur et posez-le près de cet écran.",
        p2: { before: "Appuyez sur ", bold1: "Écouter", mid: ". Quand votre navigateur le demande, appuyez sur ", bold2: "Autoriser", after: "." },
        p3: "Parlez comme d'habitude. Je note ce qui se dit.",
      },
      stop: {
        q: "Que signifie ARRÊT?",
        p1: "ARRÊT signifie que l'appel ressemble à une fraude. Raccrochez tout de suite.",
        p2: "Ne donnez aucun code, mot de passe, numéro de carte, carte-cadeau ni accès à votre écran.",
        p3: "Puis appelez une personne de confiance à un numéro que vous connaissez déjà.",
      },
      recorded: {
        q: "Est-ce enregistré?",
        p1: "Je ne garde pas d'enregistrement. J'écoute seulement pendant que cette page est ouverte.",
        p3: "Vos notes sont gardées sur cet appareil, dans ce navigateur, et nulle part ailleurs. Le navigateur peut quand même les effacer, par exemple si vous effacez l'historique de navigation ou si l'appareil n'a plus d'espace. Si vous avez ajouté une personne, mes courriels à cette personne peuvent citer l'appel. Ces courriels passent par une entreprise appelée Resend.",
        // Issue 328 PR (2), builder draft, not reviewed: English source in en.ts.
        p4: "Pour envoyer ces courriels, j'utilise un service appelé Resend. Il garde leur adresse pour qu'ils puissent dire oui ou arrêter les courriels à tout moment.",
        sayThisIntro: `Comme j'écris ce qui se dit, au début d'un appel, je vous demanderai de dire${NB}: `,
      },
      person: {
        q: "Comment ajouter quelqu’un à appeler?",
        p1: { before: "Allez dans ", bold1: "Mes appels", mid: " et appuyez sur ", bold2: "Ajouter quelqu'un à appeler", after: ", sous le titre." },
        p2: { before: "Entrez son nom et son courriel, puis appuyez sur ", bold: "Enregistrer", after: "." },
        p3: "Si un appel ressemble à une fraude, je lui envoie un courriel pour que cette personne prenne de vos nouvelles.",
      },
      cost: {
        q: "Est-ce payant?",
        p1: "Non. C'est gratuit, et vous n'avez pas besoin de compte.",
      },
      cantHear: {
        q: "Et si l'application n'entend pas l'appel?",
        p1: "Montez le volume du haut-parleur ou rapprochez le téléphone de cet écran.",
        p2: "Je ne peux pas repérer de signes d'alerte tant que je n'entends pas l'appel.",
      },
      whoMade: {
        q: "Qui a créé cet outil?",
        p1: "Cet outil est créé par Hold On, Check First, et il fait partie de l'AI Braintrust Foundation.",
        p2: "La fondation est canadienne. Pour en savoir plus sur Hold On, Check First, visitez holdoncheckfirst.org.",
      },
    },
  },
};
