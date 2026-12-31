import { expect, test } from "./fixtures";
import { APP, MY_CALLS, pinPageToTodayNoon, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// A brown row, first in the scrolling list, says what the person is for. The old
// "Your person" button is gone. French and Spanish are reviewer drafts.

async function seed(
  page: import("@playwright/test").Page,
  call: Record<string, unknown> | null,
  helper: Record<string, unknown> | null,
  emailLive: boolean,
): Promise<void> {
  await page.addInitScript((live) => {
    (window as unknown as { __mchHelperEmailLive: boolean }).__mchHelperEmailLive = live;
  }, emailLive);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ c, h }) => {
      const db = window as unknown as {
        __myCallHelperDb: {
          putCall(x: unknown): Promise<void>;
          setHelper(x: unknown): Promise<void>;
        };
      };
      if (c) await db.__myCallHelperDb.putCall(c);
      if (h) await db.__myCallHelperDb.setHelper(h);
    },
    { c: call, h: helper },
  );
  await page.reload();
  await waitForHydration(page);
  // The list, the row and the fonts arrive after hydration: measure only once they are in place.
  if (call) await page.getByTestId("call-row").first().waitFor();
  if (call && helper) await page.getByTestId("helper-line").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

function call(id: string): Record<string, unknown> {
  return {
    id,
    startTime: new Date().toISOString(),
    length: 120,
    title: "Call from 555-0123",
    about: [],
    notes: ["First note."],
    fullText: "Full call text.",
    verdict: "ok",
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  };
}

// V5 uses a page-flow person row, with no circle and no separate scrolling call list.
for (const lang of ["en", "fr", "es"] as const) for (const contrast of ["normal", "high"] as const) {
  for (const emailLive of [false,true]) for (const saved of [false,true]) {
    test(`V5 person row ${lang} ${contrast} email ${emailLive} saved ${saved}`, async ({page}) => {
      await page.setViewportSize({width:390,height:844});
      await seedSettings(page,{textStep:0,contrast});
      if(lang!=="en") await previewLang(page,lang);
      const helper=saved?{name:"Sarah",email:"sarah@example.com",phone:"416-555-0123"}:null;
      await seed(page,call("person-matrix"),helper,emailLive);
      const row=page.getByTestId("helper-line");
      await expect(row).toHaveAttribute("href",/mode=edit$/);
      await expect(row).toHaveAttribute("data-has-person",String(saved));
      if(saved) {
        await expect(row).toContainText("Sarah");
        await expect(row).toHaveAccessibleName(/Sarah/);
        await expect(row.locator("[data-person-change]")).toBeVisible();
        if(emailLive) await expect(row).toContainText("sarah@example.com");
        else await expect(row).not.toContainText("sarah@example.com");
      } else await expect(row).toHaveAccessibleName(/\S/);
      for(const [width,height] of [[320,568],[360,640],[390,844],[430,932],[820,1180],[1280,800]]) for(const step of [0,2,4]) {
        await page.setViewportSize({width,height});
        await page.evaluate(step=>document.documentElement.dataset.textStep=String(step),step);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const geometry=await row.evaluate(el=>{
          const bounds=el.getBoundingClientRect();
          const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
          const range=document.createRange();
          let clipped=0;
          for(let n=walker.nextNode();n;n=walker.nextNode()){
            range.selectNodeContents(n);
            for(const r of range.getClientRects()) if(r.width>1 && (r.left<bounds.left-1||r.right>bounds.right+1||r.top<bounds.top-1||r.bottom>bounds.bottom+1)) clipped++;
          }
          return {clipped,overflow:document.documentElement.scrollWidth-innerWidth};
        });
        expect(geometry,`${width}x${height} ${step}`).toEqual({clipped:0,overflow:0});
        await row.scrollIntoViewIfNeeded();
        await expect(row).toBeInViewport();
        await page.getByTestId("call-row").first().scrollIntoViewIfNeeded();
        await expect(page.getByTestId("call-row").first()).toBeInViewport();
      }
      await row.click();
      await expect(page.getByTestId("helper-form")).toBeVisible();
      if(saved) await expect(page.getByLabel(/name|nom|nombre/i).first()).toHaveValue("Sarah");
    });
  }
}

test("V5 long helper name is whole and accessible",async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  const name="Abcdefghij".repeat(4);
  await seed(page,call("long-name"),{name,email:"",phone:"416-555-0123"},false);
  const row=page.getByTestId("helper-line");
  await expect(row).toContainText(name);
  await expect(row).toHaveAccessibleName(new RegExp(name));
  expect(await row.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});

test("V5 empty calls hides the person row; search hides it without losing stored helper",async({page})=>{
  await seed(page,null,null,true);
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  for(let n=0;n<6;n++) await seed(page,call(`search-${n}`),{name:"Sarah",email:"sarah@example.com",phone:"416-555-0123"},true);
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  await page.getByTestId("search-button").click();
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  await page.getByTestId("search-open").getByRole("button",{name:"Close"}).click();
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
});

for(const name of ["Christopher","Margaret","Dr. Anne-Marie"]) test(`V5 familiar person name ${name} never breaks mid-word`, async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:2,contrast:"normal"});
  await seed(page,call("familiar"),{name,email:"",phone:"416-555-0123"},false);
  const row=page.getByTestId("helper-line");
  for(const step of [2,3,4]){
    await page.evaluate(step=>document.documentElement.dataset.textStep=String(step),step);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const breaks=await row.locator("[data-person-name-line]").evaluate(el=>{
      const range=document.createRange(); const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const found:string[]=[];
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        const text=node.textContent??"";let prev=0;
        for(let i=0;i<text.length;i++){range.setStart(node,i);range.setEnd(node,i+1);const top=range.getBoundingClientRect().top;
          if(i&&top>prev+2&&/\p{L}/u.test(text[i])&&/\p{L}/u.test(text[i-1]))found.push(text);prev=top;}
      }return found;
    });
    expect(breaks,`${name} step ${step}`).toEqual([]);
    await expect(row.locator("[data-person-change]")).toBeVisible();
  }
});

for (const running of [false, true]) for (const width of [390,1280]) {
  test(`My calls keyboard walk exits after ${running?"running":"saved"} call at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:844});
    await seedSettings(page,{textStep:0,contrast:"normal"});
    const record=running
      ? {...call("keyboard-running"),length:0,lastActiveAt:new Date().toISOString(),fullText:"",notes:[]}
      : {...call("keyboard-saved"),hungUp:true};
    await seed(page,record,{name:"Sarah",email:"",phone:"416-555-0123"},false);
    await expect(page.getByTestId("call-row")).toHaveCount(1);
    await expect(page.getByTestId("delete-all-calls")).toHaveCount(running?0:1);
    const start=page.getByRole("button",{name:"Start listening",exact:true});
    await expect(start).toBeVisible();
    const stops: string[]=[];
    let leftPage=false;
    for(let i=0;i<20;i++){
      await page.keyboard.press("Tab");
      const focus=await page.evaluate(()=>{
        const el=document.activeElement as HTMLElement;
        if(el===document.body)return {label:"body",ring:false,clipped:false};
        const label=el.closest('[data-testid="call-row"]')?"call-row":el.dataset.testid||el.textContent?.trim()||el.tagName;
        const r=el.getBoundingClientRect(), shadow=getComputedStyle(el).boxShadow;
        let clipped=false;
        if(label==="Start listening"){
          for(let parent=el.parentElement;parent;parent=parent.parentElement){
            const cs=getComputedStyle(parent),b=parent.getBoundingClientRect();
            if(/hidden|clip|auto|scroll/.test(cs.overflowX)&&(r.left-5<b.left-1||r.right+5>b.right+1))clipped=true;
            if(/hidden|clip|auto|scroll/.test(cs.overflowY)&&(r.top-5<b.top-1||r.bottom+5>b.bottom+1))clipped=true;
          }
        }
        return {label,ring:el.matches(":focus-visible")&&(shadow!=="none"||getComputedStyle(el).outlineStyle!=="none"),clipped};
      });
      if(focus.label==="body"){leftPage=true;break;}
      expect(stops, "no duplicate or ghost keyboard stop").not.toContain(focus.label);
      stops.push(focus.label);
      if(focus.label==="Start listening"){
        await expect(start).toBeFocused();
        expect(focus.ring).toBe(true);
        expect(focus.clipped,"Start listening focus ring survives ancestor clipping").toBe(false);
      }
    }
    const header=["top-bar-brand","top-bar-help","text-size-trigger"];
    const list=["helper-line","call-row",...(!running?["delete-all-calls"]:[])];
    expect(stops).toEqual(width<600?[...header,...list,"Start listening","privacy-footer"]:[...header,"Start listening",...list,"privacy-footer"]);
    expect(leftPage,"Tab leaves page controls").toBe(true);
    expect(stops).toContain("helper-line");
    expect(stops).toContain("call-row");
    expect(stops).toContain("Start listening");
    expect(stops.indexOf("helper-line")).toBeLessThan(stops.indexOf("call-row"));
    if(running)expect(stops).not.toContain("delete-all-calls");
    else expect(stops.indexOf("delete-all-calls")).toBeGreaterThan(stops.indexOf("call-row"));
    if(width<600)expect(stops.indexOf("Start listening")).toBeGreaterThan(stops.indexOf("call-row"));
    else expect(stops.indexOf("Start listening")).toBeLessThan(stops.indexOf("call-row"));
  });
}
