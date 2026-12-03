import { describe, expect, it } from 'vitest';
import type { BreathPhase, Confidence, Estimate, Reason, VitalsErrorCode, VitalsState } from './index.js';
import * as api from './index.js';

const ERROR_CODES: Record<VitalsErrorCode, true> = {
  camera_denied: true,
  camera_unavailable: true,
  wasm_failed: true,
  vision_failed: true,
  unsupported_browser: true,
};

const CONFIDENCES: Record<Confidence, true> = { high: true, medium: true, low: true, invalid: true };

const REASONS: Record<Reason, true> = {
  no_face: true,
  too_much_motion: true,
  low_light: true,
  talking: true,
  warming_up: true,
  weak_pulse: true,
};

const PHASES: Record<BreathPhase, true> = { in: true, out: true, hold: true };

const STATES: Record<VitalsState, true> = {
  starting: true,
  calibrating: true,
  measuring: true,
  paused: true,
  stopped: true,
};

const ESTIMATE: Record<keyof Estimate, true> = {
  tMs: true,
  hrBpm: true,
  rrRpm: true,
  breathPhase: true,
  quality: true,
  confidence: true,
  reason: true,
  method: true,
};

describe('public contract of v1', () => {
  it('has exactly the error codes of the contract', () => {
    expect(Object.keys(ERROR_CODES).sort()).toEqual([
      'camera_denied',
      'camera_unavailable',
      'unsupported_browser',
      'vision_failed',
      'wasm_failed',
    ]);
  });

  it('has exactly the confidence levels, phases and states of the contract', () => {
    expect(Object.keys(CONFIDENCES).sort()).toEqual(['high', 'invalid', 'low', 'medium']);
    expect(Object.keys(PHASES).sort()).toEqual(['hold', 'in', 'out']);
    expect(Object.keys(STATES).sort()).toEqual(['calibrating', 'measuring', 'paused', 'starting', 'stopped']);
  });

  it('has the five reasons of the contract plus weak_pulse', () => {
    expect(Object.keys(REASONS).sort()).toEqual([
      'low_light',
      'no_face',
      'talking',
      'too_much_motion',
      'warming_up',
      'weak_pulse',
    ]);
  });

  it('has exactly the estimate fields of the contract', () => {
    expect(Object.keys(ESTIMATE).sort()).toEqual([
      'breathPhase',
      'confidence',
      'hrBpm',
      'method',
      'quality',
      'reason',
      'rrRpm',
      'tMs',
    ]);
  });

  it('exports the factory and the simulated module', () => {
    expect(typeof api.createVitals).toBe('function');
    expect(typeof api.createMockVitals).toBe('function');
  });
});
