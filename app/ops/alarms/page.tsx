import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { localAlarmFixtureAllowed } from "@/lib/server/scam-check/alarm-access";
import { alarmOperations, type AlarmKind, type AlarmOperation, type AlarmStore } from "@/lib/server/scam-check/alarm-recorder";
import { AlarmPanel } from "./AlarmPanel";
import { readAlarmPanel } from "@/lib/server/scam-check/alarm-panel-read";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AlarmPage({ searchParams }: { searchParams: Promise<{ fixture?: string }> }) {
  const { fixture } = await searchParams;
  // Step A has no connected store. Only local test fixtures can supply data.
  if (!localAlarmFixtureAllowed() || !fixture) {
    await readAlarmPanel(undefined);
    notFound();
  }
  const now = Date.now();
  const records = Object.entries(alarmOperations).flatMap(([kind, operations]) =>
    operations.map(operation => ({ kind: kind as AlarmKind, operation: operation as AlarmOperation })))
    .map(({kind, operation}, index) => {
      const lastAt = now - (5 + index * 18) * 60000;
      return {
        kind, operation,
        firstAt: lastAt - (3 + index * 5) * 3600000,
        lastAt, count: index === 0 ? 37 : index === 1 ? 1 : index === 2 ? 999 : index * 3 + 2,
        successAt: index % 3 === 0 ? lastAt + 120000 : null,
        backupAt: index % 3 === 1 && kind.startsWith("nexus") ? lastAt + 120000 : null,
      };
    });
  const startedAt = now - (fixture === "empty-old" ? 31 : 7) * 86400000;
  const store: AlarmStore = {
    async readStart() { return startedAt; },
    async createStart() { return false; },
    async read() { return null; },
    async compareAndSet() { return false; },
    async list() {
      if (fixture === "failure") throw new Error("fake read failure");
      return fixture === "empty" || fixture === "empty-old" ? [] : records;
    },
  };
  const snapshot = await readAlarmPanel(store, { fixture: true, now });
  if (!snapshot) notFound();
  if (snapshot.ok && fixture === "stale") snapshot.updatedAt -= 16 * 60000;
  return <AlarmPanel snapshot={snapshot} />;
}
