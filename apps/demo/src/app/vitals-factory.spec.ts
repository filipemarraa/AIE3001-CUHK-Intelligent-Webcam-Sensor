import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { VitalsError, VitalsState } from 'vitals-web';
import { SIMULATED, VITALS_FACTORY, createDefaultVitals, isSimulated } from './vitals.service';

function states(search: string): { states: VitalsState[]; started: Promise<unknown> } {
  const vitals = createDefaultVitals(search);
  const seen: VitalsState[] = [];
  vitals.on('state', (s) => seen.push(s));
  const started = vitals.start({ video: document.createElement('video') }).then(
    () => 'resolved',
    (e: unknown) => (e as VitalsError).code,
  );
  return {
    states: seen,
    started: started.finally(() => {
      vitals.stop();
    }),
  };
}

describe('default Vitals factory', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('uses the mock module when the page has mock=1', async () => {
    const run = states('?mock=1');

    expect(await run.started).toBe('resolved');
    expect(run.states).toContain('calibrating');
  });

  it('uses the real module otherwise (jsdom lacks the camera APIs)', async () => {
    expect(await states('').started).toBe('unsupported_browser');
  });

  it('marks the session as simulated only with mock=1', () => {
    expect(isSimulated('?mock=1')).toBe(true);
    expect(isSimulated('')).toBe(false);
    expect(isSimulated('?mock=0')).toBe(false);
  });

  it('the SIMULATED token reads mock=1 from the page address', () => {
    history.replaceState(null, '', '/?mock=1');

    expect(TestBed.inject(SIMULATED)).toBe(true);
  });

  it('the injection token reads mock=1 from the page address', async () => {
    history.replaceState(null, '', '/?mock=1');
    const vitals = TestBed.inject(VITALS_FACTORY)();

    await expect(vitals.start({ video: document.createElement('video') })).resolves.toBeUndefined();
    vitals.stop();
  });
});
