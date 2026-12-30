export type PressRect = { left: number; top: number; right: number; bottom: number };
export type PressRegion = {
  owner: number;
  base: PressRect;
  desired: PressRect;
  expandable: boolean;
  inline: boolean;
  button: boolean;
  falseAlarm: boolean;
  fixedCallControl?: boolean;
};
export type PressPlacement = PressRegion & {
  area: PressRect;
  spaceBefore: number;
  spaceAfter: number;
  conflict: boolean;
};

export function unionPressRects(a: PressRect, b: PressRect): PressRect {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

export function desiredPressRect(base: PressRect, words: PressRect): PressRect {
  const middle = (words.top + words.bottom) / 2;
  return unionPressRects(base, { left: words.left - 8, right: words.right + 8, top: middle - 24, bottom: middle + 24 });
}

export function pressRectsOverlap(a: PressRect, b: PressRect, gap = 0): boolean {
  return a.left < b.right + gap - 0.1 && a.right > b.left - gap + 0.1 && a.top < b.bottom + gap - 0.1 && a.bottom > b.top - gap + 0.1;
}

const stepSpace = (distance: number) => Math.ceil(Math.max(0, distance) / 8) * 8;

/** Expand small text targets without taking away any existing clickable area. */
export function placePressRegions(regions: readonly PressRegion[]): PressPlacement[] {
  return regions.map(region => {
    const area = { ...region.desired };
    let spaceBefore = 0, spaceAfter = 0, conflict = false;
    if (!region.expandable) return { ...region, area, spaceBefore, spaceAfter, conflict };
    const own = region.base;
    for (const other of regions) {
      if (other === region || (region.falseAlarm && other.fixedCallControl)) continue;
      const gap = region.falseAlarm && other.button ? 24 : 0;
      if (!pressRectsOverlap(area, other.desired, gap)) continue;
      const next = other.base;
      // Prefer a horizontal division if the words are on one row. Protected
      // targets retain their original bounds; two text regions share the gap.
      const split = (near: number, far: number) => other.expandable ? (near + far) / 2 : far;
      if (own.right <= next.left - gap + 0.1) {
        area.right = Math.max(own.right, Math.min(area.right, split(own.right, next.left - gap)));
      } else if (next.right + gap <= own.left + 0.1) {
        area.left = Math.min(own.left, Math.max(area.left, split(own.left, next.right + gap)));
      } else if (own.bottom <= next.top + 0.1) {
        const boundary = split(own.bottom, next.top - gap);
        area.bottom = Math.max(own.bottom, Math.min(area.bottom, boundary));
        if (region.falseAlarm && other.button) spaceAfter = Math.max(spaceAfter, stepSpace(region.desired.bottom - boundary));
      } else if (next.bottom <= own.top + 0.1) {
        const boundary = split(own.top, next.bottom + gap);
        area.top = Math.min(own.top, Math.max(area.top, boundary));
        if (region.falseAlarm && other.button) spaceBefore = Math.max(spaceBefore, stepSpace(boundary - region.desired.top));
      } else if (region.owner !== other.owner) {
        // A base rectangle already overlaps another target. Expansion cannot
        // repair it by making the original target smaller.
        conflict = true;
      }
    }
    const minimum = region.falseAlarm ? 48 : 24;
    const missing = minimum - (area.bottom - area.top);
    if (missing > 0.1) {
      if (region.inline) conflict = true;
      else if (area.top > region.desired.top + 0.1) spaceBefore = Math.max(spaceBefore, stepSpace(missing));
      else spaceAfter = Math.max(spaceAfter, stepSpace(missing));
    }
    return { ...region, area, spaceBefore, spaceAfter, conflict };
  });
}
