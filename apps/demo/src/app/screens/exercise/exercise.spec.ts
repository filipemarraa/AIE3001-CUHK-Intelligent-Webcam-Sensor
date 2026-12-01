import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeVitals, estimate } from '../../testing/fake-vitals';
import { EXERCISE_S, TARGET_RPM, VITALS_FACTORY, VitalsService } from '../../vitals.service';
import { Exercise, HOLD_S, guideLabel, readingStatus, timeLeftText } from './exercise';

const AFTER_HOLD_MS = 1000 + (HOLD_S + 1) * 1000;

describe('Exercise', () => {
  let fake: FakeVitals;
  let service: VitalsService;
  let el: HTMLElement;
  let whenStable: () => Promise<void>;

  beforeEach(async () => {
    fake = new FakeVitals();
    TestBed.configureTestingModule({ providers: [{ provide: VITALS_FACTORY, useValue: () => fake }] });
    service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate({ hrBpm: 66, rrRpm: 6, breathPhase: 'in' }));
    const fixture = TestBed.createComponent(Exercise);
    el = fixture.nativeElement as HTMLElement;
    whenStable = () => fixture.whenStable();
    await whenStable();
  });

  function toggle(): HTMLButtonElement {
    const button = el.querySelector('button');
    if (button === null) throw new Error('no toggle');
    return button;
  }

  it('hides the numbers until the visitor switches "Show numbers" on', async () => {
    expect(toggle().getAttribute('role')).toBe('switch');
    expect(toggle().textContent.trim()).toBe('Show numbers');
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(el.textContent).not.toMatch(/bpm/);

    toggle().click();
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(toggle().textContent.trim()).toBe('Show numbers');
    expect(text).toContain('Heart rate: 66 bpm');
    expect(text).toContain('Breathing: 6.0 breaths/min');
  });

  it('rounds the heart rate to an integer and the breathing rate to one decimal', async () => {
    fake.emit('estimate', estimate({ hrBpm: 66.37, rrRpm: 6.04 }));
    service.showNumbers.set(true);
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Heart rate: 66 bpm');
    expect(text).toContain('Breathing: 6.0 breaths/min');
  });

  it('shows a dash for a missing number once the last reading is too old', async () => {
    fake.emit('estimate', estimate({ tMs: AFTER_HOLD_MS, hrBpm: null, rrRpm: 6, confidence: 'low' }));
    service.showNumbers.set(true);
    await whenStable();

    expect(el.textContent.replace(/\s+/g, ' ')).toContain('Heart rate: — bpm');
  });

  it('shows the reason instead of numbers when the confidence is invalid and the last reading is too old', async () => {
    service.showNumbers.set(true);
    fake.emit(
      'estimate',
      estimate({
        tMs: AFTER_HOLD_MS,
        hrBpm: null,
        rrRpm: null,
        breathPhase: null,
        confidence: 'invalid',
        reason: 'too_much_motion',
      }),
    );
    await whenStable();

    expect(el.textContent).toContain('Hold still');
    expect(el.textContent).not.toMatch(/bpm/);
    expect(el.querySelector('.metrics.faded')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the breathing and dashes only the heart rate on a weak pulse', async () => {
    service.showNumbers.set(true);
    fake.emit(
      'estimate',
      estimate({
        tMs: AFTER_HOLD_MS,
        hrBpm: null,
        rrRpm: 10,
        breathPhase: 'out',
        confidence: 'invalid',
        reason: 'weak_pulse',
      }),
    );
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Hold still and keep your face in the light');
    expect(text).toContain('Heart rate: — —');
    expect(text).toContain('Breathing: 10.0 breaths/min');
    expect(text).not.toMatch(/bpm/);
    expect(el.querySelector('.metrics.faded')).toBeNull();
  });

  it('holds the last heart rate with its age when the reading is lost', async () => {
    service.showNumbers.set(true);
    fake.emit(
      'estimate',
      estimate({ tMs: 7000, hrBpm: null, rrRpm: null, breathPhase: null, confidence: 'invalid', reason: 'low_light' }),
    );
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('More light, please');
    expect(text).toContain('Heart rate: 66 bpm last reading 6 s ago');
    expect(text).toContain('Breathing: — —');
    expect(el.querySelector('.metrics.faded')).toBeNull();
    expect(el.querySelector('.metric-value:not(.faded)')?.textContent.trim()).toBe('66');
  });

  it('holds the last heart rate while the pulse is weak and the breathing is still read', async () => {
    service.showNumbers.set(true);
    fake.emit('estimate', estimate({ tMs: 3000, hrBpm: null, rrRpm: 10, confidence: 'invalid', reason: 'weak_pulse' }));
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Heart rate: 66 bpm last reading 2 s ago');
    expect(text).toContain('Breathing: 10.0 breaths/min');
  });

  it(`drops the held heart rate ${String(HOLD_S)} s after the last reading`, async () => {
    service.showNumbers.set(true);
    const lost = { hrBpm: null, rrRpm: 6, confidence: 'low' as const };
    fake.emit('estimate', estimate({ ...lost, tMs: 1000 + HOLD_S * 1000 }));
    await whenStable();
    expect(el.textContent.replace(/\s+/g, ' ')).toContain(`last reading ${String(HOLD_S)} s ago`);

    fake.emit('estimate', estimate({ ...lost, tMs: 1000 + HOLD_S * 1000 + 400 }));
    await whenStable();
    expect(el.textContent).not.toContain('last reading');

    fake.emit('estimate', estimate({ ...lost, tMs: AFTER_HOLD_MS }));
    await whenStable();
    expect(el.textContent).not.toContain('last reading');
    expect(el.textContent.replace(/\s+/g, ' ')).toContain('Heart rate: — bpm');
  });

  it('shows the live heart rate again once the reading comes back', async () => {
    service.showNumbers.set(true);
    fake.emit('estimate', estimate({ tMs: 3000, hrBpm: null, confidence: 'invalid', reason: 'low_light' }));
    await whenStable();
    fake.emit('estimate', estimate({ tMs: 4000, hrBpm: 70 }));
    await whenStable();

    const text = el.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Heart rate: 70 bpm');
    expect(text).not.toContain('last reading');
  });

  it('sets the breathing circle period from the target rhythm', () => {
    const circle = el.querySelector<HTMLElement>('.breath-circle');
    expect(circle?.style.getPropertyValue('--breath-period')).toBe(`${String(60 / TARGET_RPM)}s`);
  });

  it('labels the guide and the measured phase', async () => {
    expect(el.querySelector('[data-testid="guide-label"]')?.textContent.trim()).toBe('Breathe in');
    expect(el.querySelector('[data-testid="measured-phase"]')?.textContent.trim()).toBe('You: breathing in');

    fake.emit('estimate', estimate({ breathPhase: 'hold' }));
    await whenStable();
    expect(el.querySelector('[data-testid="measured-phase"]')?.textContent.trim()).toBe('You: holding');

    fake.emit('estimate', estimate({ breathPhase: null }));
    await whenStable();
    expect(el.querySelector('[data-testid="measured-phase"]')).toBeNull();
  });

  it('shows how steady the reading is, and nothing while it is invalid', async () => {
    const pill = (): string | undefined => el.querySelector('[data-testid="status"]')?.textContent.trim();
    expect(pill()).toBe('Reading is stable');

    fake.emit('estimate', estimate({ confidence: 'low' }));
    await whenStable();
    expect(pill()).toBe('Reading is uncertain');

    fake.emit('estimate', estimate({ confidence: 'invalid', reason: 'too_much_motion' }));
    await whenStable();
    expect(pill()).toBeUndefined();
  });

  it('tells the visitor what to fix when the reading is invalid, with the numbers hidden', async () => {
    fake.emit(
      'estimate',
      estimate({ hrBpm: null, rrRpm: null, breathPhase: null, confidence: 'invalid', reason: 'too_much_motion' }),
    );
    await whenStable();

    expect(service.showNumbers()).toBe(false);
    expect(el.querySelector('[data-testid="reason"]')?.textContent.trim()).toBe('Hold still');
    expect(el.querySelector('[data-testid="reason"]')?.getAttribute('role')).toBe('status');
    expect(el.textContent).not.toMatch(/bpm/);
  });

  it('does not announce every new number to a screen reader', async () => {
    service.showNumbers.set(true);
    await whenStable();

    expect(el.querySelector('.numbers')?.getAttribute('aria-live')).toBeNull();
  });

  it('shows the time left and lets the visitor finish early', () => {
    expect(el.querySelector('[data-testid="time-left"]')?.textContent.trim()).toBe(
      `${timeLeftText(0, EXERCISE_S)} left`,
    );
    const progress = el.querySelector('progress');
    expect(progress?.getAttribute('max')).toBe(String(EXERCISE_S));

    const finish = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Finish now');
    finish?.click();

    expect(service.screen()).toBe('summary');
  });

  describe('timeLeftText', () => {
    it('counts down in minutes and seconds and never below zero', () => {
      expect(timeLeftText(0, 120)).toBe('2:00');
      expect(timeLeftText(0.4, 120)).toBe('2:00');
      expect(timeLeftText(1, 120)).toBe('1:59');
      expect(timeLeftText(65, 120)).toBe('0:55');
      expect(timeLeftText(130, 120)).toBe('0:00');
    });
  });

  describe('readingStatus', () => {
    it('calls high and medium stable, low uncertain, and invalid nothing', () => {
      expect(readingStatus('high')).toEqual({ text: 'Reading is stable', weak: false });
      expect(readingStatus('medium')).toEqual({ text: 'Reading is stable', weak: false });
      expect(readingStatus('low')).toEqual({ text: 'Reading is uncertain', weak: true });
      expect(readingStatus('invalid')).toBeNull();
      expect(readingStatus(undefined)).toBeNull();
    });
  });

  describe('guideLabel', () => {
    it('inhales for 40% of the period, then exhales', () => {
      expect(guideLabel(0, 10)).toBe('Breathe in');
      expect(guideLabel(3.9, 10)).toBe('Breathe in');
      expect(guideLabel(4, 10)).toBe('Breathe out');
      expect(guideLabel(9.9, 10)).toBe('Breathe out');
      expect(guideLabel(10, 10)).toBe('Breathe in');
    });
  });
});
