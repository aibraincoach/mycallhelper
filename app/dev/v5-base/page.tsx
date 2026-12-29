import { notFound } from "next/navigation";
import { Button } from "@/components/v5/Button";
import { Card } from "@/components/v5/Card";
import { ListRow } from "@/components/v5/ListRow";
import { NoteRow } from "@/components/v5/NoteRow";
import styles from "./proof.module.css";

/** Development-only proof of the shared parts. No new production screen. */
export default async function V5BaseProof({ searchParams }: { searchParams: Promise<{ tone?: string; busy?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const query = await searchParams;
  const tone = query.tone === "stop" ? "stop" : query.tone === "careful" ? "careful" : "plain";
  const busy = query.busy === "true";
  return (
    <section data-v5-screen="" data-tone={tone} className={styles.proof}>
      <h1>My calls</h1>
      <div className={styles.columns}>
        <div className={styles.column}>
          <Card tone={tone} data-testid="v5-proof-card">
            {tone === "stop" ? <>
              <p className="v5-stop-word" data-testid="v5-proof-stop-word">STOP</p>
              <h2>Hang up now.</h2>
              <p>They asked for the code the bank texted you. A real bank never asks for it.</p>
              <div className={`${styles.actions} ${styles.stopActions}`}>
                <Button kind="stop-main" href="/my-calls">I hung up</Button>
                <Button kind="stop-plain" href="tel:4165550123">Call Sarah</Button>
              </div>
            </> : tone === "careful" ? <>
              <h2>Be careful</h2>
              <p>Don't give out any information. Please ask who they are and say you'll call back.</p>
              <p>They said: <strong>“your account will be cut off today”.</strong> Real companies don't rush you like this.</p>
            </> : <>
              <h2>No warning signs yet</h2>
              <p>If they ask for a code, a password, a card number, gift cards or your screen, please hang up.</p>
            </>}
          </Card>
          {tone !== "stop" && <div className={styles.actions}>
            <Button kind="main" href="/my-calls" busyLabel={busy ? "Starting…" : undefined}>Start listening</Button>
            <Button kind="plain" href="/demo">Try a sample call</Button>
          </div>}
          <ul className={styles.rows}>
            <ListRow href="/my-calls" title="Call from the bank?" meta="4:05 PM · 12 minutes" status={{ tone: "stop", label: "STOP" }} />
            <ListRow href="/my-calls" title="Sample call" meta="9:36 AM · 1 minute" status={{ tone: "ok", label: "No warning signs" }} />
            <ListRow href="/my-calls" title="Unknown number" meta="11:02 AM · 3 minutes" status={{ tone: "careful", label: "Be careful" }} />
            <ListRow href="/my-calls" title="Call from the doctor" meta="11:15 AM · 1 minute" status={{ tone: "not-checked", label: "Not checked" }} />
          </ul>
        </div>
        <div className={styles.column}>
          <h2>What they said</h2>
          <ol className={styles.rows}>
            <NoteRow time="0:09">Says his name is Kevin.</NoteRow>
            <NoteRow time="0:31">Says there is a $480 charge at an electronics store.</NoteRow>
            <NoteRow time="1:05" warning={{ tone: "careful", label: "Be careful" }}>Says your account will be cut off today.</NoteRow>
            <NoteRow time="1:22" newest warning={{ tone: "stop", label: "STOP" }}>Asks you to read back the code the bank texted you.</NoteRow>
          </ol>
        </div>
      </div>
    </section>
  );
}
