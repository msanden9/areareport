import { describe, it, expect } from 'vitest';
import { linear, commuteScore, dailyScore, noiseScore, parkingScore, foodScore, crimeScore, overallScore, THRESHOLDS } from '../src/score';
import { empty, failed, unavailable } from '../src/layers/common';

describe('linear thresholds', () => {
  it('maps best → 100, worst → 0, clamps outside', () => {
    expect(commuteScore(10)).toBe(100);
    expect(commuteScore(5)).toBe(100);
    expect(commuteScore(45)).toBe(0);
    expect(commuteScore(90)).toBe(0);
    expect(commuteScore(27.5)).toBe(50);
  });
  it('works when best is above worst (food count)', () => {
    expect(linear(25, THRESHOLDS.food)).toBe(100);
    expect(linear(0, THRESHOLDS.food)).toBe(0);
    expect(linear(12.5, THRESHOLDS.food)).toBe(50);
  });
  it('daily, noise, parking use PLAN.md thresholds', () => {
    expect(dailyScore(5)).toBe(100); expect(dailyScore(20)).toBe(0); expect(dailyScore(12.5)).toBe(50);
    expect(noiseScore(50)).toBe(100); expect(noiseScore(75)).toBe(0); expect(noiseScore(62.5)).toBe(50);
    expect(parkingScore(3)).toBe(100); expect(parkingScore(20)).toBe(0);
  });
  it('food adds a capped variety bonus', () => {
    expect(foodScore(0, 0)).toBe(0);
    expect(foodScore(10, 4)).toBe(44);
    expect(foodScore(10, 40)).toBe(50);
    expect(foodScore(30, 20)).toBe(100);
  });
  it('crime bands are monotonic', () => {
    expect(crimeScore(0)).toBe(100);
    expect(crimeScore(60)).toBe(100);
    expect(crimeScore(61)).toBe(85);
    expect(crimeScore(5000)).toBe(0);
    let prev = 101;
    for (let w = 0; w < 3000; w += 50) { const s = crimeScore(w); expect(s).toBeLessThanOrEqual(prev); prev = s; }
  });
});

describe('overall mean', () => {
  it('is the equal-weight mean of available layers', () => {
    const o = overallScore({ commute: empty('commute', { subScore: 80 }), food: empty('food', { subScore: 60 }) });
    expect(o.overall).toBe(70);
    expect(o.included).toEqual(['commute', 'food']);
  });
  it('leaves out unavailable, failed and pending layers', () => {
    const o = overallScore({
      commute: empty('commute', { subScore: 90 }),
      food: empty('food', { subScore: 50 }),
      crime: unavailable('crime', 'Not available here yet'),
      noise: failed('noise', new Error('HTTP 502')),
      daily: undefined,
    }, ['commute', 'food', 'daily', 'crime', 'noise', 'parking']);
    expect(o.overall).toBe(70);
    expect(o.excluded.sort()).toEqual(['crime', 'daily', 'noise', 'parking']);
  });
  it('is null when nothing scored', () => {
    expect(overallScore({ crime: unavailable('crime', 'x') }).overall).toBeNull();
  });
});
