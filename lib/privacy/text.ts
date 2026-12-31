// Reviewed privacy-only copy from PR 582 at f2b4f710; typography per a1c9cc5a.
export function frenchPrivacySpacing(value: string): string {
  return value.replace(/[ \u00a0\u202f]+([:?!;])/g, "\u00a0$1");
}
type Block = { kind: "p"; text: string } | { kind: "list"; items: string[] } | { kind: "live"; key: "sent" | "why" | "who" | "improve" } | { kind: "legal" };
type NoticeText = { title: string; updated: string; reviewed: boolean; sections: { title: string; items: Block[] }[] };
export const privacyText: Record<"en" | "fr", NoticeText> = {
  "en": {
    "title": "Privacy",
    "updated": "Last updated [date]. If this notice changes, the new version is posted on this page.",
    "reviewed": true,
    "sections": [
      {
        "title": "Who runs My Call Helper",
        "items": [
          {
            "kind": "p",
            "text": "The AI Braintrust Foundation, a nonprofit company registered in Alberta, Canada, runs this app. To ask about your privacy, or to use any of your rights below, please write to the person responsible for privacy at the AI Braintrust Foundation: hello@holdoncheckfirst.org, or 129 Hawkland Place NW, Calgary, Alberta T3G 3R8, Canada."
          }
        ]
      },
      {
        "title": "What I keep, and why",
        "items": [
          {
            "kind": "p",
            "text": "On this device:"
          },
          {
            "kind": "list",
            "items": [
              "Your text size, contrast and language, so the app looks the way you set it.",
              "Your saved calls, with every word that was written down, so you can read them again in My calls. The microphone can hear both people on the call, so the other person's words may be written down too.",
              "The name, phone number and email of the person you add, so I can remind you to call them, and email them if a call sounds like a scam."
            ]
          },
          {
            "kind": "live",
            "key": "why"
          },
          {
            "kind": "live",
            "key": "improve"
          },
          {
            "kind": "p",
            "text": "Our server also keeps, for each check, the time, which company did it and why it failed, if it did. It uses your internet address for a short time to stop misuse. It never keeps the words of a call."
          },
          {
            "kind": "p",
            "text": "Your country or province is worked out from your internet connection, only to decide whether to show the privacy notice. It isn't kept."
          }
        ]
      },
      {
        "title": "Who receives it",
        "items": [
          {
            "kind": "live",
            "key": "sent"
          },
          {
            "kind": "live",
            "key": "who"
          },
          {
            "kind": "list",
            "items": [
              "Vercel runs this website. The words pass through our server there on their way, and it doesn't keep them.",
              "If you add someone to call, Resend sends the emails, and that person receives them. An email about a call holds the date and time of the call, the result, a few words from the call and the reasons. A summary email also holds the call's title.",
              "If you use Read aloud, your device or browser speaks the words. Some browsers use an online voice service for that."
            ]
          }
        ]
      },
      {
        "title": "Where it goes",
        "items": [
          {
            "kind": "p",
            "text": "These companies may handle your call outside your country or province."
          }
        ]
      },
      {
        "title": "How long it's kept",
        "items": [
          {
            "kind": "p",
            "text": "On this device: until you delete a call, or delete all calls in My calls, or clear your browser's data. Delete all doesn't remove the person you added; you can do that in their form. Deleting a call here doesn't delete the companies' records, or emails already sent."
          },
          {
            "kind": "list",
            "items": [
              "OpenAI normally keeps records used to check for misuse, which can include what was said on the call, for up to 30 days. It can keep them longer for legal or safety reasons.",
              "Fireworks doesn't keep the words after a check is done, except in a short-term store that is normally deleted within 24 hours.",
              "Vercel normally keeps records of visits to the website for between 1 hour and 30 days. Your calls are not stored on our server.",
              "Resend normally keeps emails and their records for 30 days. The address of the person you added, and their yes or no if they gave one, are kept until that person asks us to delete them."
            ]
          },
          {
            "kind": "p",
            "text": "These times come from each company's public documents."
          }
        ]
      },
      {
        "title": "Your rights",
        "items": [
          {
            "kind": "p",
            "text": "You can ask us to see, correct or delete what we keep about you, and you can take back a yes at any time. Please write to the address above."
          }
        ]
      },
      {
        "title": "If someone added you to get emails",
        "items": [
          {
            "kind": "p",
            "text": "Someone who uses My Call Helper gave us your name and email so I can tell you if one of their calls looks like a scam. Every email ends with how to stop these emails. Your address, and your yes or no if you gave one, are kept until you ask us to delete them. Please write to the address above."
          }
        ]
      },
      {
        "title": "If you're in the EU, Iceland, Liechtenstein or Norway",
        "items": [
          {
            "kind": "legal"
          },
          {
            "kind": "p",
            "text": "You can also ask us to limit how we use your data, object to it, or get a copy to take with you."
          },
          {
            "kind": "p",
            "text": "OpenAI, Vercel and Resend publish contracts that include the EU's standard contractual clauses for sending data outside the EU. Fireworks says it uses them too."
          },
          {
            "kind": "p",
            "text": "You can complain to your country's data protection authority."
          },
          {
            "kind": "p",
            "text": "If you don't allow the microphone, I can't listen to a call. If you don't add someone, I can't email anyone. Everything else still works."
          }
        ]
      },
      {
        "title": "If you're in Quebec",
        "items": [
          {
            "kind": "p",
            "text": "I collect what's said through your device's microphone, only while the call screen is open."
          }
        ]
      }
    ]
  },
  "fr": {
    "title": "Vie privée",
    "updated": "Dernière mise à jour : [date]. Si cet avis change, la nouvelle version est publiée sur cette page.",
    "reviewed": true,
    "sections": [
      {
        "title": "Qui gère My Call Helper",
        "items": [
          {
            "kind": "p",
            "text": "L'AI Braintrust Foundation, un organisme sans but lucratif constitué en société en Alberta, au Canada, gère cette application. Pour poser une question sur votre vie privée, ou pour exercer l'un de vos droits ci-dessous, veuillez écrire à la personne responsable de la protection des renseignements personnels à l'AI Braintrust Foundation : hello@holdoncheckfirst.org, ou 129 Hawkland Place NW, Calgary (Alberta) T3G 3R8, Canada."
          }
        ]
      },
      {
        "title": "Ce que je garde, et pourquoi",
        "items": [
          {
            "kind": "p",
            "text": "Sur cet appareil :"
          },
          {
            "kind": "list",
            "items": [
              "La taille du texte, le contraste et la langue, pour que l'application s'affiche comme vous l'avez choisi.",
              "Vos appels enregistrés, avec tous les mots qui ont été notés, pour que vous puissiez les relire dans « My calls ». Le microphone peut entendre les deux personnes de l'appel, donc les mots de l'autre personne peuvent aussi être notés.",
              "Le nom, le numéro de téléphone et le courriel de la personne que vous ajoutez, pour que je puisse vous rappeler de l'appeler, et lui écrire si un appel ressemble à une fraude."
            ]
          },
          {
            "kind": "live",
            "key": "why"
          },
          {
            "kind": "live",
            "key": "improve"
          },
          {
            "kind": "p",
            "text": "Notre serveur garde aussi, pour chaque vérification, l'heure, l'entreprise qui l'a faite et la raison de l'échec, s'il y en a eu un. Il utilise l'adresse IP de votre connexion pendant peu de temps pour prévenir les abus. Il ne garde jamais les mots d'un appel."
          },
          {
            "kind": "p",
            "text": "Votre pays ou votre province est déduit de votre connexion Internet, seulement pour décider s'il faut afficher l'avis de confidentialité. Il n'est pas gardé."
          }
        ]
      },
      {
        "title": "Qui reçoit ces renseignements",
        "items": [
          {
            "kind": "live",
            "key": "sent"
          },
          {
            "kind": "live",
            "key": "who"
          },
          {
            "kind": "list",
            "items": [
              "Vercel fait fonctionner ce site Web. Les mots passent par notre serveur chez Vercel en chemin, et il ne les garde pas.",
              "Si vous ajoutez une personne à appeler, Resend envoie les courriels, et cette personne les reçoit. Un courriel au sujet d'un appel contient la date et l'heure de l'appel, le résultat, quelques mots de l'appel et les raisons. Un courriel de résumé contient aussi le titre de l'appel.",
              "Si vous utilisez « Read aloud », votre appareil ou votre navigateur lit les mots à voix haute. Certains navigateurs utilisent pour cela un service de voix en ligne."
            ]
          }
        ]
      },
      {
        "title": "Où vont ces renseignements",
        "items": [
          {
            "kind": "p",
            "text": "Ces entreprises peuvent traiter votre appel à l'extérieur de votre pays ou de votre province."
          }
        ]
      },
      {
        "title": "Combien de temps ces renseignements sont gardés",
        "items": [
          {
            "kind": "p",
            "text": "Sur cet appareil : jusqu'à ce que vous supprimiez un appel, ou tous les appels, dans « My calls », ou que vous effaciez les données de votre navigateur. Supprimer tous les appels ne retire pas la personne que vous avez ajoutée; vous pouvez le faire dans sa fiche. Supprimer un appel ici ne supprime pas ce que ces entreprises gardent, ni les courriels déjà envoyés."
          },
          {
            "kind": "list",
            "items": [
              "OpenAI garde normalement des données servant à repérer les abus, qui peuvent contenir ce qui a été dit pendant l'appel, jusqu'à 30 jours. Elle peut les garder plus longtemps pour des raisons juridiques ou de sécurité.",
              "Fireworks ne garde pas les mots après une vérification, sauf dans un stockage temporaire qui est normalement supprimé dans les 24 heures.",
              "Vercel garde normalement les journaux des visites du site Web entre 1 heure et 30 jours. Vos appels ne sont pas stockés sur notre serveur.",
              "Resend garde normalement les courriels et les données d'envoi pendant 30 jours. L'adresse de la personne que vous avez ajoutée, et son oui ou son non si elle en a donné un, sont gardés jusqu'à ce que cette personne nous demande de les supprimer."
            ]
          },
          {
            "kind": "p",
            "text": "Ces durées viennent des documents publics de chaque entreprise."
          }
        ]
      },
      {
        "title": "Vos droits",
        "items": [
          {
            "kind": "p",
            "text": "Vous pouvez demander à voir, à faire corriger ou à faire supprimer ce que nous gardons à votre sujet, et vous pouvez retirer un oui en tout temps. Veuillez écrire à l'adresse ci-dessus."
          }
        ]
      },
      {
        "title": "Si quelqu'un vous a ajouté pour recevoir des courriels",
        "items": [
          {
            "kind": "p",
            "text": "Une personne qui utilise My Call Helper nous a donné votre nom et votre courriel pour que je puisse vous avertir si l'un de ses appels ressemble à une fraude. À la fin de chaque courriel, on vous explique comment ne plus en recevoir. Votre adresse, et votre oui ou votre non si vous en avez donné un, sont gardés jusqu'à ce que vous nous demandiez de les supprimer. Veuillez écrire à l'adresse ci-dessus."
          }
        ]
      },
      {
        "title": "Si vous êtes dans l'UE, en Islande, au Liechtenstein ou en Norvège",
        "items": [
          {
            "kind": "legal"
          },
          {
            "kind": "p",
            "text": "Vous pouvez aussi nous demander de limiter l'utilisation de vos données ou de vous en remettre une copie réutilisable, et vous pouvez vous opposer à leur utilisation."
          },
          {
            "kind": "p",
            "text": "OpenAI, Vercel et Resend publient des contrats qui comprennent les clauses contractuelles types de l'UE pour l'envoi de données hors de l'UE. Fireworks dit qu'elle les utilise aussi."
          },
          {
            "kind": "p",
            "text": "Vous pouvez porter plainte auprès de l'autorité de protection des données de votre pays."
          },
          {
            "kind": "p",
            "text": "Si vous n'autorisez pas le microphone, je ne peux pas écouter un appel. Si vous n'ajoutez personne, je ne peux écrire à personne. Tout le reste fonctionne quand même."
          }
        ]
      },
      {
        "title": "Si vous êtes au Québec",
        "items": [
          {
            "kind": "p",
            "text": "Je recueille ce qui est dit au moyen du microphone de votre appareil, seulement quand l'écran d'appel est ouvert."
          }
        ]
      }
    ]
  }
};
