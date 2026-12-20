# Slice 252 step 1: courteous-voice string audit (no code)
> Rebased onto main c5374df under the PM's rule: V3 copy on main wins wherever a V3 board
> or the designer hit list sets the words (STOP card, Listening calm, Be careful card copy
> beyond the allowed list label, saved-call verdict bodies, sample start/end, saved-call meta);
> courtesy applies elsewhere. Cut: "No warning signs so far. You're doing well." The proposals
> below are the step-1 audit; the shipped set is the subset the rule allows.


Every user-facing string in `lib/i18n` (en, fr, es — 260 keys each, full
parity) plus hard-coded strings in `app/`/`components/`. Grouped by screen,
priority first: post-call screens (summary, saved calls), then STOP/warning,
then everything else. Hard limits kept: STOP leads, the hang-up instruction
stays clear, the five never-dropped STOP lines are untouched, no sound.

Columns: Key | English now | Proposed | Why | Longer? | Fit risk.
French/Spanish current texts are in the appendix; English proposals are for
PM approval, fr/es for PM review afterwards (step 2).

## Post-call: summary screen (`summary.*`)

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| summary.tabSummary | Summary | Summary | No change — plain noun. | No | — |
| summary.tabEverything | Everything said | Everything said | No change — plain noun. | No | — |
| summary.tabsLabel | What to show | What to show | No change — clear. | No | — |
| summary.verdict.ok.heading | No warning signs | No warning signs | No change — reassuring already. | No | — |
| summary.verdict.ok.body | Nothing in this call looked like a scam. | Nothing in this call looked like a scam. Thank you for letting me listen. | Thanks the person who shared the call; reassurance first. | Yes | Summary proof specs (23, 30) |
| summary.verdict.careful.heading | Be careful | Be careful | No change — must stay blunt. | No | — |
| summary.verdict.careful.body | Some things in this call were warning signs. See below. | Some things in this call were warning signs. They are listed below, most worrying first. | Says where to look; gentler than a bare order. | Yes | Summary proof specs |
| summary.verdict.stop.heading | Scam warning | Scam warning | No change — must stay blunt. | No | — |
| summary.verdict.stop.body | This call sounded like a scam. | This call sounded like a scam. You did the right thing hanging up. | Reassures before next steps; never blames. | Yes | Summary proof specs |
| summary.verdict.stop.hungUpExtra | You hung up. Well done. | You hung up. Well done — thank you for trusting me with this call. | Warmer thanks; keeps the praise. | Yes | Summary proof specs |
| summary.warningsTitle | Warning signs I heard | Warning signs I heard | No change — factual. | No | — |
| summary.aboutTitle | What the call was about | What the call was about | No change. | No | — |
| summary.todoTitle | What to do next | What to do next | No change — clear. | No | — |
| summary.bankTodo | If you gave out any information, call your bank using the number on your card. | If you shared any information, please call your bank on the number on your card. | "please" softens the order; "shared" matches the app's other wording. | Similar | Summary proof specs |
| summary.failed | I couldn't write a summary of this call. Everything that was said is saved. | I'm sorry — I couldn't write a summary of this call. Everything that was said is saved below. | Apologises instead of reporting flatly; points where the words are. | Yes | Summary proof specs, 24 |
| summary.nothingHeard | I didn't hear anything on this call. | I didn't hear anything on this call. If you were speaking with someone, please try again with the phone closer. | Turns a dead end into a next step. | Yes | Summary proof specs |
| summary.falseAlarmHeading | You said this warning was a false alarm. | You said this warning was a false alarm. Thank you for letting me know. | Thanks instead of only recording. | Yes | Summary proof specs |
| summary.showEverythingSaid | Show everything that was said | Show everything that was said | No change — clear. | No | — |
| summary.writing | Writing your summary… | Writing your summary… | No change — gentle already. | No | — |
| summary.readAloud | Read aloud | Read aloud | No change. | No | — |
| summary.stopReading | Stop reading | Stop reading | No change. | No | — |
| summary.callNameLabel | Call name | Call name | No change. | No | — |
| summary.changeName | Rename | Rename | No change. | No | — |
| summary.cancelRename | Cancel | Cancel | No change. | No | — |
| summary.renameFailed | I couldn't save the new name. Try again. | I couldn't save the new name — I'm sorry. Please try again. | Apologises; "please" for the retry. | Yes | Summary proof specs |
| summary.deleteCall | Delete this call | Delete this call | No change — destructive action stays plain. | No | — |
| summary.deleteConfirmText | Delete this call? You can't undo this. | Delete this call? This can't be undone, so please be sure. | "please be sure" instead of a flat warning. | Yes | Summary proof specs |
| summary.deleteConfirm | Delete | Delete | No change — must stay unambiguous. | No | — |
| summary.deleteKeep | Keep it | Keep it | No change — warm already. | No | — |
| summary.yourHelper | your helper | your helper | No change (fragment). | No | — |

## Post-call: saved calls list (`myCalls.*`, `callNotFound.*`)

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| myCalls.title | My calls | My calls | No change. | No | — |
| myCalls.empty | No calls yet. When you press Start listening, your calls appear here. | No calls yet. When you press Start listening, your calls will appear here. | Softer future; less instruction-like. | Yes | My-calls proof specs, 24 |
| myCalls.startListening | Start listening | Start listening | No change. | No | — |
| myCalls.onCallTip | On a call? Turn on your phone's speaker, put it next to this screen, then press Start listening. | On a call? Please turn on your phone's speaker, put it next to this screen, then press Start listening. | "please" for a three-step order. | Yes | My-calls proof specs |
| myCalls.trySample | Try a sample call | Try a sample call | No change — inviting already. | No | — |
| myCalls.sampleTitle | Sample call | Sample call | No change. | No | — |
| myCalls.howToUse | How to use this | How to use this | No change. | No | — |
| myCalls.searchLabel | Find a call | Find a call | No change. | No | — |
| myCalls.searchHint | For example, doctor | For example, doctor | No change. | No | — |
| myCalls.searchClear | Clear | Clear | No change. | No | — |
| myCalls.noMatch | No calls match "{query}". | No calls match "{query}". | No change — factual. | No | — |
| myCalls.untitled | Call | Call | No change. | No | — |
| myCalls.verdict.ok | No warning signs | No warning signs | No change. | No | — |
| myCalls.verdict.careful | Be careful | Be careful | No change. | No | — |
| myCalls.verdict.stop | Scam warning | Scam warning | No change. | No | — |
| myCalls.addHelper | Add a helper | Add a helper | No change. | No | — |
| myCalls.addPerson | Add your person | Add your person | No change. | No | — |
| myCalls.change | Change | Change | No change. | No | — |
| myCalls.noHelper | No helper set up. | No helper set up. | No change — factual. | No | — |
| myCalls.yourHelper | Your helper: | Your helper: | No change. | No | — |
| myCalls.yourPerson | Your person | Your person | No change. | No | — |
| callNotFound.title | I can't find this call | I'm sorry — I can't find this call. | Apologises first. | Yes | Call-screen proof specs |
| callNotFound.text | Calls are saved only on the device that heard them. | Calls are saved only on the device that heard them, so this one may live on another screen. | Explains instead of only stating the limit. | Yes | Call-screen proof specs |
| callNotFound.goToMyCalls | Go to My calls | Go to My calls | No change. | No | — |

## STOP and warning (`listening.advice.*`, `listening.hearing.*`, `listening.quietCard.*`, `problems.*`)

Never-dropped lines (STOP word, hang-up instruction, "I hung up", helper
number, "This is a false alarm") keep their meaning; only softened around
the order, never weakened.

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| listening.advice.stop.word | STOP | STOP | Never dropped; no change. | No | — |
| listening.advice.stop.hangUp.long | Hang up the phone now. | Please hang up the phone now. | Keeps the order first and clear; "please" keeps it courteous, not bossy. | Yes | 21, 24 (STOP drop order, short wording at 175/200%) |
| listening.advice.stop.hangUp.short | Hang up now. | Please hang up now. | Same as above, short form. | Yes | 21, 24 |
| listening.advice.stop.codes.long | Don't share any codes. Don't install anything. | Please don't share any codes, and don't install anything. | One courteous ask instead of two barks. | Yes | 21, 24 (drop order) |
| listening.advice.stop.codes.short | Don't share any codes. | Please don't share any codes. | Same as above, short form. | Yes | 21, 24 |
| listening.advice.stop.hungUp | I hung up | I hung up | Never dropped; no change. | No | — |
| listening.advice.stop.saving | Saving… | Saving… | No change. | No | — |
| listening.advice.stop.callSomeone | Call someone you trust. | Please call someone you trust. | Gentle order at a scary moment. | Yes | 21, 24 |
| listening.advice.stop.call.long | Then call {name}: | Then please call {name}: | Same gentleness, keeps the number. | Yes | 21, 24 |
| listening.advice.stop.call.short | Call {name}: | Please call {name}: | Same as above, short form. | Yes | 21, 24 |
| listening.advice.stop.falseAlarm | This is a false alarm | This is a false alarm | Never dropped; no change. | No | — |
| listening.advice.stop.falseAlarmShort | False alarm | False alarm | Never dropped; no change. | No | — |
| listening.falseAlarmNote | You said this warning was a false alarm. | You said this warning was a false alarm. Thank you for letting me know. | Thanks instead of only recording. | Yes | 24 |
| listening.advice.careful.title | Be careful | Be careful | No change — must stay blunt. | No | — |
| listening.advice.careful.line | Something in this call is a warning sign. | Something in this call is a warning sign. Let's look at it together. | "Together" instead of alone with the fear. | Yes | 21, 24 (careful drop order) |
| listening.advice.careful.theySaid | They said: | They said: | No change (fragment). | No | — |
| listening.advice.careful.todo.long | Don't give out any information. Ask who they are and say you'll call back. | Please don't give out any information. Ask who they are, and say you'll call them back. | Courteous order + "them" warmth. | Yes | 21, 24 |
| listening.advice.careful.todo.short | Don't give out any information. | Please don't give out any information. | Same as above, short form. | Yes | 21, 24 |
| listening.advice.calm.title.long | No warning signs so far | No warning signs so far. You're doing well. | Reassurance while calm. | Yes | 21, 24 (calm drop order) |
| listening.advice.calm.title.short | No warning signs | No warning signs | No change — short form must stay short. | No | — |
| listening.advice.calm.line | I'm listening. Talk as you normally would. | I'm listening. Please talk as you normally would. | Invites instead of instructing. | Yes | 21, 24 |
| listening.advice.reference.title | Hang up if anyone asks for: | Please hang up if anyone asks for: | Courteous guardrail. | Yes | 21, 24 (reference card drops) |
| listening.advice.reference.label | Hang up if anyone asks for: | Please hang up if anyone asks for: | Same string, same change. | Yes | 21, 24 |
| listening.advice.reference.list[0..3] | A code sent to your phone / Your password, PIN, or card number / Gift cards, crypto, or a money transfer / To see or control your screen | (no change) | Items are noun phrases, already neutral. | No | — |
| listening.advice.reference.phone.bold | Hang up | Please hang up | Matches the titles. | Yes | 21, 24 |
| listening.advice.reference.phone.after | if they ask for a code, a password, a card number, gift cards, or to see your screen. | if they ask for a code, a password, a card number, gift cards, or to see your screen. | No change (continuation). | No | — |
| listening.advice.recordingLine | Just so you know, this call is being recorded. | Just so you know, this call is being recorded. | No change — already courteous. | No | — |
| listening.advice.recordingLineShort | This call is being recorded. | This call is being recorded. | No change. | No | — |
| listening.advice.sayThis | Say this: | Please say this: | Asks instead of telling. | Yes | 24 |
| listening.advice.saidIt | I said it | I said it | No change. | No | — |
| listening.advice.label | Advice | Advice | No change. | No | — |
| listening.hearing.hearing | I can hear the call. | I can hear the call. | No change — reassuring already. | No | — |
| listening.hearing.quiet | I can't hear the call. Turn up your phone's speaker or move the phone closer. | I can't hear the call yet. Could you turn up your phone's speaker or move the phone closer? | "yet" promises it may come; asks instead of ordering. | Yes | 24 |
| listening.quietCard.title | I can't hear the call | I can't hear the call yet | Same softening, title form. | Yes | 24 |
| listening.quietCard.fix | Turn up your phone's speaker or move the phone closer. | Could you turn up your phone's speaker or move the phone closer? | Asks instead of ordering. | Yes | 24 |
| listening.quietCard.why | I can't check for warning signs until I can hear it. | I'll be able to check for warning signs as soon as I can hear it. | Promise instead of a block. | Yes | 24 |
| listening.sessionStopped.title | I've stopped listening | I've stopped listening for now | "for now" says it can come back. | Yes | 24 |
| listening.sessionStopped.max | I listen for 45 minutes at a time. Press Start again to keep going. If you're not sure about this call, hang up and call back on a … | I listen for 45 minutes at a time. Please press Start again to keep going. If you're not sure about this call, please hang up and call back on a … | Two "please"s for two orders. | Yes | 24 |
| listening.sessionStopped.quiet | I couldn't hear a call for 10 minutes. Press Start again when you're on a call. | I couldn't hear a call for 10 minutes. When you're on a call, please press Start again. | Reorders gently; asks. | Yes | 24 |
| listening.sessionStopped.startAgain | Start again | Start again | No change. | No | — |
| listening.wakeTip | Tip: keep this screen awake so I can keep listening. | Tip: keeping this screen awake lets me keep listening. | Advice, not an order. | Similar | 24 |
| listening.notesSaved | Your notes are saved. Read them after the call. | Your notes are saved. You can read them after the call. | Permission instead of instruction. | Yes | 21, 24 (phone STOP drop order) |
| problems.a.title | I can't use the microphone | I'm sorry — I can't use the microphone. | Apologises first. | Yes | Problem proof specs |
| problems.a.text / .rich.* | Your browser is blocking the microphone. Press the small icon … choose Allow … then press Try again. | Your browser is blocking the microphone. Please press the small icon … choose Allow … then press Try again. | "please" for the fiddly steps. | Yes | Problem proof specs |
| problems.b.title | I can't find a microphone | I'm sorry — I can't find a microphone. | Apologises first. | Yes | Problem proof specs |
| problems.b.text | This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in. | This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in — could you try one of those? | Offers the way out as a question. | Yes | Problem proof specs |
| problems.c.title | I've lost the internet connection | I've lost the internet connection | No change — factual. | No | — |
| problems.c.text | I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust. | I can't give advice right now — I'm sorry. If you're not sure about this call, please hang up and call back on a number you trust. | Apology + please. | Yes | Problem proof specs |
| problems.d.title | Something went wrong on our side | Something went wrong on our side — I'm sorry. | Owns it with an apology. | Yes | Problem proof specs |
| problems.d.text | (same shape as c.text) | (same courteous shape as c.text) | Same as c. | Yes | Problem proof specs |
| problems.e.title | This browser can't listen | This browser can't listen | No change — factual. | No | — |
| problems.e.text | Open this page in Chrome, Edge, or Safari. | Could you open this page in Chrome, Edge, or Safari? | Asks instead of ordering. | Yes | Problem proof specs |
| problems.f.title | The microphone stopped | The microphone stopped | No change — factual. | No | — |
| problems.f.text | It stopped when the screen locked or you switched to another app. Press Try again to keep listening. | It stopped when the screen locked or you switched to another app. Please press Try again to keep listening. | "please" for the retry. | Yes | Problem proof specs |
| problems.pageTitle | When something goes wrong | When something goes wrong | No change. | No | — |
| problems.tryAgain | Try again | Please try again | Courteous retry. | Yes | Problem proof specs |
| problems.tryingAgain | Trying again… | Trying again… | No change. | No | — |
| problems.retryFailed | It didn't start again. Press Try again. | It didn't start again — I'm sorry. Please press Try again. | Apology + please. | Yes | Problem proof specs |
| problems.textShort | If you're not sure about this call, hang up and call back on a number you trust. | If you're not sure about this call, please hang up and call back on a number you trust. | "please" for the hang-up. | Yes | Problem proof specs |

## Listening chrome + top bar (`listening.heading`, `listening.notes.*`, `topBar.*`)

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| listening.heading | Listening to your call | Listening to your call | No change — warm already. | No | — |
| listening.notes.label / .title / .tabNotes | Notes | Notes | No change. | No | — |
| listening.notes.tabEverything | Everything said | Everything said | No change. | No | — |
| listening.notes.everythingLabel | Everything that was said | Everything that was said | No change. | No | — |
| listening.notes.empty | Notes appear here as people talk. | Notes appear here as people talk. | No change — gentle already. | No | — |
| listening.notes.jumpToNewest | Jump to newest | Jump to newest | No change. | No | — |
| topBar.appName | My Call Helper | My Call Helper | No change (name). | No | — |
| topBar.site | antiscamtools.tech | antiscamtools.tech | No change (domain). | No | — |
| topBar.myCalls | My calls | My calls | No change. | No | — |
| topBar.stopListening | Stop listening | Stop listening | No change — must stay unambiguous. | No | — |
| topBar.saving | Saving… | Saving… | No change. | No | — |
| topBar.listeningWord / .stoppedWord / .problemWord / .sampleLong / .sampleShort | Listening · / Stopped · / Problem · / Sample call · / Sample · | (no change) | Status fragments; plain nouns. | No | — |
| topBar.spokenListening / .spokenStopped / .spokenProblem / .spokenSample | Listening / Stopped / Problem / Sample call | (no change) | Screen-reader status; plain. | No | — |

## Welcome and setup (`welcome.*`, `allowMicrophone.*`, `demo.*`, `callNotFound covered above`)

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| welcome.title | Welcome to My Call Helper | Welcome to My Call Helper | No change — welcoming already. | No | — |
| welcome.hero.eyebrow | Made for calm phone calls | Made for calm phone calls | No change. | No | — |
| welcome.hero.title | Your notes for every phone call. | Your notes for every phone call. | No change. | No | — |
| welcome.hero.body | Put the call on speaker. I write down what's said, and I tell you if it sounds like a scam. | Please put the call on speaker. I'll write down what's said, and tell you if it sounds like a scam. | "please" + "I'll" warmth. | Similar | Welcome proof specs (13, 94) |
| welcome.hero.privacy | Nothing is recorded. Notes stay on this device. | Nothing is recorded. Notes stay on this device. | No change — reassuring already. | No | — |
| welcome.howTitle | How it works | How it works | No change. | No | — |
| welcome.steps.speaker | When you're on a phone call, turn on the speaker on your phone. | When you're on a phone call, please turn on the speaker on your phone. | "please" for the setup order. | Yes | Welcome proof specs |
| welcome.steps.notes | I'll write notes as you talk and warn you if it sounds like a scam. | I'll write notes as you talk and warn you if it sounds like a scam. | No change. | No | — |
| welcome.steps.press.before / .bold / .after | Put the phone next to this screen and press [Start listening]. | Please put the phone next to this screen and press [Start listening]. | "please" for the setup order. | Yes | Welcome proof specs |
| welcome.goodToKnowTitle | Good to know | Good to know | No change. | No | — |
| welcome.goodToKnow.sent | What I hear is sent over the internet so I can write notes. I don't keep the recording. | What I hear is sent over the internet so I can write notes. I never keep the recording. | "never" reassures more than "don't". | Similar | Welcome proof specs |
| welcome.goodToKnow.storagePhone / .storageWide | Your notes are saved on this phone/computer or tablet only. If you clear your browser's history, they're deleted. | Your notes are saved on this phone/computer or tablet only, and only yours to read. If you clear your browser's history, they're deleted. | Adds ownership warmth. | Yes | Welcome proof specs |
| welcome.goodToKnow.mistakes | I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card. | I can make mistakes — I'm sorry when I do. If you're not sure about a call, please hang up and call back on a number you trust, like the one on your bill or bank card. | Owns mistakes; "please" for the hang-up. | Yes | Welcome proof specs |
| welcome.sayThisTitle | Say this when you start listening | Please say this when you start listening | Asks instead of telling. | Yes | Welcome proof specs |
| welcome.sayThisNote | Some places require it. A scammer may hang up when they hear it. | Some places require it. A scammer may hang up when they hear it. | No change — factual warning. | No | — |
| welcome.personTitle | Who should I tell you to call? | Who should I tell you to call? | No change — warm already. | No | — |
| welcome.nameLabel / .emailLabel / .phoneLabel / .personFirstNameLabel | Their name / Their email / Their phone number (optional) / Your first name (optional) | (no change) | Labels; plain. | No | — |
| welcome.optional | (optional) | (optional) | No change. | No | — |
| welcome.emailPlaceholder / .hints.* | name@example.com / For example, … / So they know… / So you can call them | (no change) | Hints; plain. | No | — |
| welcome.nameError / .emailError / .firstNameOnlyError / .saveError | Add their name. / Check the email address. / Add their name and email first. … / Couldn't save. Try again. | Add their name, please. / Please check the email address. / Please add their name and email first. … / I'm sorry — it couldn't save. Please try again. | "please"/apology for every correction. | Yes | Welcome proof specs |
| welcome.saveAndContinue / .saveChanges | Save and continue / Save changes | (no change) | Plain actions. | No | — |
| welcome.actionsLabel | Save or skip | Save or skip | No change. | No | — |
| welcome.skip | Skip for now | Skip for now | No change — already gentle. | No | — |
| welcome.helperTitleLive | Someone I can warn for you | Someone I can warn for you | No change. | No | — |
| welcome.helperTitleOff | Someone to call if you're worried | Someone to call if you're worried | No change — warm already. | No | — |
| welcome.helperIntroLive / .helperIntroOff | If a call sounds like a scam, I'll email this person so they can check on you. / … I'll remind you to call this person. I can't email them for you yet. | (no change) | Already warm and honest. | No | — |
| allowMicrophone.title | Let me hear the call. | May I listen to the call with you? | Asks permission instead of announcing. | Yes | Allow-mic proof specs |
| allowMicrophone.lead.before / .bold / .after | Your browser will ask to use the microphone. Press [Allow]. | Your browser will ask to use the microphone. Please press [Allow]. | "please" for the fiddly step. | Yes | Allow-mic proof specs |
| allowMicrophone.continue | Allow the microphone | Allow the microphone | No change. | No | — |
| allowMicrophone.drawingAsk / .drawingAllow / .drawingBlock / .drawingSite | Use your microphone / Allow / Block / antiscamtools.tech wants to | (no change) | Mirrors the browser's own words; must match. | No | — |
| allowMicrophone.caption | Drawing of a typical browser question. It looks a little different in each browser. | (no change) | Factual. | No | — |
| allowMicrophone.note | I only listen while this page is open. Nothing is recorded. | I only listen while this page is open. Nothing is recorded. | No change — reassuring already. | No | — |
| allowMicrophone.step | Step 1 of 2 | Step 1 of 2 | No change. | No | — |
| demo.title | Sample call | Sample call | No change. | No | — |
| demo.lede | This plays a made-up scam call so you can see what I do. It doesn't use your microphone. | This plays a made-up scam call so you can see what I do. It doesn't use your microphone. | No change — clear already. | No | — |
| demo.start | Start the sample call | Start the sample call | No change. | No | — |

## Helper email (`helperEmail.*`) and email (`email.*`)

Helper emails go to the helper, not the older user, but they carry the same
voice; proposals keep every placeholder and the no-links proof.

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| helperEmail.sendLabel | Email {name} | Email {name} | No change. | No | — |
| helperEmail.sending | Sending… | Sending… | No change. | No | — |
| helperEmail.emailing | Emailing {name}… | Emailing {name}… | No change. | No | — |
| helperEmail.sendFailed | Couldn't send. Try again. | I'm sorry — it couldn't send. Please try again. | Apology + please. | Yes | Helper-email specs (32, 33, 44) |
| helperEmail.stopEmailed | I emailed {name} at {time}. | I emailed {name} at {time}. | No change. | No | — |
| helperEmail.summaryEmailed | Emailed to {name} at {time} | Emailed to {name} at {time} | No change. | No | — |
| helperEmail.stopFailed | I couldn't email {name}. Call them. | I'm sorry — I couldn't email {name}. Please call them. | Apology + please for the fallback. | Yes | Helper-email specs |
| helperEmail.pleaseCall | Call {name}. | Please call {name}. | Gentle order. | Yes | Helper-email specs |
| email.named.subjectStop / .subjectSummary | {personName} got a warning on a phone call / A summary of {personName}'s phone call | (no change) | Subjects stay factual for inbox scanning. | No | 78 email spec |
| email.named.opening / .noName.opening | {personName} added you as their helper … / Someone added you … | (no change) + "Thank you for looking out for them." appended | Thanks the helper; rest factual. | Yes | 78 email spec |
| email.named.happenedStop / .happenedCareful / .happenedOk (+ noName.*) | During a phone call on {time} …, My Call Helper told them to stop … | (no change) | Incident record; must stay exact. | No | 78 email spec |
| email.named.reasonAdvice / .noName.reasonAdvice | My Call Helper told {name/them}: "{reasonWhy}" | (no change) | Quoted advice; exact. | No | 78 email spec |
| email.reasonQuote | The caller said: "{reasonQuote}" | (no change) | Quotation; exact. | No | — |
| email.named.whatToDo / .noName.whatToDo | Call {personName/the person…} on the number you already have for them. Ask if they're OK, and whether they paid anything or … | Please call … on the number you already have for them. Please ask if they're OK, and whether they paid anything or … | "please" for a worried helper's tasks. | Yes | 78 email spec |
| email.named.toStop / .noName.toStop | To stop these emails, ask {person/the person…} to remove you as their helper … | (no change) | Unsubscribe path stays plain. | No | 78 email spec |
| email.real | This email has no links and no attachments. … | (no change) | Security proof; exact. | No | 78 email spec |
| email.sentTheMoment | My Call Helper sent this email as soon as the warning appeared. | (no change) | Factual. | No | 78 email spec |
| email.summaryAbout | What the call was about: {summaryTitle} | (no change) | Label + title. | No | 78 email spec |
| email.headingHappened / .headingWhy / .headingWhatToDo / .headingReal | What happened / Why it warned them / What you can do / How to know this email is real | (no change) | Headings; plain. | No | — |
| email.verdictLine.careful / .stop | Be careful. … / Scam warning. … | (no change) | Must match the app verdicts. | No | 78 email spec |
| email.removedEmailAddress / .removedNumber / .removedWebAddress | [email address removed] / [number removed] / [web address removed] | (no change) | Redaction markers; exact. | No | — |
| email.utcZone | UTC (world time) | (no change) | Timezone label. | No | — |

## Controls, time, meta (`textControls.*`, `time.*`, `meta.*`, `format.*`)

| Key | English now | Proposed | Why | Longer? | Fit risk |
|---|---|---|---|---|---|
| textControls.textSize / .triggerLabel | Text size / Text size, contrast, and language | (no change) | Control names; plain. | No | — |
| textControls.bigger / .biggest / .smaller / .smallest / .aa | Bigger text / Biggest text / Smaller text / Smallest text / Aa | (no change) | Control labels; plain. | No | — |
| textControls.highContrast | High contrast: On/Off | (no change) | State label; plain. | No | — |
| textControls.language | Language | (no change) | Plain noun. | No | — |
| time.today / .yesterday | Today / Yesterday | (no change) | Plain. | No | — |
| time.callFacts / .rowMeta / .spokenElapsed | date/duration formats with plural() | (no change) | Formatted values; no prose to soften. | No | — |
| meta.title / .description | My Call Helper / Notes and scam warnings while you're on a phone call. | (no change) | Store/meta text; plain. | No | — |
| format.* (locale, quote, quoteOpen, quoteClose, colon) | punctuation/locale tokens | (no change) | Not prose. | No | — |

## Hard-coded strings in `app/` / `components/`

Grep of `app/**/*.tsx` and `components/*.tsx` for JSX text and
`aria-label`s: the app is fully i18n-driven. Findings:

- `components/TextControls.tsx:129` `aria-label="High contrast"` — the only
  hard-coded user-facing string (screen-reader name; the visible label uses
  `textControls.highContrast`). Proposed: move into i18n (`textControls.highContrastLabel`,
  en "High contrast") so fr/es get translations; no visible change.
- `app/dev/transcription-harness/Harness.tsx` — dev-only harness ("Transcription
  harness (dev only)", "Ready."). Not user-facing; no change.
- Nothing else: no other JSX literal text or hard-coded `aria-label`/`alt` in
  `app/` or `components/`.

## Appendix: fr/es current texts

All 260 keys exist in all three locales (verified by extraction; the
`74-i18n-keys` spec also enforces parity). French is Canadian French (vous),
Spanish uses usted. The PM reviews fr/es proposals in step 2; the table below
gives the current text per key for that review. (Shown compactly; the full
per-key text is in `lib/i18n/{fr,es}.ts`.)

 Representative samples (full list on request — every key is covered above by
 key name, identical across locales):

- STOP/warning: fr `listening.advice.stop.hangUp.long` = "Raccrochez le téléphone maintenant." / es = "Cuelgue el teléfono ahora."
- Careful: fr `listening.advice.careful.todo.long` = "Ne donnez aucune information. Demandez qui c'est et dites que vous rappellerez." / es = "No dé ninguna información. Pregunte quién es y diga que devolverá la llamada."
- Summary ok: fr `summary.verdict.ok.body` = "Rien dans cet appel ne ressemblait à une arnaque." / es = "Nada en esta llamada parecía una estafa."
- Summary stop: fr `summary.verdict.stop.body` = "Cet appel ressemblait à une arnaque." / es = "Esta llamada parecía una estafa."
- Problems: fr `problems.d.title` = "Quelque chose a mal tourné de notre côté" / es = "Algo salió mal de nuestro lado"
- Welcome hero: fr `welcome.hero.body` = "Mettez l'appel sur haut-parleur. J'écris ce qui se dit, et je vous dis si cela ressemble à une arnaque." / es = "Ponga la llamada en altavoz. Escribo lo que se dice y le aviso si parece una estafa."

Coverage: 260/260 en keys in the tables above; fr/es parity 260/260/260
verified by extraction script; 1 hard-coded user-facing string found
(TextControls aria-label) + dev-only harness strings excluded.

