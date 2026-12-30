// The owner will supply the lawful bases before a production release.
export const EU_LEGAL_BASIS: { en: string; fr: string } | null = null;

export const PRIVACY_NOTICE_DATE: string | null = null;

export function assertProductionPrivacyReady(environment: string | undefined) {
  if (environment === "production" && (!EU_LEGAL_BASIS || !PRIVACY_NOTICE_DATE)) {
    throw new Error("Privacy notice: EU legal basis and publication date must be set before production.");
  }
}
