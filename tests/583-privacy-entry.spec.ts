import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply } from "./listening-script";

test("concurrent server responses classify separately without revealing the location", async ({ request }) => {
  const get = (country: string, region?: string) => request.get(APP, {
    headers: { "x-vercel-ip-country": country, ...(region ? { "x-vercel-ip-country-region": region } : {}) },
  });
  const [france, thailand, bc, quebec] = await Promise.all([get("FR"), get("TH"), get("CA","BC"),get("CA","QC")]);
  for (const response of [france,bc,quebec]) {
    expect(response.headers()["cache-control"]).toMatch(/no-store|private/);
    expect(await response.text()).toContain('data-privacy-notice="true"');
  }
  expect(await thailand.text()).not.toContain('data-privacy-notice="true"');
  expect(await thailand.text()).not.toContain("data-privacy-ephemeral=");
  expect(await quebec.text()).toContain("Votre vie privée");
});

test("EEA never reads or writes the two nonessential flags or the Canadian acknowledgement", async ({ page }) => {
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
  await page.addInitScript(() => {
    const calls: string[]=[];
    (window as any).__privacyStorageCalls=calls;
    const get=Storage.prototype.getItem, set=Storage.prototype.setItem;
    Storage.prototype.getItem=function(key){ if(/mch\.(firstVisitDone|wakeLockTipShown|privacyNotice)/.test(key))calls.push("read:"+key);return get.call(this,key); };
    Storage.prototype.setItem=function(key,value){ if(/mch\.(firstVisitDone|wakeLockTipShown|privacyNotice)/.test(key))calls.push("write:"+key);set.call(this,key,value); };
  });
  await page.goto(APP);
  await expect(page.getByRole("region",{name:"About your privacy"})).toBeVisible();
  await page.getByTestId("privacy-ok").click();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
  expect(await page.evaluate(()=> (window as any).__privacyStorageCalls)).toEqual([]);
});

test("non-notice visitor has no short notice or storage marker", async ({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"TH"});
  await page.goto(APP);
  await waitForHydration(page);
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await expect(page.getByTestId("privacy-footer")).toBeVisible();
  expect(await page.locator("html").getAttribute("data-privacy-ephemeral")).toBeNull();
  await page.screenshot({path:info.outputPath("thailand-front-390x844-100.png")});
});

test("BC remembers only the versioned acknowledgement; Quebec starts in French",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"QC"});
  await page.goto(APP);
  await expect(page.getByRole("region",{name:"Votre vie privée"})).toBeVisible();
  await page.getByTestId("privacy-language").click();
  await expect(page.getByRole("region",{name:"About your privacy"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region",{name:"Votre vie privée"})).toBeVisible();
  await page.getByTestId("privacy-ok").click();
  await page.reload();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem("mch.privacyNotice"))).toBe("1:yes");
});

test("small notice keeps in-flow page buttons reachable and a real page action dismisses it",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"BC"});
  await page.setViewportSize({width:390,height:844});
  await page.goto(APP);
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
  const dock=page.locator("main [data-v5-page-dock]");
  await expect(dock).toHaveCSS("position","static");
  // Before hydration a navigation may occur without acknowledging the notice; it stays visible on the next page.
  await waitForHydration(page);
  await page.getByTestId("top-bar-help").click();
  await expect(page.getByTestId("help-screen")).toBeVisible();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
});

test("direct privacy page satisfies the visit and Quebec privacy language stays isolated", async ({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"QC"});
  await page.goto(APP+"privacy");
  await expect(page.getByRole("heading",{name:"Vie privée",exact:true})).toBeVisible();
  await expect(page.getByTestId("privacy-page")).toContainText("31 décembre 2026");
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await expect(page.getByTestId("privacy-footer")).toHaveCount(0);
  await page.getByRole("link",{name:"Read this notice in English"}).click();
  await expect(page.getByRole("heading",{name:"Privacy",exact:true})).toBeVisible();
  await expect(page.getByText("Last updated December 31, 2026. If this notice changes, the new version is posted on this page.",{exact:true})).toBeVisible();
  await expect(page.getByTestId("privacy-page")).not.toContainText("Waiting for");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await page.goto(APP);
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
});

test("helper landing has Privacy link but no short call notice, and a cold call sees it only after redirect",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"FR"});
  await page.goto(APP+"helper/confirm");
  await expect(page.getByTestId("helper-confirm")).toBeVisible();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await expect(page.getByTestId("privacy-footer")).toBeVisible();
  await page.goto(APP+"listening");
  await expect(page).toHaveURL(/\/allow-microphone/);
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
});

test("EEA wake tip is page memory and neither storage flag is touched during a call",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"IS"});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,"wakeLock",{configurable:true,value:undefined});
    const get=Storage.prototype.getItem,set=Storage.prototype.setItem;
    const touched:string[]=[];(window as any).__privacyTouches=touched;
    Storage.prototype.getItem=function(key){if(key==="mch.wakeLockTipShown"||key==="mch.firstVisitDone")touched.push("read:"+key);return get.call(this,key);};
    Storage.prototype.setItem=function(key,value){if(key==="mch.wakeLockTipShown"||key==="mch.firstVisitDone")touched.push("write:"+key);return set.call(this,key,value);};
  });
  await routeChecks(page,sampleReply);
  await openScripted(page,{helper:null});
  await expect(page.getByTestId("wake-tip")).toBeVisible();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await expect(page.getByTestId("privacy-footer")).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).__privacyTouches)).toEqual([]);
});

test("EEA reload opens saved calls without reading onboarding storage",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"NO"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async()=>{
    const db=(window as any).__myCallHelperDb;
    await db.putCall({id:"privacy-saved",title:"Saved call",startTime:new Date().toISOString(),length:40,about:["Caller discussed an account."],notes:[],fullText:"Caller discussed an account.",verdict:"ok",checked:true,summaryFailed:false,reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
  });
  await page.goto(APP+"my-calls");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId("call-row")).toHaveCount(1);
});

for(const [width,height,step] of [[390,844,0],[1366,768,0],[390,844,4],[320,568,4]] as const) for(const lang of ["en","fr"] as const){
  test(`583 notice and full page ${lang} ${width}x${height} text step ${step}`,async({page},info)=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:step,contrast:"normal"});
    await page.setExtraHTTPHeaders(lang==="fr"?{"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"QC"}:{"x-vercel-ip-country":"DE"});
    await page.goto(APP);
    await waitForHydration(page);
    const notice=page.getByTestId("privacy-notice");
    await expect(notice).toBeVisible();
    await expect(page.getByTestId("privacy-ok")).toBeInViewport({ratio:1});
    await page.evaluate(()=>document.fonts.ready);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({path:info.outputPath(`notice-${lang}-${width}x${height}-${100+step*25}.png`)});
    await notice.getByRole("link",{name:lang==="fr"?"Lire l'avis de confidentialité complet":"Read the full privacy notice"}).click();
    await expect(page.getByTestId("privacy-page")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({path:info.outputPath(`privacy-${lang}-${width}x${height}-${100+step*25}.png`)});
  });
}

test("French notice fits naturally, and its links have independent press areas", async ({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"QC"});
  await page.goto(APP);
  await waitForHydration(page);
  const notice=page.getByTestId("privacy-notice");
  await expect(notice).toHaveAttribute("data-expanded","false");
  const link=notice.getByRole("link");
  const language=notice.getByTestId("privacy-language");
  for(const target of [link,language]) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  const a=(await link.boundingBox())!, b=(await language.boundingBox())!;
  expect(b.y>=a.y+a.height+7 || b.x>=a.x+a.width+23).toBeTruthy();
  await page.screenshot({path:info.outputPath("notice-fr-390x844-100.png")});
  await link.click();
  const body=await page.getByTestId("privacy-page").innerText();
  expect(body).not.toContain("En attente");
  expect(body).not.toMatch(/ [?!;:]/);
});

test("Text size changes the open notice without acknowledging it",async({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"BC"});
  await page.goto(APP);
  await waitForHydration(page);
  const notice=page.getByTestId("privacy-notice");
  await expect(notice).toBeVisible();
  await page.getByTestId("text-size-trigger").click();
  for(let step=0;step<4;step++) await page.getByRole("button",{name:"Bigger",exact:true}).click();
  await page.getByTestId("display-close").click();
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute("data-expanded","true");
  await expect(page.getByTestId("privacy-ok")).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>localStorage.getItem("mch.privacyNotice"))).toBeNull();
  await page.screenshot({path:info.outputPath("notice-en-390x844-live-200.png")});
});

for(const unreadable of [false,true]) test(`EEA saved helper only survives direct My calls and reload (unreadable=${unreadable})`,async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async()=>{await (window as any).__myCallHelperDb.setHelper({name:"Sarah",phone:"555-0100",email:""});});
  if(unreadable) await page.addInitScript(()=>{
    const get=IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get=function(query){if(this.name==="helper")throw new DOMException("Forced helper read failure","UnknownError");return get.call(this,query);};
  });
  await page.goto(APP+"my-calls");
  await expect(page.getByRole("heading",{name:"No calls yet"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"No calls yet"})).toBeVisible();
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("new EEA visitor without calls or helper goes to the front page",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
  await page.goto(APP+"my-calls");
  await expect(page).toHaveURL(APP);
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
});

test("Quebec footer follows the privacy language, independently of app language",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"CA","x-vercel-ip-country-region":"QC"});
  await page.goto(APP);
  const footer=page.getByTestId("privacy-footer");
  await expect(footer).toHaveText("Vie privée");
  await expect(footer).toHaveAttribute("href","/privacy?notice=fr");
  await expect(page.getByTestId("privacy-language")).toHaveAttribute("lang","en");
  await page.getByTestId("privacy-language").click();
  await expect(page.getByTestId("privacy-language")).toHaveAttribute("lang","fr");
  await expect(footer).toHaveText("Privacy");
  await expect(footer).toHaveAttribute("href","/privacy?notice=en");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
});

for(const step of [0,4]) test(`OK restores focus without scrolling at size ${step}`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSettings(page,{textStep:step,contrast:"normal"});
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.getByTestId("privacy-ok").click();
  await expect(page.locator("main h1")).toBeFocused();
  expect(await page.evaluate(()=>scrollY)).toBe(0);
  expect(await page.locator("main h1").evaluate(el=>getComputedStyle(el).boxShadow)).toBe("none");
});

test("privacy language on a fresh direct link does not change the app preview",async({page})=>{
  await page.goto(APP+"privacy?notice=fr");
  await expect(page.getByTestId("privacy-page")).toHaveAttribute("lang","fr");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await expect(page.getByRole("link",{name:"Read this notice in English"})).toHaveAttribute("lang","en");
  await page.goto(APP+"privacy/?lang=fr&notice=fr");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await expect(page.getByTestId("privacy-footer")).toHaveCount(0);
});

test("trailing slash helper and listening retain their route exceptions",async({page})=>{
  await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
  await page.goto(APP+"helper/confirm/");
  await expect(page.getByTestId("helper-confirm")).toBeVisible();
  await expect(page.getByTestId("privacy-notice")).toHaveCount(0);
  await page.goto(APP+"listening/");
  await expect(page).toHaveURL(/\/allow-microphone/);
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
});

for (const lang of ["en", "fr"] as const) {
  test(`EU legal basis uses the approved ${lang} copy and three bullets`, async ({ page }) => {
    await page.goto(`${APP}privacy?notice=${lang}`);
    const notice = page.getByTestId("privacy-page");
    const legal = notice.getByTestId("privacy-legal-basis");
    const expected = {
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
}[lang];
    await expect(legal.locator("p")).toHaveText(expected.intro);
    await expect(legal.locator("ul > li")).toHaveText(expected.items);
    if (lang === "fr") {
      const text = await legal.innerText();
      expect(text).toContain("RGPD\u00a0:");
      expect(text).not.toMatch(/ [?!;:]/);
    }
    await expect(notice).not.toContainText(/Waiting for|En attente/);
  });
}
