export const EU_LEGAL_BASIS = {
  "en": {
    "intro": "We use your data on these grounds in the EU's privacy law, the GDPR:",
    "items": [
      "To give you the service you ask for (Article 6(1)(b)): listening, writing notes and summaries, checking for scams, reading a call aloud, and keeping your calls, your settings and the person you added on your device.",
      "For our legitimate interests (Article 6(1)(f)): protecting people from phone scams, which includes the other person's words, emails to the person you added (including summaries you ask for, when we didn't ask that person first), and keeping their yes or no; stopping misuse; keeping the app working and making it better; and knowing which country or province you're in, to show this notice.",
      "With consent (Article 6(1)(a)): summary emails, where we asked the person you added and they said yes. They can take back that yes at any time."
    ]
  },
  "fr": {
    "intro": "Nous utilisons vos données sur ces bases, prévues par la loi européenne sur la protection des données, le RGPD :",
    "items": [
      "Pour vous fournir le service que vous demandez (article 6, paragraphe 1, point b) : écouter, écrire les notes et les résumés, repérer les fraudes, lire un appel à voix haute et garder sur votre appareil vos appels, vos réglages et la personne que vous avez ajoutée.",
      "Pour nos intérêts légitimes (article 6, paragraphe 1, point f) : protéger les gens contre les fraudes par téléphone, ce qui comprend les mots de l'autre personne, les courriels à la personne que vous avez ajoutée (y compris les résumés que vous demandez, lorsque nous n'avons pas d'abord posé la question à cette personne) et la conservation de son oui ou de son non; prévenir les abus; faire fonctionner l'application et l'améliorer; et savoir dans quel pays ou quelle province vous êtes, pour afficher cet avis.",
      "Avec le consentement (article 6, paragraphe 1, point a) : les courriels de résumé, lorsque nous avons posé la question à la personne que vous avez ajoutée et qu'elle a dit oui. Elle peut retirer ce oui en tout temps."
    ]
  }
} as const;

export const PRIVACY_NOTICE_DATE: string | null = "2026-12-31";

export function assertProductionPrivacyReady(environment: string | undefined, publicationDate: string | null = PRIVACY_NOTICE_DATE) {
  if (environment === "production" && !publicationDate) {
    throw new Error("Privacy notice: publication date must be set before production.");
  }
}
