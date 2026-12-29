import { expect, test } from '@playwright/test';
import { desiredPressRect, placePressRegions, pressRectsOverlap, type PressRect, type PressRegion } from '../lib/v5-press-regions';

function target(owner: number, base: PressRect, options: Partial<PressRegion> = {}): PressRegion {
  return { owner, base, desired: desiredPressRect(base, base), expandable: true, inline: false, button: false, falseAlarm: false, ...options };
}
const rect = (left: number, top: number, right: number, bottom: number): PressRect => ({ left, top, right, bottom });

test('an isolated small link gets a 48px centered press region, eight pixels beyond the words', () => {
  const base = rect(40, 100, 110, 124);
  const [placed] = placePressRegions([target(1, base)]);
  expect(placed.area).toEqual(rect(32, 88, 118, 136));
  expect(placed.conflict).toBe(false);
});

test('neighbouring links divide only the added area and retain their original words', () => {
  const [first, second] = placePressRegions([target(1, rect(40, 100, 110, 124)), target(2, rect(40, 132, 110, 156))]);
  expect(first.area.bottom).toBe(128);
  expect(second.area.top).toBe(128);
  expect(pressRectsOverlap(first.area, second.area)).toBe(false);
  expect(first.area.top).toBe(88);
  expect(second.area.bottom).toBe(168);
});

test('full buttons and already larger rows keep their original press area', () => {
  const button = rect(20, 156, 300, 212);
  const full = target(2, button, { desired: button, expandable: false, button: true });
  const [link, kept] = placePressRegions([target(1, rect(40, 124, 110, 148)), full]);
  expect(kept.area).toEqual(button);
  expect(link.area.bottom).toBe(156);
  expect(link.area.bottom - link.area.top).toBeGreaterThanOrEqual(24);
  expect(pressRectsOverlap(link.area, kept.area)).toBe(false);
});

test('wrapped inline links keep separate line regions, while neighbours share the available gap', () => {
  const regions = placePressRegions([target(1, rect(40, 100, 110, 122), { inline: true }), target(1, rect(20, 126, 95, 148), { inline: true }), target(2, rect(20, 152, 110, 174), { inline: true })]);
  for (const region of regions) {
    expect(region.area.bottom - region.area.top).toBeGreaterThanOrEqual(24);
    expect(region.spaceBefore + region.spaceAfter).toBe(0);
  }
  expect(pressRectsOverlap(regions[1].area, regions[2].area)).toBe(false);
});

test('a false alarm keeps its 48px area and asks for spacing in eight-pixel steps when a button is too close', () => {
  const button = rect(20, 20, 300, 76);
  const targetLink = (top: number) => target(1, rect(40, top, 160, top + 24), { falseAlarm: true });
  const [link] = placePressRegions([targetLink(84), target(2, button, { desired: button, expandable: false, button: true })]);
  expect(link.spaceBefore).toBe(32);
  const [moved] = placePressRegions([targetLink(116), target(2, button, { desired: button, expandable: false, button: true })]);
  expect(moved.area.bottom - moved.area.top).toBe(48);
  expect(moved.area.top - button.bottom).toBeGreaterThanOrEqual(24);
  expect(moved.spaceBefore).toBe(0);
});
