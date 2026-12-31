import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { waitForWarningScrollHold } from "./helpers";
import { pressRectsOverlap, type PressRect } from "../lib/v5-press-regions";

type Proof = { owner: number; selector: string; label: string; testId?: string; region: PressRect; base: PressRect; desired: PressRect; falseAlarm: boolean; inline: boolean; button: boolean; expandable: boolean; textTarget: boolean; protected: boolean };

function readPressProof(): Proof[] {
  const selector = 'a[href], button, input, select, textarea, [role=menuitem], [role=checkbox], label:has(input[type=checkbox])';
  const scopes = '[data-v5-screen], [data-v5-header], [data-testid="listening-help-sheet"]';
  const modal = [...document.querySelectorAll('dialog[open], [role=dialog][aria-modal=true]')].reverse().find(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const elements = modal ? [...modal.querySelectorAll<HTMLElement>(selector)] : [...document.querySelectorAll<HTMLElement>(selector)].filter(el => el.closest(scopes));
  const result: Proof[] = [];
  const rect = (r: DOMRect): PressRect => ({ left:r.left, right:r.right, top:r.top, bottom:r.bottom });
  const union = (a: PressRect,b: PressRect): PressRect => ({left:Math.min(a.left,b.left),top:Math.min(a.top,b.top),right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)});
  for (const [owner, el] of elements.entries()) {
    if (el.matches('input[type=checkbox]') && el.closest('label')) continue;
    const css = getComputedStyle(el);
    const boxes = [...el.getClientRects()].filter(r=>r.width>1&&r.height>1);
    if (!boxes.length || css.visibility !== 'visible' || el.closest('[inert]') || (el.closest('[aria-hidden=true]') && !el.closest('[data-testid=more-below]'))) continue;
    const id = el.dataset.v5PressId;
    const parts:string[]=[];
    for(let node:Element|null=el;node&&node!==document.body;node=node.parentElement){
      if(!node.parentElement)break;
      parts.unshift(`:nth-child(${Array.from(node.parentElement.children).indexOf(node)+1})`);
    }
    const targetSelector=id?`[data-v5-press-id="${id}"]`:`body > ${parts.join(" > ")}`;
    const pseudo = getComputedStyle(el,'::after');
    const inline = css.display === 'inline';
    const base = rect(el.getBoundingClientRect());
    const origin = inline ? rect(boxes[0]) : base;
    const button = el.matches('[data-v5-button], input, select, textarea, label') || (el.tagName==='BUTTON' && pseudo.content==='none');
    const falseAlarm = el.matches('[data-testid=false-alarm]');
    const expandable = pseudo.content !== 'none' && pseudo.position==='absolute' && (pseudo.clipPath.startsWith('path(') || el.matches('.v5-call-link'));
    const textTarget = el.matches('a[href], button, [role=menuitem]') && !el.matches('[data-v5-button], [role=switch]');
    const common = {owner, selector:targetSelector, label:el.getAttribute('aria-label')??el.innerText.trim(),testId:el.dataset.testid, inline, button,falseAlarm,expandable,textTarget,protected:!expandable};
    if (!expandable) { result.push({...common,base,desired:base,region:base}); continue; }
    const x=origin.left+(parseFloat(css.borderLeftWidth)||0)+(parseFloat(pseudo.left)||0);
    const y=origin.top+(parseFloat(css.borderTopWidth)||0)+(parseFloat(pseudo.top)||0);
    const paths=[...pseudo.clipPath.matchAll(/M ([\d.-]+) ([\d.-]+) H ([\d.-]+) V ([\d.-]+) H [\d.-]+ Z/g)];
    const regions=paths.length?paths.map(m=>({left:x+Number(m[1]),top:y+Number(m[2]),right:x+Number(m[3]),bottom:y+Number(m[4])})):
      [{left:x,top:y,right:x+parseFloat(pseudo.width),bottom:y+parseFloat(pseudo.height)}];
    const words:PressRect[]=[];
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(!node.textContent?.trim()||node.parentElement?.closest('.visually-hidden'))continue;
      const range=document.createRange();range.selectNodeContents(node);
      for(const r of range.getClientRects()) if(r.width>1&&r.height>1)words.push(rect(r));
    }
    for(const region of regions){
      const matching=boxes.map(rect).filter(b=>b.left<region.right&&b.right>region.left&&b.top<region.bottom&&b.bottom>region.top);
      const natural=inline&&matching.length?matching.reduce(union):base;
      const lineWords=words.filter(b=>b.left<region.right&&b.right>region.left&&b.top<region.bottom&&b.bottom>region.top);
      const w=lineWords.length?lineWords.reduce(union):natural;
      const middle=(w.top+w.bottom)/2;
      const desired=union(natural,{left:w.left-8,right:w.right+8,top:middle-24,bottom:middle+24});
      result.push({...common,base:natural,desired,region});
    }
  }
  return result;
}
export async function pressProof(page: Page): Promise<Proof[]> {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#v5-link-press-areas')).toBeAttached();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  return page.evaluate(readPressProof);
}

export async function auditVisible(page: Page, screen: string) {
  const proof = await pressProof(page);
  const viewport = page.viewportSize()!;
  const visible = proof.filter(target => target.base.top >= 0 && target.base.bottom <= viewport.height && target.base.left >= 0 && target.base.right <= viewport.width);
  const actual = await page.evaluate(targets => targets.filter(target => {
    const el = document.querySelector(target.selector);
    if (!el) return false;
    const r = target.base;
    // The base glyphs can be visible just above a fixed dock while the
    // padded press region still extends underneath it. Measure that link
    // only when the entire region is exposed; it must be reached later.
    const buried = [...document.querySelectorAll<HTMLElement>("[data-v5-page-dock]")].some(dock => {
      if (dock.contains(el) || !dock.getClientRects().length || getComputedStyle(dock).position !== "fixed") return false;
      const b=dock.getBoundingClientRect(), a=target.region;
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
    if(buried && target.expandable)return false;
    // A control partly under a fixed bar is not wholly present in this
    // view. Audit it after scrolling it into the unobscured content area.
    const points = [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2],
      [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]];
    return points.every(([x,y]) => { const hit = document.elementFromPoint(x,y); return !!hit && (el === hit || el.contains(hit)); });
  }), visible);
  const short = actual.filter(target => target.textTarget && target.region.bottom - target.region.top < 23.9);
  const smaller = actual.filter(({ region, base }) => region.left > base.left + .1 || region.right < base.right - .1 || region.top > base.top + .1 || region.bottom < base.bottom - .1);
  const isolated = actual.filter(target => target.expandable && !proof.some(other =>
    other.owner !== target.owner && pressRectsOverlap(target.desired, other.desired, target.falseAlarm && other.button ? 24 : 0)));
  const undersized = isolated.filter(({ region, desired }) => region.bottom - region.top < 47.9 ||
    region.left > desired.left + .1 || region.right < desired.right - .1);
  const menuRows = actual.filter(target => target.protected && ['Read aloud', 'Rename', 'Email', 'Delete'].includes(target.label));
  const overlaps: { a: string; b: string }[] = [];
  for (let i = 0; i < actual.length; i++) for (let j = i + 1; j < actual.length; j++) {
    const a = actual[i], b = actual[j];
    if (a.owner !== b.owner && pressRectsOverlap(a.region, b.region)) overlaps.push({ a: a.label, b: b.label });
  }
  const misses = await page.evaluate(targets => targets.flatMap(target => {
    if (!target.expandable) return [];
    const el = document.querySelector(target.selector)!;
    const r = target.region;
    const points = [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]];
    return points.filter(([x,y]) => x >= 0 && x < innerWidth && y >= 0 && y < innerHeight).flatMap(([x,y]) => {
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        if (/auto|hidden|scroll|clip/.test(css.overflowX + css.overflowY)) {
          const bounds = parent.getBoundingClientRect();
          if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return [];
        }
      }
      const hit = document.elementFromPoint(x,y);
      return hit && (el === hit || el.contains(hit)) ? [] : [{ label: target.label, x, y, hit: hit?.textContent?.trim().slice(0,60) }];
    });
  }), actual);
  console.log('V5 press areas', screen, JSON.stringify({ count: actual.length, short, smaller, undersized, overlaps, misses }));
  expect.soft(short, `${screen}: minimum 24px`).toEqual([]);
  expect.soft(smaller, `${screen}: existing press regions stay whole`).toEqual([]);
  expect.soft(undersized, `${screen}: isolated text targets get their full 48px and side extensions`).toEqual([]);
  for (const menu of menuRows) expect.soft(menu.region.bottom - menu.region.top, `${screen}: full menu row ${menu.label}`).toBeGreaterThanOrEqual(48);
  expect.soft(overlaps, `${screen}: distinct areas do not overlap`).toEqual([]);
  expect.soft(misses, `${screen}: extensions receive a real hit`).toEqual([]);
  const key = (target: Proof) => JSON.stringify([target.selector,target.region]);
  const reached = new Set(actual.map(key));
  return actual.filter(target => target.textTarget &&
    proof.filter(candidate => candidate.selector === target.selector)
      .every(candidate => reached.has(key(candidate))))
    .map(target => target.selector);
}

export async function auditTextTargets(page: Page, screen: string) {
  const initial = await pressProof(page);
  const seen = new Set(await auditVisible(page, screen));
  // A fixed bar may obscure part of the page during ordinary scrolling.
  // Measure every reachable text target when brought to the middle of its
  // own scroll area, rather than counting invisible rectangles as hit areas.
  for (const selector of new Set(initial.filter(target => target.textTarget).map(target => target.selector))) {
    if (seen.has(selector)) continue;
    const link = page.locator(selector);
    if (!await link.count() || !await link.isVisible()) continue;
    await waitForWarningScrollHold(page);
    await link.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    for (const reached of await auditVisible(page, `${screen}: scrolled target`)) seen.add(reached);
  }
  const missing = initial.filter(target => target.expandable && target.textTarget && !seen.has(target.selector));
  expect.soft(missing.map(target => target.label), `${screen}: every expandable link can be measured in view`).toEqual([]);
}

