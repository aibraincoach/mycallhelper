// Installed from the existing pre-paint script. A rule is emitted only when a
// complete word would exceed its heading's own content box. CSSOM rules avoid
// changing hydrated React markup; the selector is rebuilt if the DOM moves.
export const V5_HEADING_FIT_SCRIPT = String.raw`(() => {
  const selector = 'h1,h2,h3,h4,h5,h6,.v5-display,.v5-title,.v5-stop-hangup,[data-more-below-heading],[data-v5-heading]';
  const root = document.documentElement;
  const sheet = document.getElementById('v5-heading-fits')?.sheet;
  if (!sheet) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const observed = new Map();
  let fitted = new Map();
  let written = '';

  function contentWidth(el, style) {
    return el.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
  }
  function pathFor(el) {
    const parts = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const parent = node.parentElement;
      if (!parent) return '';
      parts.unshift(':nth-child(' + (Array.prototype.indexOf.call(parent.children, node) + 1) + ')');
    }
    return 'body > ' + parts.join(' > ');
  }
  function clearRules() {
    while (sheet.cssRules.length) sheet.deleteRule(0);
    written = '';
  }
  function applyRules() {
    const rules = [];
    for (const [el, size] of fitted) {
      if (!el.isConnected) continue;
      const path = pathFor(el);
      if (path) rules.push(path + '{font-size:' + size + 'px!important}');
    }
    const next = rules.join('\n');
    if (next === written) return;
    clearRules();
    for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length);
    written = next;
  }
  function neededSize(el, style, width) {
    const requested = parseFloat(style.fontSize);
    const scale = parseFloat(getComputedStyle(root).getPropertyValue('--text-scale')) || 1;
    const base = Math.min(requested, parseFloat(style.getPropertyValue('--v5-heading-base')) || requested / scale);
    if (!Number.isFinite(requested) || width <= 0 || requested <= base) return null;
    const words = (el.textContent || '').trim().split(/[\t\r\n\f ]+/).filter(Boolean);
    if (!words.length) return null;
    if (!ctx) return base;
    const letterSpacing = parseFloat(style.letterSpacing) || 0;
    const longest = size => {
      ctx.font = style.fontStyle + ' ' + style.fontWeight + ' ' + size + 'px ' + style.fontFamily;
      if ('fontKerning' in ctx) ctx.fontKerning = style.fontKerning;
      return words.reduce((max, word) => Math.max(max, ctx.measureText(word).width + Math.max(0, Array.from(word).length - 1) * letterSpacing), 0);
    };
    try {
      if (longest(requested) <= width) return null;
      if (longest(base) > width) return base;
      let low = base, high = requested;
      // One tenth of a pixel is finer than the displayed size controls.
      while (high - low > 0.05) {
        const middle = (low + high) / 2;
        if (longest(middle) <= width) low = middle;
        else high = middle;
      }
      return Math.max(base, Math.floor(low * 10) / 10);
    } catch {
      return base;
    }
  }
  function headings() {
    if (!document.querySelector('[data-v5-screen]')) return [];
    return [...document.querySelectorAll(selector)].filter(el =>
      !el.closest('[data-v5-legacy],.visually-hidden') && !el.matches('.v5-stop-word') && !el.querySelector('.v5-stop-word'));
  }
  function signature(el) {
    const style = getComputedStyle(el);
    return [contentWidth(el, style), style.fontSize, style.fontFamily, style.fontWeight].join('|');
  }
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
    if (entries.some(entry => observed.get(entry.target) !== signature(entry.target))) refresh();
  });
  function refresh() {
    if (!document.body) return;
    // Read the original responsive type tokens and their existing caps, not a
    // previous fit. The stylesheet is restored in the same synchronous turn.
    clearRules();
    const all = headings();
    fitted = new Map();
    for (const el of all) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || !el.getClientRects().length) continue;
      const size = neededSize(el, style, contentWidth(el, style));
      if (size !== null) fitted.set(el, size);
    }
    applyRules();
    const current = new Set(all);
    for (const el of observed.keys()) {
      if (!current.has(el)) { resize?.unobserve(el); observed.delete(el); }
    }
    for (const el of all) {
      if (!observed.has(el)) resize?.observe(el);
      observed.set(el, signature(el));
    }
  }
  function hasHeading(node) {
    return node.nodeType === 1 && (node.matches(selector + ',[data-v5-screen]') || node.querySelector(selector + ',[data-v5-screen]'));
  }
  // Mutation observers run before paint, including while the initial server
  // markup is parsed, and when React changes a warning or a saved name.
  new MutationObserver(records => {
    const changed = records.some(record => {
      if (record.type === 'attributes') {
        return record.target === root || record.target.matches('[data-v5-screen]') || record.target.closest(selector);
      }
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      return target?.closest(selector) || [...record.addedNodes, ...record.removedNodes].some(hasHeading);
    });
    if (changed) refresh();
    else if (fitted.size && records.some(record => record.type === 'childList')) applyRules();
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['data-text-step','data-v5-screen','class','style','hidden','open','data-open'] });
  window.addEventListener('resize', refresh);
  window.addEventListener('load', refresh, { once: true });
  document.fonts?.ready.then(refresh);
  document.fonts?.addEventListener('loadingdone', refresh);
  document.addEventListener('DOMContentLoaded', refresh, { once: true });
  refresh();
})();`;
