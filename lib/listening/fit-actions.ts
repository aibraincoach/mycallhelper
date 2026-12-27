/** Keep emergency actions legible, using the room and font actually on screen (issue 488). */
const measured = new WeakMap<HTMLElement, { key: string; short: boolean; grew: number }>();

function lineCount(label: HTMLElement): number {
  const range = document.createRange();
  const lines = new Set<number>();
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.width > 0) lines.add(Math.round(rect.top));
    }
  }
  return lines.size;
}

/**
 * Returns how many px taller the actions are than with one-line labels; Infinity for a name so long
 * that the bar always stays on screen. `short`: the warning needs the room, so nothing is stacked
 * and the bar has 8px above and below its actions.
 */
export function fitActions(bar: HTMLElement, short = false): number {
  if (!bar.matches(".v4-stop-bar, .v4-after-bar")) return 0;
  const actions = [...bar.querySelectorAll<HTMLElement>(":scope > :is(button, a)")];
  const labels = actions.map((action) => action.querySelector<HTMLElement>(".v4-action-label")!);
  const styles = actions.map((action) => getComputedStyle(action));
  const html = document.documentElement;
  const key = JSON.stringify([
    bar.getBoundingClientRect().width, window.innerHeight, html.lang,
    html.dataset.textStep, html.dataset.contrast, document.fonts.status, bar.dataset.afterHangup,
    ...labels.map((label, i) => [label.textContent, styles[i].font, styles[i].paddingInline, styles[i].borderInlineWidth]),
  ]);
  const previous = measured.get(bar);
  if (previous?.key === key && previous.short === short) return previous.grew;
  const afterHangUp = bar.dataset.afterHangup === "helper";
  let grew = 0;

  delete bar.dataset.stack;
  delete bar.dataset.stackFallback;
  delete bar.dataset.tight;
  if (short) bar.dataset.tight = "true";
  bar.style.removeProperty("--action-columns");
  for (const action of actions) {
    delete action.dataset.lines;
    delete action.dataset.nameLine;
  }

  if (actions.length === 2) {
    const css = getComputedStyle(bar);
    const available = bar.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - parseFloat(css.columnGap);
    const context = document.createElement("canvas").getContext("2d")!;
    const widths = labels.map((label, i) => {
      const style = styles[i];
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const extra = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
      const text = label.textContent!.trim();
      // Round up because a fractional CSS pixel can otherwise wrap the last character.
      const width = (words: string) => Math.ceil(context.measureText(words).width + extra);
      const words = text.split(/\s+/);
      // Find the narrowest width permitting two whole-word lines.
      const twoLines = words.slice(1).reduce((best, _, index) => {
        const split = index + 1;
        return Math.min(best, Math.max(width(words.slice(0, split).join(" ")), width(words.slice(split).join(" "))));
      }, width(text));
      const name = label.querySelector<HTMLElement>(".v4-stop-call-name");
      return {
        natural: width(text),
        twoLines,
        name,
        nameWidth: name ? Math.max(width(name.textContent!), width(text.slice(0, -name.textContent!.length).trim())) : 0,
      };
    });
    const [left, right] = widths;
    let leftWidth = available / 2;
    if (left.natural + right.natural <= available) {
      // Share the room equally whenever both full labels fit that way.
      leftWidth = Math.max(left.natural, Math.min(leftWidth, available - right.natural));
    } else if (right.name) {
      // The main action keeps one line if it fits in half the bar. Longer translations
      // may wrap once; the person's name cannot take any more room than that leaves.
      const primaryWidth = left.natural <= leftWidth ? left.natural : left.twoLines;
      leftWidth = Math.max(primaryWidth, Math.min(leftWidth, available - right.nameWidth));
      actions[1].dataset.nameLine = "true";
    } else {
      leftWidth = Math.max(left.twoLines, Math.min(leftWidth, available - right.twoLines));
    }
    if (Math.abs(leftWidth - available / 2) > 0.01) {
      bar.style.setProperty("--action-columns", `minmax(0, ${leftWidth}px) minmax(0, 1fr)`);
    }
    if (right.name && lineCount(right.name) > 2) {
      grew = Infinity;
      if (!short) {
        bar.dataset.stack = "true";
        bar.style.removeProperty("--action-columns");
        delete actions[1].dataset.nameLine;
        if (right.natural > bar.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) {
          actions[1].dataset.nameLine = "true";
        }
      } else {
        // A stack would hide too much of the warning. Keep both actions side by side.
        bar.dataset.stackFallback = "true";
      }
    }
    // After hang-up, stack ("Call Sarah" first) only where side by side would
    // cost STOP its three lines (designer, PR 507; #488 rule via useBarFit).
    if (afterHangUp && short) {
      bar.dataset.stack = "true";
      bar.style.removeProperty("--action-columns");
      delete bar.dataset.stackFallback;
    }
  }

  for (const [i, label] of labels.entries()) {
    if (lineCount(label) > 1) actions[i].dataset.lines = "2";
  }
  if (actions.length) {
    const tallest = Math.max(...actions.map((action) => action.getBoundingClientRect().height));
    grew = Math.max(grew, Math.round(tallest - parseFloat(styles[0].minHeight)));
  }
  measured.set(bar, { key, short, grew });
  return grew;
}
