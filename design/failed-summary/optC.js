(()=>{const ban=document.querySelector('[data-testid="summary-failed"]');
const full=document.querySelector('[data-testid="failed-summary-full-text"]');if(full)full.style.display='none';
const box=document.createElement('div');box.className=ban.className;
box.style.cssText='display:flex;flex-direction:column;align-items:flex-start;gap:var(--space-3)';
const p=document.createElement('p');p.style.margin='0';p.textContent="I couldn't write a summary of this call. Everything that was said is saved.";
const btn=document.createElement('button');btn.type='button';btn.textContent='Show everything that was said';
btn.style.cssText='min-height:56px;max-width:100%;padding:10px 16px;border:none;border-radius:14px;box-sizing:border-box;background:var(--color-brand);color:var(--color-on-brand);font:inherit;font-weight:700;text-align:left;cursor:pointer';
btn.onclick=()=>{[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Everything that was said').click();scrollTo(0,0)};
box.append(p,btn);ban.style.display='none';ban.before(box);})();
