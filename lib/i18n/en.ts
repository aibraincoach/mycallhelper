// Slice 49 (issue 14), phase (a): every English word the app shows, in one place.
// This file is the source of truth; later languages are typed `Messages` (see
// index.ts), so a missing or extra key is a compile error.
//
// Rules for this file:
// - Same words as before the move, character for character (curly quotes,
//   apostrophes, the ellipsis "…" and the middle dot "·" included).
// - Where a sentence has bold words inside it, it is split into before / bold /
//   after, with the spaces kept in the parts, so the markup stays as it was.
// - Long and short wordings (the fit steps and the 175%/200% short wording)
//   are `long` / `short` pairs.
// - Plurals and sentences with a value in them are small functions.

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const en = {
  meta: {
    title: "My Call Helper",
    description: "Notes and scam warnings while you're on a phone call.",
  },

  /** Phase (b): how this language writes dates, quotes and colons. */
  format: {
    /** The Intl locale for dates and times. Empty: the browser's own (English keeps its old look). */
    locale: "",
    /** A quoted phrase on screen. */
    quote: (text: string) => `“${text}”`,
    quoteOpen: "“",
    quoteClose: "”",
    /** A colon after a word or a name (French puts a no-break space before it). */
    colon: ":",
  },

  /** Day words and lengths used on My calls, the summary and the listening pill. */
  time: {
    today: "Today",
    yesterday: "Yesterday",
    /** The summary facts line: "Today, 10:30 AM · 6 minutes". */
    callFacts: (day: string, time: string, minutes: number) => `${day}, ${time} · ${plural(minutes, "minute", "minutes")}`,
    /** A My calls row: "Today 10:30 AM · 6 min" (dayPrefix is "Today ", "Yesterday " or ""). */
    rowMeta: (dayPrefix: string, time: string, minutes: number) => `${dayPrefix}${time} · ${minutes} min`,
    v5RowMeta: (time: string, minutes: number) => `${time} · ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
    /** The listening pill's accessible name: "Listening, 4 minutes 12 seconds". */
    spokenElapsed: (prefix: string, minutes: number, seconds: number) =>
      `${prefix}, ${minutes ? `${plural(minutes, "minute", "minutes")} ` : ""}${plural(seconds, "second", "seconds")}`,
  },

  topBar: {
    appName: "My Call Helper",
    site: "mycallhelper.vercel.app",
    myCalls: "My calls",
    /** Issue 282: the round back button on the saved call screen. */
    backToMyCalls: "Back to My calls",
    /** The pill words; the space after the dot is part of them. */
    listeningWord: "Listening · ",
    sampleLong: "Sample call · ",
    sampleShort: "Sample · ",
    spokenListening: "Listening",
    spokenSample: "Sample call",
    stopListening: "Stop listening",
    saving: "Saving…",
    /** Slice 47: the pill words while a problem is on; the space after the dot is part of them. */
    problemWord: "Problem · ",
    spokenProblem: "Problem",
    /** Slice 37 Part B: the pill while listening has stopped itself; the space after the dot is part of it. */
    stoppedWord: "Stopped · ",
    spokenStopped: "Stopped",
  },

  textControls: {
    v5: {
      preview: 'This is how big the words will be.',
      smaller: 'Smaller', bigger: 'Bigger',
      step: (n: number) => `Size ${n} of 5`,
      smallestReason: 'This is the smallest size.', largestReason: 'This is the largest size.',
      done: 'Done',
    },
    triggerLabel: "Text size, contrast, and language",
    aa: "Aa",
    textSize: "Text size",
    smallest: "Smallest text",
    smaller: "Smaller text",
    biggest: "Biggest text",
    bigger: "Bigger text",
    highContrast: (on: boolean) => `High contrast: ${on ? "On" : "Off"}`,
    /** Phase (b): the language row's label (each language's own name is in index.ts). */
    language: "Language",
    display: "Display",
    highContrastLabel: "High contrast",
    /** Item 8: the Display sheet's round close button and the muted text-size value. */
    close: "Close",
  },

  welcome: {
    cancel: 'Cancel',
    /** Warm boards (issue 239, designer 05:41Z): the person screen title (Welcome edit mode). */
    personTitle: "Who should I tell you to call?",
    /** Warm boards (issue 236): the Welcome hero. Designer's words. */
    hero: {
      eyebrow: "Made for calm phone calls",
      title: "Your notes for every phone call.",
      body: "Put the call on speaker. I write down what's said, and I tell you if it sounds like a scam.",
      privacy: "Nothing is recorded. Notes stay on this device.",
    },
    title: "Welcome to My Call Helper",
    howTitle: "How it works",
    steps: {
      speaker: "When you're on a phone call, turn on the speaker on your phone.",
      press: { before: "Put the phone next to this screen and press ", bold: "Start listening", after: "." },
      notes: "I'll write notes as you talk and warn you if it sounds like a scam.",
    },
    goodToKnowTitle: "Good to know",
    goodToKnow: {
      sent: "What I hear is sent over the internet so I can write notes. I don't keep the recording.",
      storageWide: "Your notes are saved on this computer or tablet only. If you clear your browser's history, they're deleted.",
      storagePhone: "Your notes are saved on this phone only. If you clear your browser's history, they're deleted.",
      mistakes:
        "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.",
    },
    sayThisTitle: "Say this when you start listening",
    sayThisNote: "Some places require it. A scammer may hang up when they hear it.",
    helperTitleLive: "Someone I can warn for you",
    helperIntroLive: "If a call sounds like a scam, I'll email this person so they can check on you.",
    helperTitleOff: "Someone to call if you're worried",
    helperIntroOff: "If a call sounds like a scam, I'll remind you to call this person. I can't email them for you yet.",
    optional: "(optional)",
    nameLabel: "Their name",
    emailLabel: "Their email",
    emailLabelOptional: "Their email (optional)",
    phoneLabel: "Their phone number (optional)",
    personFirstNameLabel: "Your first name (optional)",
    hints: {
      name: "For example, Sarah",
      email: "For example, name@example.com",
      phone: "So you can call them",
      /** Slice 53 (issue 171): the designer's words for the first-name hint. */
      personFirstName: "So they know the email is about you",
    },
    firstNameOnlyError: "Please add their name and email first. Your first name goes only in the email to them.",
    emailPlaceholder: "name@example.com",
    nameError: "Please add their name.",
    emailError: "Please check the email address.",
    unreadableNameError: "Please type their name.",
    unreadableEmailError: "Please type their email.",
    unreadablePhoneError: "Please type their phone number.",
    unreadablePhoneLabel: "Their phone number",
    saveError: "I couldn't save that. Please try again.",
    /** Issue 390 (designer, 2026-12-26): the saved helper could not be read. */
    unreadable: "I couldn't read the person you saved. They haven't been deleted. Please try again later, or add them again here.",
    actionsLabel: "Save or skip",
    saveChanges: "Save changes",
    saveAndContinue: "Save and continue",
    skip: "Skip for now",
    save: "Save",
    notNow: "Not now",
    /** Issue 278 (one-second test): literal headline, olive + outline pills, one STOP tablet screen. */
    /** The front page at /: the product overview from antiscamtools.tech (tag backup-pre-takedown-2026-12-21T0125),
        word for word. Owner order 2026-12-21: do not change this wording without the owner's written order.
        Only the Why it matters numbers are new. */
    front: {
      v5: {
        headline: "Put the call on speaker. I'll listen and tell you if it sounds like a scam.",
        privacyLine: "Free. No sign-in. I don't keep a recording. Your notes are saved on your device.",
        startReal: "Start a real call",
        example: "Example call",
        exampleWarning: "Not a real warning. This is what you'd see on a scam call.",
        exampleShort: "Not a real warning",
        stopWhy: "They asked for the code the bank texted you. A real bank never asks for it.",
        n1: "Says his name is Kevin.",
        n2: "Says he is from the bank's fraud team.",
        n3: "Says there is a $480 charge at an electronics store.",
        n4: "Says your account will be cut off today.",
        n5: "Asks you to read back the code the bank texted you.",
        statsTitle: "Scams cost older people billions",
        whoListens: "Who listens",
        computer: "A computer program does the listening, not a person.",
        whoMade: "Who made this",
      },
      tagFree: "Free",
      tag: "No sign-in. Works in your browser.",
      title: "A calm second pair of ears on every phone call.",
      lede: "Put the call on speaker. My Call Helper writes down what's said, and tells you to hang up if it sounds like a scam.",
      trySample: "Try a sample call",
      open: "Open My Call Helper",
      privacyLine: "I don't keep a recording. Your notes are saved on your device.",
      sceneAlt: "A kitchen table: a tablet showing notes, a phone on speaker, a cup, glasses and a family photo by a window.",
      mock: {
        listening: "Listening · 04:12",
        ok: "✓ No warning signs",
        notesTab: "Notes",
        everythingTab: "Everything said",
        n1: "The caller says he's from the bank's fraud team.",
        n2: "He says there's a charge of $480 at an electronics store.",
        n3: "You said you didn't make that purchase.",
        n4: "He asks you to confirm your full name and date of birth.",
        stopWord: "STOP",
        stopHang: "Hang up now.",
        stopWhy: "He asked for the code the bank texted you.",
        stopCall: "Call Sarah",
      },
      toolLabel: "The tool",
      toolTitle: "My Call Helper",
      toolLedeBold: "Help on the phone, in big type.",
      toolLede: "Put your call on speaker next to an iPad or laptop and press Start listening. Notes appear in plain words as you talk. If the caller asks for a code, gift cards or control of your screen, a red STOP tells you to hang up.",
      points: {
        free: "Free. No account and no login.",
        sent: "What you hear is sent over the internet to write the notes and check for scams. The notes are saved on your device, and I don't keep a recording.",
        big: "Text up to twice as big, and a high-contrast mode.",
      },
      trySampleFirst: "Try a sample call first",
      whyLabel: "Why it matters",
      whyTitle: "Scams by phone cost older people billions",
      stats: {
        fbi: {
          value: "$7.7 billion",
          label: "lost to scams by Americans aged 60 and older in 2025, about 60% more than in 2024.",
          source: "FBI Internet Crime Complaint Center, reported by AARP",
          href: "https://www.aarp.org/money/scams-fraud/fbi-ftc-report-2025-losses",
        },
        ftcTotal: {
          value: "Up to $81.5 billion",
          label: "what fraud may really have cost older Americans in 2024, counting losses nobody reported.",
          source: "FTC report to Congress, December 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        ftcPhone: {
          value: "$2,210",
          label: "the median loss for older adults when a scam starts with a phone call. On social media it's $650.",
          source: "FTC report to Congress, December 2025",
          href: "https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf",
        },
        cafc: {
          value: "5 to 10%",
          label: "of fraud in Canada is ever reported. Even so, Canadians reported losing 704 million Canadian dollars in 2025.",
          source: "Canadian Anti-Fraud Centre, March 2026",
          href: "https://antifraudcentre-centreantifraude.ca/news-nouvelles/2026/2026-03-06-eng.htm",
        },
      },
      sourceLabel: "Source:",
      howLabel: "How it works",
      howTitle: "Three small steps",
      steps: {
        speaker: "When you're on a phone call, turn on the speaker on your phone.",
        pressBefore: "Put the phone next to this screen and press ",
        pressBold: "Start listening",
        pressAfter: ".",
        notes: "I'll write notes as you talk and warn you if it sounds like a scam.",
      },
      privacyLabel: "Privacy",
      privacyTitle: "What happens to what you say",
      privacy: {
        saved: "Your notes are saved on this computer, tablet, or phone. If you clear your browser's history, they're deleted. If you've added a person, my emails to them can quote the call.",
        mistakes: "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.",
      },
      lostTitle: "If you've lost money",
      lostBody: "We give general information, not legal or financial advice. If you've lost money, contact your bank, then report it:",
      us: {
        label: "US:",
        before: "report at",
        link: "ReportFraud.ftc.gov",
        middle: "or call the AARP Fraud Watch helpline at",
        phone: "1-877-908-3360",
      },
      ca: {
        label: "Canada:",
        before: "Canadian Anti-Fraud Centre at",
        phone: "1-888-495-8501",
      },
    },
    onboarding: {
      headline: "I warn you when a phone call is a scam.",
      subline:
        "Put your phone on speaker next to this screen. If the caller asks for money, a code or gift cards, I show STOP.",
      realCall: "Start on a real call",
      privacy: "Free. I don't keep a recording.",
      howTitle: "How it works",
      rows: {
        speaker: {
          title: "Phone on speaker",
          line: "Keep this page open next to the phone.",
        },
        notes: {
          title: "I write the call down",
          line: "Big, plain words, written as the call goes.",
        },
        stop: {
          title: "Hang up on STOP",
          line: "Then call someone you trust.",
        },
      },
    },
  },

  myCalls: {
    v5: {
      person: "Your person",
      personUnreadable: "I couldn't read who you saved",
      waiting: "waiting for their yes",
      yes: "said yes",
      no: "said no",
      emptyTitle: "No calls yet",
      readFailedTitle: "I couldn't read your calls",
      readFailed: "They may still be on this device. Please try again.",
      saving: "Saving…",
      search: "Search",
      close: "Close",
      add: "Add",
    },
    startListening: "Start listening",
    onCallTip: "On a call? Please turn on your phone's speaker, put it next to this screen, then press Start listening.",
    yourHelper: "Your helper:",
    /** The brown row says what the person is for. */
    personAdd: "Add someone to call",
    personAddCall: "If a call sounds like a scam, I'll tell you to call them.",
    personAddEmail: "If a call sounds like a scam, I'll email them.",
    personSavedCall: "Your person to call if a call sounds like a scam.",
    personSavedEmail: "Your person to email if a call sounds like a scam.",
    /** Issue 328 PR (2), designer round 2 (b): while the helper hasn't answered. */
    waitingConsent: (name: string) => `Waiting for ${name}'s yes. Until then I only email them if a call looks like a scam.`,
    /** Issue 328 PR (2), designer round 2 (b): after the helper said no. */
    saidNo: (name: string) => `${name} asked not to get emails. I'll still tell you to call them.`,
    change: "Change",
    noHelper: "No helper set up.",
    addHelper: "Add a helper",
    title: "My calls",
    howToUse: "How to use this",
    searchLabel: "Find a call",
    searchHint: "For example, doctor",
    searchClear: "Clear",
    searchCancel: "Cancel",
    noMatch: (query: string) => `No calls match "${query}".`,
    empty: "No calls yet. When you press Start listening, your calls will appear here.",
    trySample: "Try a sample call",
    /** The row title of a sample call, and the title a new sample record is saved with. */
    sampleTitle: "Sample call",
    /** The row and summary title of a call with no title yet. */
    untitled: "Call",
    /** Issue 394: delete every saved call from My calls. */
    deleteAllCalls: "Delete all calls",
    deleteAllTitle: "Delete all your calls?",
    deleteAllLine: (n: number) =>
      `This deletes all ${n} calls and their notes from this device. You can't undo this.`,
    /** Issue 394: one saved call. Designer comment 8127022546. */
    deleteAllTitleOne: "Delete your saved call?",
    deleteAllLineOne: "This deletes your saved call and its notes from this device. You can't undo this.",
    deleteAllKeep: "Keep my calls",
    deleteAllKeepOne: "Keep my call",
    deleteAllConfirm: "Delete all",
    deleteAllConfirmOne: "Delete",
    verdict: {
      ok: "No warning signs",
      careful: "Be careful",
      stop: "Scam warning",
      /** Issue 420: a call where the app heard no words never looks safe. */
      none: "Nothing heard",
      /** Issue 378: a call that heard words but was never checked never looks safe. */
      notChecked: "Not checked",
    },
  },

  allowMicrophone: {
    v5: {
      title: "Let me hear the call",
      lead: "When you press the button, your browser will ask to use the microphone. Please press ",
      how: "How I use it",
    },
    /** Warm boards (issue 239): the Allow the microphone screen. Designer's words. */
    step: "Step 1 of 2",
    title: "Let me hear the call.",
    lead: {
      before: "Your browser will ask to use the microphone. Press ",
      bold: "Allow",
      after: ".",
    },
    drawingAsk: "Use your microphone",
    drawingBlock: "Block",
    drawingAllow: "Allow",
    continue: "Allow the microphone",
    blocked: "The microphone is blocked. Please press the icon next to the web address, turn the microphone on, then press Try again.",
    /** Mic step (board Missing-C frame 10): the underlined "Block" link. */
    blockedLink: "I pressed Block by mistake",
  },

  /** The pill where words scroll (issue 406), and on the calm screen where notes do (issue 444). */
  pageScroll: {
    moreBelow: "More below",
    notesBelow: "Notes below",
  },

  /** Packet §4.8, verbatim. a, b and e happen before listening; c and d while listening. */
  problems: {
    pageTitle: "When something goes wrong",
    tryAgain: "Try again",
    tryingAgain: "Trying again…",
    retryFailed: "It didn't start again — I'm sorry. Please press Try again.",
    a: {
      title: "I'm sorry — I can't use the microphone.",
      text: "Your browser is blocking the microphone. Please press the small icon to the left of the web address, choose Allow for Microphone, then press Try again.",
      /** The same text as shown, with "Allow" in bold. */
      rich: {
        before: "Your browser is blocking the microphone. Please press the small icon to the left of the web address, choose ",
        bold: "Allow",
        after: " for Microphone, then press Try again.",
      },
    },
    b: {
      title: "I'm sorry — I can't find a microphone.",
      text: "This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in — could you try one of those?",
    },
    c: {
      title: "I've lost the internet connection",
      text: "I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust.",
    },
    d: {
      title: "Something went wrong on our side",
      text: "I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust.",
    },
    e: {
      title: "This browser can't listen",
      text: "Could you open this page in Chrome, Edge, or Safari?",
    },
    f: {
      title: "The microphone stopped",
      text: "It stopped when the screen locked or you switched to another app. Please press Try again to keep listening.",
    },
    goToMyCalls: "Go to My calls",
  },

  callNotFound: {
    title: "I'm sorry — I can't find this call.",
    text: "Calls are saved only on the device that heard them, so this one may live on another screen.",
    goToMyCalls: "Go to My calls",
  },

  notFound: {
    title: "I can't find this page.",
    line: "This page isn't here. The link may be old or typed wrong.",
    /** Issue 282: the band below the 404 message. */
  },

  /**
   * Issue 328 PR (2): the helper's own answer page (/helper/confirm, link
   * token after "#"). Designer round 1 (agree) and round 2 (c) (stop);
   * the stop-before-press, failed and expired lines are provisional.
   * English only: fr and es stay unreviewed until the designer passes them.
   */
  helperConfirm: {
    agreeTitle: (person: string) => `Get emails for ${person}?`,
    agreeTitleNoName: "Get these emails?",
    agreeLine: (person: string) => `I'll email you only if one of ${person}'s calls looks like a scam.`,
    agreeLineNoName: "I'll email you only if a call looks like a scam.",
    yesButton: "Yes, email me",
    noButton: "No, thank you",
    afterYes: "Thank you",
    afterNo: "You won't get any emails",
    noLine: (person: string) => `I won't email you about ${person}'s calls. If this was a mistake, please open the invitation again and press Yes.`,
    noLineNoName: "I won't email you about these calls. If this was a mistake, please open the invitation again and press Yes.",
    loading: "One moment, please.",
    stopTitle: "Stop these emails?",
    stopLine: (person: string) => `I won't email you about ${person}'s calls again.`,
    stopLineNoName: "I won't email you about these calls again.",
    stopButton: "Stop these emails",
    stoppedTitle: "You won't get any more emails",
    stoppedLine: (person: string) =>
      `I won't email you about ${person}'s calls again. If this was a mistake, please open the invitation again and press Yes.`,
    stoppedLineNoName:
      "I won't email you about these calls again. If this was a mistake, please open the invitation again and press Yes.",
    /** Not ruled: keep marked for the designer's look at the pictures. */
    failedLine: "I couldn't save your answer. Please try again.",
    tryAgain: "Try again",
    expiredTitle: "This link doesn't work any more",
    expiredLine: "Please ask the person who added you to add you again.",
  },

  sampleEnd: {
    practice: "That was a practice call.",
    realLine: "On a real call, I save notes like these for you.",
    startReal: "Start on a real call",
    addPersonLine: "Before a real call, please add someone I can tell you to call.",
    addPersonLink: "Add someone to call",
  },

  /** #326: the source line under the Warning signs list on the saved call. */
  facts: {
    /** Before the linked domain. */
    source: "Source:",
    /** After the link; {date} is the day the page was checked. */
    checked: "· checked {date}",
  },

  summary: {
    v5: {
      startReal: "Start a real call",
      warningsTitle: "Warning signs",
      aboutTitle: "What was said",
      practiceTitle: "That was a practice call",
      practiceBefore: "In a real call, you'd have seen ",
      practiceAfter: ".",
      emptyName: "Please enter a name.",
    },
    writing: "Writing your summary…",
    /** Issue 77 R4 (design/failed-summary): the words are on the Everything-said tab, never on the Summary tab. */
    slowSaveIntro: "I'm sorry — I couldn't write a summary of this call.",
    slowSavePending: "I'm still saving what was said, so please keep this page open.",
    menuSavingReason: "I'm still saving this call. Please try again in a moment.",
    menuWritingReason: "I'm still writing the summary. Please try again in a moment.",
    menuLostReadReason: "Some of this call couldn't be saved, so I can't read it aloud.",
    menuLostEmailReason: "Some of this call couldn't be saved, so I can't email it.",
    checkingSavedTitle: "Checking this call",
    checkingSavedBody: "Please wait a moment. I'll show what I found here.",
    transcriptSaving: "I'm still saving what was said. Please keep this page open.",
    transcriptMissing: "Some of what was said may be missing. I couldn't save all of it on this device.",
    slowSaveSaved: "Everything that was said is saved.",
    wordsSaveFailed: "I'm sorry — I couldn't save all of this call on this device, so some of what was said may be missing. I couldn't write a summary.",
    showSavedWords: "Show what I saved",
    failed: "I'm sorry — I couldn't write a summary of this call. Everything that was said is saved.",
    showEverythingSaid: "Show everything that was said",
    /** Issue 77: a call where nothing was heard has no summary and nothing saved below (PM decision A). */
    nothingHeard: "I didn't hear anything on this call. If you were speaking with someone, please try again with the phone closer.",
    /** Issue 420: a call where the app heard no words never looks safe. */
    noWords: {
      heading: "I didn't hear anything",
      line: "I couldn't hear any words on this call, so I can't tell you if it was safe. If you're unsure, please call the company on the number on their website or your bill.",
      tip: "Next time, please put your phone on speaker, next to this screen.",
    },
    /** Issue 378 (designer, 2026-12-26): words heard, but no check and no summary answered. */
    unchecked: {
      heading: "I couldn't check this call",
      line: "I heard the words, but I couldn't check them for warning signs. Please read Everything said. If anything worried you, please call the company on a number you trust.",
    },
    /** A check answered, then later words were not checked. The line is the unchecked line. */
    uncheckedPartly: {
      heading: "I couldn't check all of this call",
      line: "I checked some of this call for warning signs, but I couldn't check all of it. Please read Everything said. If anything worried you, please call the company on a number you trust.",
    },
    verdict: {
      ok: { heading: "No warning signs", body: "Nothing in this call looked like a scam." },
      careful: { heading: "Be careful", body: "Some things in this call were warning signs. See below." },
      stop: { heading: "Scam warning", body: "This call sounded like a scam.", hungUpExtra: "You hung up. Well done — thank you for trusting me with this call." },
    },
    /** Hit list item 5: the meta line's last fact when the person hung up on the call. */
    hungUpMeta: "You hung up",
    /** Packet §4.6: the heading a call dismissed as a false alarm shows (PM decision, issue 85). */
    falseAlarmHeading: "You said this warning was a false alarm. Thank you for letting me know.",
    /** Packet §4.7: "Always, on a scam warning". Added by the app, never by the model. */
    bankTodo: "If you shared any information, please call your bank on the number on your card.",
    callNameLabel: "Call name",
    changeName: "Rename",
    /** Issue 282: the "⋯" menu button on the saved call screen. */
    more: "More",
    readAloud: "Read aloud",
    stopReading: "Stop reading",
    tabsLabel: "What to show",
    tabSummary: "Summary",
    tabEverything: "Everything said",
    aboutTitle: "What the call was about",
    warningsTitle: "Warning signs I heard",
    moreWarnings: (n: number) => `And ${n} more in Everything said`,
    todoTitle: "What to do now",
    deleteCall: "Delete this call",
    deleteConfirmText: "Delete this call? This can't be undone, so please be sure.",
    deleteConfirm: "Delete",
    deleteKeep: "Keep it",
    /** Slice 59 (issue 180): the name editor's buttons and error line. */
    cancelRename: "Cancel",
    renameFailed: "I couldn't save the new name — I'm sorry. Please try again.",
    /** Stands in for the helper's name when they have none. */
    yourHelper: "your helper",
  },

  helperEmail: {
    /** While the email is off, STOP says this when the helper has no phone number. */
    pleaseCall: (name: string) => `Call ${name}.`,
    summaryEmailed: (name: string, time: string) => `Emailed to ${name} at ${time}`,
    /** Hit list item 5: the saved call's meta line says only who it was emailed to. */
    summaryEmailedTo: (name: string) => `Emailed to ${name}`,
    /** Packet §4.6: "I emailed Sarah at 11:36." */
    stopEmailed: (name: string, time: string) => `I emailed ${name} at ${time}.`,
    emailing: (name: string) => `Emailing ${name}…`,
    stopFailed: (name: string) => `I couldn't email ${name}. Call them.`,
    /** Issue 328 PR (2), designer round 2 (b): the helper said no, so nothing went. */
    notConfirmed: (name: string) => `${name} asked not to get emails, so I didn't email them.`,
    sendLabel: (name: string) => `Email ${name}`,
    sending: "Sending…",
    sendFailed: "Couldn't send. Try again.",
    /** Issue 345: on a sample at STOP, the line takes the email line's place. */
    sampleEmail: (name: string) => `On a real call, I'd email ${name} now.`,
    /** Issue 345: on a sample at STOP with no person, in place of "Call someone you trust." */
    sampleNoPerson: "On a real call, I'd remind you to call someone you trust.",
  },

  demo: {
    barTitle: "Sample call",
    title: "Try a practice call first.",
    lede: "You'll hear a made-up scam call. Watch me write notes, then show STOP.",
    ticks: ["About one minute", "It doesn't use your microphone", "It's saved in My calls as a sample"],
    start: "Start the practice call",
    hint: "Turn your volume up so you can hear it.",
  },

  listening: {
    heading: "Listening to your call",
    /** Issue 282 audit item 2: the live title when the caller is not known. */
    listening: "Listening",
    callInProgress: "Call in progress",
    /** Designer connecting state (4:02Z): shown while the session connects, before "Call in progress". */
    connecting: {
      title: "Getting ready to listen",
      line: "Connecting…",
      hint: "This takes a few seconds.",
      /** Issue 466: a real call only, so the Say this first card is no surprise. */
      tellThem: "When it starts, please tell them the call is being recorded.",
      slow: "Still connecting. Keep this page open.",
      failedTitle: "I couldn't start listening",
      failedText: "Check your internet, then press Try again.",
      tryAgain: "Try again",
      tryingAgain: "Trying again…",
      goBack: "Go back",
      cancel: "Cancel",
      close: "Close",
    },
    stopButton: "Stop",
    hangUpRule: "Hang up if they ask for a code, a password, a card number, gift cards, or your screen.",
    /** V4 call screen (issue 318): fixed warning space, its calm tip card and the meta line. */
    v4: {
      watchFor: "WHAT TO WATCH FOR",
      sayThisFirst: "SAY THIS FIRST",
      watchCalm: "If I hear something, I'll tell you right here.",
      theySaid: "WHAT THEY SAID",
      metaSample: (date: string) => `Sample call · ${date}`,
      metaCall: (date: string) => date,
      stopped: "Stopped listening",
      /** Issue 435: the app isn't hearing the call. The label and, in calm, the bottom bar. */
      notListening: "Not listening",
      /** Issue 435: still hearing, but the advice is down. In calm, the bottom bar. */
      notChecking: "Not checking",
      /** Issue 379 (designer, 2026-12-26): before the first check answers. */
      checking: "Checking…",
      /** Issue 435: the row under Be careful and STOP. */
      cantHearNow: "I can't hear the call right now.",
      stop: {
        word: "STOP",
        buzz: "1\u00a0soft buzz",
        notesBelow: "Your notes are still below.",
      },
      after: {
        wellDone: "You hung up. Well done.",
        stillBelow: "Everything they said is still below.",
        countdown: (n: number) => `Summary opening in ${n} ${n === 1 ? "second" : "seconds"}`,
        waitTitle: "The summary will wait.",
        waitLine: "Open it whenever you're ready.",
        opening: "Opening your summary…",
        openingLine: "Your notes come with it.",
        stayHere: "Stay here",
        openNow: "Open now",
        seeSummary: "See the summary",
        hungUpNote: "You hung up.",
        stoppedTitle: "I've stopped listening.",
        realTitle: "Your call",
      },
    },
    /** Slice 57 (issue 178): calm while the app can't hear the call. */
    v5: {
      exitHelp: "One moment, please. I'm checking the last words, then I'll open Help.",
      exitCalls: "One moment, please. I'm checking the last words, then I'll open My calls.",
      callEnded: "Call ended",
      checkStopped: "I've stopped checking for warning signs",
      checkStoppedLine: "I can still hear the call, but I can't warn you right now. Please be careful.",
      calmTitle: "No warning signs yet",
      calmRule: "If they ask for a code, a password, a card number, gift cards or your screen, please hang up.",
      sayThis: "Say this first",
      notesTitle: "What they said",
      saidJustNow: "Said just now",
      whatToDo: "What to do",
      reconnecting: "Reconnecting…",
      quietFix: "Please turn up your phone's speaker or move the phone closer.",
    },
    quietCard: {
      title: "I can't hear the call",
      fix: "Turn up your phone's speaker or move the phone closer.",
      why: "I can't check for warning signs until I can hear it.",
    },
    /** Issue 385 (designer ruling 2026-12-26): the "More help" sheet over the call screen. */
    helpSheet: {
      title: "If I can't hear the call",
      steps: [
        "Put your phone on speaker.",
        "Turn your phone's volume up.",
        "Put the phone next to this screen.",
        "Make sure this page can use the microphone.",
      ],
      back: "Back to the call",
      readAll: "Read all help",
    },
    /** Slice 37 Part B (B3, issue 225): listening stopped itself; the words the designer signs at merge. */
    sessionStopped: {
      title: "I've stopped listening for now",
      startAgain: "Start again",
      max: "I listen for 45 minutes at a time. Please press Start again to keep going.",
      trust: "If you're not sure about this call, please hang up and call back on a number you trust.",
      quiet: "I couldn't hear a call for 10 minutes. When you're on a call, please press Start again.",
    },
    hearing: {
      hearing: "I can hear the call.",
      quiet: "I can't hear the call yet. Could you turn up your phone's speaker or move the phone closer?",
    },
    wakeTip: "Tip: keep this screen awake so I can keep listening.",
    notesSaved: "Your notes are saved. Read them after the call.",
    /** The note the app adds when the person presses "This is a false alarm". */
    falseAlarmNote: "You said this warning was a false alarm. Thank you for letting me know.",
    advice: {
      label: "Advice",
      /** Shared with Welcome's "Say this" card. */
      recordingLine: "Just so you know, this call is being recorded.",
      /**
       * Phones at 175%+ in calm (PM decision, option 1): measured (wave C), the full
       * sentence does not fit at 175% and 200%, so phones there use this shorter one.
       */
      recordingLineShort: "This call is being recorded.",
      sayThis: "Say this: ",
      sayThisFirst: "Say this first: ",
      saidIt: "I said it",
      calm: {
        title: { long: "No warning signs so far", short: "No warning signs" },
        line: "I'm listening. Talk as you normally would.",
      },
      reference: {
        label: "Please hang up if anyone asks for:",
        phone: { bold: "Please hang up", after: " if they ask for a code, a password, a card number, gift cards, or to see your screen." },
        title: "Please hang up if anyone asks for:",
        list: [
          "A code sent to your phone",
          "Your password, PIN, or card number",
          "Gift cards, crypto, or a money transfer",
          "To see or control your screen",
        ],
      },
      careful: {
        title: "Be careful",
        line: "Something in this call is a warning sign.",
        /** Before the quote, which is bold: They said: "…" */
        theySaid: "They said: ",
        todo: {
          long: "Don't give out any information. Please ask who they are and say you'll call back.",
          short: "Don't give out any information.",
        },
      },
      stop: {
        word: "This sounds like a scam.",
        hangUp: { long: "Hang up now.", short: "Hang up now." },
        codes: { long: "Don't share any codes. Don't install anything.", short: "Don't share any codes." },
        hungUp: "I hung up",
        /** Issue 380 (designer, 2026-12-26): after hang-up, in place of "Hang up now." */
        noCallBack: "Don't call them back.",
        saving: "Saving…",
        /** Before the helper's name ("Then call Sarah:"); the name is shown between. */
        call: { long: "Then call ", short: "Call " },
        /** Warm boards (issue 236, designer ruling): STOP until a person is set. */
        callSomeone: "Call someone you trust.",
        theyAsked: "They asked: ",
        theySaidLabel: "THEY SAID",
        why: (why: string) => why,
        falseAlarm: "This is a false alarm",
        /** Slice 63 (issue 119): the short form on the smallest phones; the button name stays the long one. */
        falseAlarmShort: "False alarm",
      },
    },
    notes: {
      label: "Notes",
      title: "Notes",
      chipNotes: "Notes ▾",
      chipEverything: "Everything said ▾",
      saidJustNow: "SAID JUST NOW",
      saidNothingYet: "Words will show here.",
      tabNotes: "Notes",
      tabEverything: "Everything said",
      everythingLabel: "Everything that was said",
      voicesNote: "I can't tell voices apart on a speakerphone, so I don't say who said what.",
      empty: "Notes appear here as people talk.",
      saveFailed: "I can't save notes on this device right now. I'm still listening and I'll still warn you.",
    },
  },

  /** The helper email (packet §6). Server side; the helper's own name never appears. */
  email: {
    named: {
      subjectStop: "{personName} got a warning on a phone call",
      subjectSummary: "A summary of {personName}'s phone call",
      opening:
        "{personName} added you as their helper in My Call Helper, a free tool from the AI Braintrust Foundation that writes notes during phone calls and warns about scams. That's why you're getting this email.",
      happenedStop: "During a phone call on {time} ({personName}'s time), My Call Helper told them to stop and hang up.",
      happenedCareful: "During a phone call on {time} ({personName}'s time), My Call Helper told them to be careful.",
      happenedOk:
        "{personName} sent you a summary of a phone call on {time} ({personName}'s time). My Call Helper didn't find any warning signs.",
      whatToDo:
        "Call {personName} on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
      toStop: "To stop these emails, ask {personName} to remove you as their helper in My Call Helper.",
      /** The check's advice was written to the person, so it is quoted and attributed to them. */
      reasonAdvice: 'My Call Helper told {personName}: "{reasonWhy}"',
    },
    noName: {
      subjectStop: "A My Call Helper warning about a phone call",
      subjectSummary: "A My Call Helper summary of a phone call",
      opening:
        "Someone added you as their helper in My Call Helper, a free tool from the AI Braintrust Foundation that writes notes during phone calls and warns about scams. That's why you're getting this email.",
      happenedStop: "During a phone call on {time} (their time), My Call Helper told the person who added you to stop and hang up.",
      happenedCareful: "During a phone call on {time} (their time), My Call Helper told the person who added you to be careful.",
      happenedOk:
        "Someone who added you as their helper sent you a summary of a phone call on {time} (their time). My Call Helper didn't find any warning signs.",
      whatToDo:
        "Call the person who added you on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
      toStop: "To stop these emails, ask the person who added you to remove you as their helper in My Call Helper.",
      reasonAdvice: 'My Call Helper told them: "{reasonWhy}"',
    },
    /** The verdict line under "Why it warned them" (the app's verdict copy, without "See below."). */
    verdictLine: {
      stop: "Scam warning. This call sounded like a scam.",
      careful: "Be careful. Some things in this call were warning signs.",
    },
    headingHappened: "What happened",
    headingWhy: "Why it warned them",
    headingWhatToDo: "What you can do",
    headingReal: "How to know this email is real",
    sentTheMoment: "My Call Helper sent this email as soon as the warning appeared.",
    summaryAbout: "What the call was about: {summaryTitle}",
    reasonQuote: 'The caller said: "{reasonQuote}"',
    real: "This email has no links and no attachments. My Call Helper never asks you for money, codes, or passwords. If an email that looks like this one asks for any of those, don't reply to it.",
    /** The real warning without the first sentence, for the unanswered STOP email that carries links. */
    realAsk: "My Call Helper never asks you for money, codes, or passwords. If an email that looks like this one asks for any of those, don't reply to it.",
    /** The zone label when the person's zone is missing or unknown. */
    utcZone: "UTC (world time)",
    /** Put in place of a web address, email address or phone number inside quoted call text, so mail apps link nothing. */
    removedWebAddress: "[web address removed]",
    removedEmailAddress: "[email address removed]",
    removedNumber: "[number removed]",
  },

  /** Issue 344: the shared privacy notice (the owner's Dec 25 words for `why`). */
  privacyNotice: {
    sent: "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording.",
    why: "We need this information in order to protect you. We use this data to improve, and we use this data for ethical purposes only.",
    who: "The sound goes to OpenAI, which turns it into words. The words go to Fireworks, or to OpenAI if Fireworks doesn't answer. Each company has its own rules about what it keeps. I also send OpenAI a random code for each time you open the app, so they can help stop misuse. The code doesn't say who you are.",
    improve: "What I keep to improve is how long each check took and whether it worked, never your words.",
  },

  /** Issue 283 / 279: Help area with clickable questions (designer exact words, Q1-Q7). */
  help: {
    tryIt: 'Try it',
    label: "Help",
    title: "Questions",
    heading: "HELP",
    frontLink: "Questions? Read the help",
    moreAboutPrivacy: "More about privacy",
    moreHelp: "More help",
    stillStuck: "Still stuck? Ask your person, or try a sample call to see how it works.",
    addMyPerson: "Add someone to call",
    backLabel: "Back",
    items: {
      start: {
        q: "How do I start?",
        p1: "Put your phone on speaker and set it next to this screen.",
        p2: { before: "Press ", bold1: "Start listening", mid: ". When your browser asks, press ", bold2: "Allow", after: "." },
        p3: "Talk as usual. I write down what's said.",
      },
      stop: {
        q: "What does STOP mean?",
        p1: "STOP means the call sounds like a scam. Hang up right away.",
        p2: "Don't give a code, a password, a card number, gift cards, or control of your screen.",
        p3: "Then call someone you trust, using a number you already know.",
      },
      recorded: {
        q: "Is it recorded?",
        p1: "I don't keep a recording. I only listen while this page is open.",
        p3: "Your notes are saved on this device, in this browser, and nowhere else. The browser can still clear them, for example if you clear your browsing history or the device runs out of space. If you've added a person, my emails to them can quote the call. Those emails go through a company called Resend.",
        /** Issue 328 PR (2), designer round 2 (d): only while the consent switch is on. */
        p4: "To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.",
        sayThisIntro: "Because I write down what is said, when a call starts I'll ask you to say: ",
      },
      person: {
        q: "How do I add someone to call?",
        p1: { before: "Go to ", bold1: "My calls", mid: " and press ", bold2: "Add someone to call", after: ", under the title." },
        p2: { before: "Type their name and email, then press ", bold: "Save", after: "." },
        p3: "If a call sounds like a scam, I email them so they can check on you.",
      },
      cost: {
        q: "Does it cost anything?",
        p1: "No. It's free, and there's no sign-in.",
      },
      cantHear: {
        q: "What if it can't hear the call?",
        p1: "Turn up your phone's speaker, or move the phone closer to this screen.",
        p2: "I can't check for warning signs until I can hear the call.",
      },
      whoMade: {
        q: "Who made this?",
        p1: "It's made by Hold On, Check First, and it is part of the AI Braintrust Foundation.",
        p2: "The foundation is Canadian. You can read about Hold On, Check First at holdoncheckfirst.org.",
      },
    },
  },
} as const;
