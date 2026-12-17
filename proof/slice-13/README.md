# Slice 13 helper email UI proof

Side-by-sides for designer sign-off: summary **Email to {name}** / **Emailed to {name} at {time}** and STOP auto-send **Emailed {name} at {time}**.

- **Tests:** `MCH_TEST_PORT=3120 npm test` → 310 passed (see `npm-test-output.txt`).
- **Build:** `npm run build` (see `npm-build-output.txt`).
- **Captures:** `tests/37-slice-13-helper-email-proof.spec.ts` writes PNGs here; `/api/helper-email` is stubbed in Playwright.
- **Production gate:** With `HELPER_EMAIL_ENABLED` off, the API returns 503 and the UI must not show a fake “sent” state.