"use client";

import Link from "next/link";
import { usePrivacyLanguage } from "@/components/PrivacyEntry";
import { privacyText, frenchPrivacySpacing } from "@/lib/privacy/text";
import { EU_LEGAL_BASIS, PRIVACY_NOTICE_DATE } from "@/lib/privacy/legal-basis";
import { en } from "@/lib/i18n";
import { fr } from "@/lib/i18n/fr";
import styles from "./privacy.module.css";

export function PrivacyPage({ requested }: { requested?: "en" | "fr" }) {
  const { language, setLanguage } = usePrivacyLanguage();
  const lang = requested ?? language;
  const copy = privacyText[lang];
  const format = lang === "fr" ? frenchPrivacySpacing : (value: string) => value;
  const live = (lang === "fr" ? fr : en).privacyNotice;
  return <article className={styles.page} data-v5-screen="" data-testid="privacy-page" lang={lang}>
    <h1>{copy.title}</h1>
    <p className="v5-small">{format(copy.updated.replace("[date]", PRIVACY_NOTICE_DATE ? new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(PRIVACY_NOTICE_DATE)) : "[date]"))}</p>
    {copy.sections.map(section=><section key={section.title} className={styles.section}>
      <h2>{format(section.title)}</h2>
      {section.items.map((block,index)=>{
        if(block.kind === "live") return <p key={index}>{format(live[block.key])}</p>;
        if(block.kind === "legal") return <div key={index} className={styles.legal} data-testid="privacy-legal-basis">
          <p>{format(EU_LEGAL_BASIS[lang].intro)}</p>
          <ul>{EU_LEGAL_BASIS[lang].items.map(item => <li key={item}>{format(item)}</li>)}</ul>
        </div>;
        if(block.kind === "list") return <ul key={index}>{block.items.map(item=><li key={item}>{format(item)}</li>)}</ul>;
        return block.text && <p key={index}>{format(block.text)}</p>;
      })}
    </section>)}
    <Link className={styles.language} lang={lang==="fr"?"en":"fr"} href={`/privacy?notice=${lang==="fr"?"en":"fr"}`} onClick={()=>setLanguage(lang==="fr"?"en":"fr")}>{lang==="fr"?"Read this notice in English":"Lire cet avis en français"}</Link>
  </article>;
}
