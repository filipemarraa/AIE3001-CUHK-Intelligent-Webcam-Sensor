import { describe, expect, it } from 'vitest';
import { summarize } from './summary.js';
import type { Estimate } from './types.js';

function estimate(overrides: Partial<Estimate> = {}): Estimate {
  return {
    tMs: 1000,
    hrBpm: 70,
    rrRpm: 6,
    breathPhase: 'in',
    quality: 0.8,
    confidence: 'high',
    reason: null,
    method: 'pos',
    ...overrides,
  };
}

describe('summarize', () => {
  it('takes the start and end heart rate from readings at high or medium confidence only', () => {
    const history = [
      estimate({ hrBpm: 90, confidence: 'low' }),
      estimate({ hrBpm: 72, confidence: 'medium' }),
      estimate({ hrBpm: 68, confidence: 'high' }),
      estimate({ hrBpm: 50, confidence: 'low' }),
    ];

    const s = summarize(history, 120, 'pos');

    expect(s.hrStart).toBe(72);
    expect(s.hrEnd).toBe(68);
  });

  it('reports no heart rate when every reading was low confidence', () => {
    const s = summarize([estimate({ confidence: 'low' }), estimate({ confidence: 'low' })], 120, 'pos');

    expect(s.hrStart).toBeNull();
    expect(s.hrEnd).toBeNull();
  });

  it('averages every breathing rate reported, whatever the heart-rate confidence', () => {
    const history = [
      estimate({ rrRpm: 6, confidence: 'low' }),
      estimate({ hrBpm: null, rrRpm: 8, confidence: 'invalid', reason: 'weak_pulse' }),
    ];

    expect(summarize(history, 120, 'pos').rrMean).toBe(7);
  });

  it('averages the quality over the seconds after the warm-up', () => {
    const history = [
      estimate({ hrBpm: null, quality: 0.1, confidence: 'invalid', reason: 'warming_up' }),
      estimate({ quality: 0.6 }),
      estimate({ quality: 0.8 }),
    ];

    expect(summarize(history, 120, 'pos').qualityMean).toBe(0.7);
  });
});
