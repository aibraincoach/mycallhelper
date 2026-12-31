import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, say, SAMPLE_LINES } from "./listening-script";
import { en } from "../lib/i18n";
import { mintInviteToken } from "../lib/server/helper-email/consent";

test.use({ allowedConsoleErrors: [/404/] });

type Finding = { rule: string; element: string; actual: string };

async function audit(page: Page, state: string, info: TestInfo) {
  await page.evaluate(() => document.fonts.ready);
  const findings = await page.evaluate(() => {
    const out: Finding[] = [];
    const root = getComputedStyle(document.documentElement);
    const scale = Number(root.getPropertyValue("--text-scale"));
    const highContrast=document.documentElement.dataset.contrast === "high";
    const shown = (node: Element) => {
      const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
      return rect.width > 1 && rect.height > 1 && css.display !== "none" && css.visibility === "visible" &&
        !node.closest("[hidden],.visually-hidden,[aria-hidden=true]") && Number(css.opacity) !== 0;
    };
    const name = (node: Element) => node.getAttribute("data-testid") ?? node.getAttribute("aria-label") ?? node.textContent?.trim().slice(0,80) ?? node.tagName;
    const fail = (rule: string, node: Element, actual: string) => out.push({rule,element:name(node),actual});
    const color = (value: string) => {
      const r = value.match(/rgba?\(([^)]*)\)/)?.[1].split(/[, /]+/).map(Number);
      return r && r.length >= 3 ? [r[0],r[1],r[2],r[3] ?? 1] : null;
    };
    const luminance = (rgb: number[]) => rgb.slice(0,3).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
    const ratio = (a: number[], b: number[]) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
    const background = (node: Element): number[] => {
      let e: Element|null = node;
      while(e) {
        const c=color(getComputedStyle(e).backgroundColor);
        if(c && c[3]===1) return c;
        e=e.parentElement;
      }
      return [255,255,255,1];
    };
    const probe = document.createElement("span");
    document.body.append(probe);
    const allowed = new Set<string>();
    for(const key of ["page","card","sunken","ink","muted","line","control","accent","accent-pressed","stop","careful-bg","careful-edge","careful-ink","careful-tag","careful-dot","ok"]){
      probe.style.color=`var(--c-${key})`;
      allowed.add(getComputedStyle(probe).color);
    }
    probe.remove();
    const sizes = new Set<string>();
    const allowedSizes = new Set([17,20,26,34,44,64].map(size => size*scale));
    allowedSizes.add(Math.min(52*scale,80));
    const surface = document.querySelector('[role="dialog"][data-open="true"],dialog[open]') ?? document.body;
    for(const node of surface.querySelectorAll("*")){
      if(!shown(node))continue;
      const css=getComputedStyle(node);
      if(Array.from(node.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim())){
        sizes.add(css.fontSize);
        const size = parseFloat(css.fontSize);
        const frenchStopFit = document.documentElement.lang === "fr" && node.matches(".v5-stop-word") && !!node.closest('[data-testid="front-example-stop"]') && size<=Math.min(52*scale,80);
        const cappedTitle = innerWidth < 400 && node.matches("h1,[data-testid=call-title]") && size === Math.min(34*scale,56);
        const tinyTitle = innerWidth < 360 && scale >= 1.75 && node.matches("h1") && size === 44;
        const headingBase = parseFloat(css.getPropertyValue("--v5-heading-base"));
        const fittedHeading = node.matches("h1,h2,h3,h4,h5,h6,[data-v5-heading],.v5-stop-hangup") &&
          [...(document.getElementById("v5-heading-fits") as HTMLStyleElement).sheet!.cssRules].some(rule =>
            rule instanceof CSSStyleRule && node.matches(rule.selectorText) && parseFloat(rule.style.fontSize) === size) &&
          size >= headingBase && size <= headingBase*scale;
        if(!allowedSizes.has(size) && !cappedTitle && !tinyTitle && !fittedHeading && !frenchStopFit)fail("type size",node,css.fontSize);
        if(!css.fontFamily.includes("Atkinson Hyperlegible Next"))fail("font family",node,css.fontFamily);
        const ink=color(css.color);
        if(ink && ratio(ink,background(node))<(highContrast?7:4.5))fail("text contrast",node,ratio(ink,background(node)).toFixed(2));
        if(!allowed.has(css.color))fail("text color",node,css.color);
        for(const child of node.childNodes){
          if(child.nodeType!==Node.TEXT_NODE)continue;
          const text=child.textContent??"";
          for(const word of text.matchAll(/\p{L}{2,}(?:[’']\p{L}+)*/gu)){
            const address = [...text.matchAll(/[\w.@-]+\.(?:org|com|ca|gov)\b/g)].some(match =>
              word.index! >= match.index! && word.index! + word[0].length <= match.index! + match[0].length);
            if (address) continue;
            const range=document.createRange();
            range.setStart(child,word.index!);
            range.setEnd(child,word.index!+word[0].trimEnd().length);
            if(new Set([...range.getClientRects()].filter(rect=>rect.width>1).map(rect=>Math.round(rect.top))).size>1)
              fail("word split",node,word[0].trim());
          }
        }
      }
      if(css.backgroundColor!=="rgba(0, 0, 0, 0)" && !allowed.has(css.backgroundColor))fail("background color",node,css.backgroundColor);
      for(const side of ["Top","Right","Bottom","Left"] as const){
        if(parseFloat(css[`border${side}Width`])>0 && css[`border${side}Style`]!=="none" && css[`border${side}Color`] !== "rgba(0, 0, 0, 0)" && !allowed.has(css[`border${side}Color`]))fail("border color",node,css[`border${side}Color`]);
      }
      if(node.matches("button,a[href]") && color(css.backgroundColor)?.[3]===1){
        const rgb=color(css.backgroundColor)!;
        if(rgb[1]>rgb[0] && rgb[1]>rgb[2] && (node.getAttribute("data-v5-button")!=="main" || !allowed.has(css.backgroundColor)))fail("green button",node,css.backgroundColor);
      }
      if(node.matches("[data-v5-button]")){
        const rect=node.getBoundingClientRect();
        if(rect.height<55.5)fail("button height",node,String(rect.height));
        if(css.borderRadius!=="12px")fail("button radius",node,css.borderRadius);
        if(node.getAttribute("data-v5-button")==="plain"){
          const edge=color(css.borderTopColor);
          if(edge && ratio(edge,background(node))<3)fail("plain button edge contrast",node,ratio(edge,background(node)).toFixed(2));
        }
      }
    }

    const mains=[...surface.querySelectorAll('[data-v5-button="main"]')].filter(shown);
    // The nonmodal privacy notice is its own surface and has its own OK.
    for(const group of [mains.filter(el=>!el.closest("[data-privacy-notice]")),mains.filter(el=>el.closest("[data-privacy-notice]"))]){
      if(group.length>1)out.push({rule:"main button count",element:"screen",actual:group.map(name).join(", ")});
    }
    if(document.documentElement.scrollWidth>innerWidth+1)out.push({rule:"horizontal scroll",element:"document",actual:String(document.documentElement.scrollWidth-innerWidth)});
    const footer=document.querySelector('[data-testid="privacy-footer"]');
    const heading=document.querySelector("main h1") ?? document.querySelector("main h2");
    if(footer && heading && shown(heading) && shown(footer)){
      const gap=Math.abs(footer.getBoundingClientRect().left-heading.getBoundingClientRect().left);
      if(gap>1)out.push({rule:"Privacy footer alignment",element:"footer",actual:String(gap)});
    }
    if(innerWidth>=600){
      const reading=document.querySelector('[data-testid="allow-microphone-screen"],[data-testid="demo-start-screen"],[data-testid="helper-confirm"],[data-testid="help-screen"],[data-testid="privacy-page"],[data-testid="problem-page"],[data-testid="call-not-found"],[data-testid="not-found"],[class*="editWrap"]');
      if(reading && shown(reading)){
        const box=reading.getBoundingClientRect();
        if(Math.abs((box.left+box.right)/2-innerWidth/2)>1 || box.width>640.5)
          out.push({rule:"centered reading column",element:name(reading),actual:`${box.left}/${box.width}`});
      }
    }
    if(innerWidth>=1024){
      const left=document.querySelector(".v5-status-column") ?? document.querySelector('[data-testid="call-summary"] [class*="_sections_"]');
      const right=document.querySelector(".v5-notes-column") ?? document.querySelector('[data-testid="call-summary"] [class*="_transcript_"]');
      if(left && right && shown(left) && shown(right) && right.getBoundingClientRect().left<=left.getBoundingClientRect().right)
        out.push({rule:"two columns",element:"call",actual:"columns overlap or stack"});
    }
    return {scale, sizes:[...sizes],findings:out};
  });
  await page.screenshot({path:info.outputPath(`${state}.png`),animations:"disabled"});
  await page.keyboard.press("Tab");
  const focusFindings = await page.evaluate(()=>{
    const out: Finding[] = [];
    const scope = document.querySelector('[role="dialog"][data-open="true"],dialog[open]') ?? document.body;
    for(const control of scope.querySelectorAll<HTMLElement>("button,a[href],input,select,textarea")){
      if(control.matches(":disabled,[tabindex='-1']") || control.closest("[hidden],[aria-hidden=true]") || !control.getClientRects().length || getComputedStyle(control).visibility!=="visible")continue;
      control.focus({preventScroll:true});
      if(document.activeElement!==control)continue;
      const css=getComputedStyle(control);
      if(css.boxShadow==="none" && (css.outlineStyle==="none" || parseFloat(css.outlineWidth)===0)){
        out.push({rule:"focus ring",element:control.getAttribute("data-testid")??control.textContent?.trim().slice(0,80)??control.tagName,actual:"none"});
      }
    }
    (document.activeElement as HTMLElement|null)?.blur();
    return out;
  });
  findings.findings.push(...focusFindings);
  console.log("V5 DESIGN AUDIT",state,JSON.stringify(findings));
  return findings.findings.map(f=>({...f,state}));
}

test("V5 audit deliberately detects broken words, invented type, green button, border and high contrast",async({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await seedSettings(page,{textStep:0,contrast:"high"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(()=>{
    const root=document.querySelector('[data-testid="front-page"]')!;
    const insert=(tag:string,id:string,style:string,text:string)=>{
      const el=document.createElement(tag);el.dataset.testid=id;el.style.cssText=style;el.textContent=text;root.append(el);
    };
    insert("p","fault-last-word","width:60px;word-break:break-all;font-size:20px","Longword");
    insert("p","fault-comma-word","width:60px;word-break:break-all;font-size:20px","Longword, next.");
    insert("p","fault-full-stop-word","width:60px;word-break:break-all;font-size:20px","Longword.");
    insert("p","fault-size","font-size:23px","Unapproved size");
    insert("button","fault-green","background:#1f5c46;color:white","Wrong green button");
    insert("p","fault-border","border:2px solid magenta","Wrong border");
    insert("p","fault-contrast","background:white;color:#666666","Insufficient high contrast");
  });
  const findings=await audit(page,"deliberate-faults",info);
  for(const [element,rule] of [["fault-last-word","word split"],["fault-comma-word","word split"],["fault-full-stop-word","word split"],["fault-size","type size"],["fault-green","green button"],["fault-border","border color"],["fault-contrast","text contrast"]])
    expect(findings.some(f=>f.element===element&&f.rule===rule),`${element}: ${rule}`).toBe(true);
});

for(const cell of [{width:390,height:844,step:0},{width:1366,height:768,step:0},{width:390,height:844,step:4},{width:1366,height:768,step:4},{width:320,height:568,step:4}] as const) {
  test(`V5 design audit ${cell.width}x${cell.height} ${100+25*cell.step}%`,async({page},info)=>{
    test.setTimeout(180_000);
    await page.setViewportSize(cell);
    // The live call uses real time, with its real elapsed timer.
    await page.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
    await page.addInitScript(()=>{
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) { super(options); void super.suspend(); }
        get state(): AudioContextState { return "suspended"; }
        resume(): Promise<void> { return new Promise(()=>{}); }
      } as typeof AudioContext;
    });
    await seedSettings(page,{textStep:cell.step,contrast:"normal"});
    const findings: Awaited<ReturnType<typeof audit>>=[];
    const capture=async(state:string)=>findings.push(...await audit(page,state,info));
    const visit=async(url:string,state:string,ready?:string)=>{
      await page.goto(url);
      if(url.includes("#"))await page.reload();
      await waitForHydration(page);
      if(ready)await expect(page.getByTestId(ready)).toBeVisible();
      await capture(state);
    };
    await visit(APP,"front","front-page");
    await visit("/allow-microphone","microphone","allow-microphone-screen");
    await visit("/demo","sample-start","demo-start-screen");
    await visit(MY_CALLS,"my-calls-empty","call-list-empty");
    await page.evaluate(async()=>{
      const db=(window as any).__myCallHelperDb;
      const base={title:"A call from the bank",startTime:"2026-12-29T12:00:00Z",length:120,about:["They asked about the account."],fullText:"They asked about the account.",notes:["They asked about the account."],checked:true,summaryFailed:false,reasons:[],todoStates:{},falseAlarm:false,hungUp:true};
      const records=[
        {id:"stop",verdict:"stop",reasons:[{quote:"They asked about the account.",why:"A real bank never asks you for a code."}]},
        {id:"careful",verdict:"careful",reasons:[{quote:"They asked about the account.",why:"Real companies do not rush you."}]},
        {id:"ok",verdict:"ok"},
        {id:"unchecked",verdict:"ok",checked:false,checkedUpTo:0,summaryFailed:true,about:[]},
        {id:"partly",verdict:"ok",checked:true,checkedUpTo:10,summaryFailed:true,about:[]},
        {id:"false-alarm",verdict:"stop",falseAlarm:true},
        {id:"nothing-heard",verdict:"ok",checked:false,checkedUpTo:0,summaryFailed:false,about:[],fullText:"",notes:[]},
      ];
      for(const record of records)await db.putCall({...base,...record,id:`audit-${record.id}`});
    });
    await visit(MY_CALLS,"my-calls","call-list");
    const savedCases=[
      ["stop","stop",en.summary.verdict.stop.heading],
      ["careful","careful",en.summary.verdict.careful.heading],
      ["ok","ok",en.summary.verdict.ok.heading],
      ["unchecked","unchecked",en.summary.unchecked.heading],
      ["partly","unchecked",en.summary.uncheckedPartly.heading],
      ["false-alarm","careful",en.summary.falseAlarmHeading],
      ["nothing-heard","none",en.summary.noWords.heading],
    ];
    for(const [id,verdict,heading] of savedCases){
      await page.goto(`/call?id=audit-${id}`);
      await waitForHydration(page);
      const card=page.getByTestId("verdict-card");
      await expect(card).toHaveAttribute("data-verdict",verdict);
      await expect(card.getByRole("heading")).toHaveText(heading);
      if(id==="careful")await expect(card).toContainText(en.summary.carefulSeeBelow);
      if(id==="false-alarm")await expect(card).not.toContainText(en.summary.carefulSeeBelow);
      await capture(`saved-${id}`);
    }
    await visit("/help","help","help-screen");
    await page.getByTestId("text-size-trigger").click();
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open","true");
    await capture("text-size");
    await page.getByTestId("display-close").click();
    await visit("/?mode=edit","person","helper-form");
    await visit("/problem","problem","problem-page");
    await visit("/call?id=missing","call-not-found","call-not-found");
    await visit("/missing-audit-page","page-not-found","not-found");
    await visit("/helper/confirm","helper-expired","helper-confirm");
    const token=mintInviteToken({email:"helper@example.test",helperName:"Helper",personFirstName:"Sarah"},Date.now(),"playwright-test-session-secret");
    await visit(`/helper/confirm#t=${encodeURIComponent(token)}&a=agree`,"helper-agree","helper-confirm-yes");
    await visit("/privacy","privacy","privacy-page");
    await page.setExtraHTTPHeaders({"x-vercel-ip-country":"DE"});
    await visit(APP,"privacy-panel","privacy-notice");
    await page.setExtraHTTPHeaders({});
    await page.clock.install({time: new Date()});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:null,reminder:true});
    await capture("listening-reminder");
    await page.waitForTimeout(650); await page.getByTestId("said-it").click();
    await expect(page.getByTestId("said-it")).toHaveCount(0);
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card")).toContainText("No warning signs yet");
    await page.waitForTimeout(1100);
    await capture("listening-calm");
    await say(page,SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await capture("listening-careful");
    await say(page,SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await capture("listening-stop");
    await info.attach("design-findings",{body:JSON.stringify(findings,null,2),contentType:"application/json"});
    expect(findings,"V5 design findings").toEqual([]);
  });
}

test("loading My calls and sample start keeps the new page background and stable header",async({page})=>{
  await page.setViewportSize({width:1366,height:768});
  await page.addInitScript(()=>{
    const Original=window.AudioContext;
    window.AudioContext=class extends Original{
      constructor(options?:AudioContextOptions){super(options);void super.suspend();}
      get state():AudioContextState{return "suspended";}
      resume():Promise<void>{return new Promise(()=>{});}
    } as typeof AudioContext;
    const frames:Array<{background:string;headerHeight:number;headerY:number}>=[];
    (window as any).__layoutFrames=frames;
    const frame=()=>{
      const header=document.querySelector("[data-v5-header]");
      if(header){
        const box=header.getBoundingClientRect();
        frames.push({background:getComputedStyle(document.body).backgroundColor,headerHeight:box.height,headerY:box.y});
      }
      if(frames.length<180)requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  for(const [url,ready] of [["/my-calls","call-list-empty"],["/demo","demo-start-screen"]]){
    await page.goto(url);
    await expect(page.getByTestId(ready)).toBeVisible();
    const frames=await page.evaluate(()=>(window as any).__layoutFrames) as Array<{background:string;headerHeight:number;headerY:number}>;
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.every(frame=>frame.background==="rgb(246, 244, 239)"&&frame.headerHeight===72&&frame.headerY===0)).toBe(true);
  }
});
