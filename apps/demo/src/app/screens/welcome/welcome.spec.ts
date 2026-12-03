import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeVitals, estimate } from '../../testing/fake-vitals';
import { CALIBRATION_MAX_S, STORY, VITALS_FACTORY, VitalsService } from '../../vitals.service';
import { Welcome } from './welcome';

const NOT_MEDICAL = 'Not a medical device. These are wellness estimates for a breathing exercise, not a diagnosis.';

describe('Welcome', () => {
  let fake: FakeVitals;
  let video: HTMLVideoElement;

  beforeEach(() => {
    fake = new FakeVitals();
    video = document.createElement('video');
    TestBed.configureTestingModule({ providers: [{ provide: VITALS_FACTORY, useValue: () => fake }] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Welcome);
    fixture.componentRef.setInput('video', video);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function buttons(el: HTMLElement): HTMLButtonElement[] {
    return Array.from(el.querySelectorAll('button'));
  }

  it('shows the not-a-medical-device notice and what is and is not measured', async () => {
    const el = await render();
    const text = el.textContent.replace(/\s+/g, ' ');

    expect(text).toContain(NOT_MEDICAL);
    expect(text).toMatch(/heart rate/i);
    expect(text).toMatch(/breathing/i);
    expect(text).toMatch(/no recording/i);
    expect(text).toMatch(/nothing leaves this device/i);
    expect(text).toMatch(/no identification/i);
  });

  it('starts the camera only when "Turn on camera" is clicked', async () => {
    const el = await render();
    expect(fake.start).not.toHaveBeenCalled();

    const all = buttons(el);
    expect(all.map((b) => b.textContent.trim())).toEqual(['Turn on camera']);
    all[0]?.click();

    expect(fake.start).toHaveBeenCalledTimes(1);
    expect(fake.start).toHaveBeenCalledWith({ video });
  });

  it('says what is happening while the camera and the face tracker start', async () => {
    fake.start.mockImplementationOnce(() => new Promise<void>(() => undefined));
    const fixture = TestBed.createComponent(Welcome);
    fixture.componentRef.setInput('video', video);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    buttons(el)[0]?.click();
    await fixture.whenStable();

    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/starting the camera/i);
    expect(buttons(el)[0]?.disabled).toBe(true);
  });

  it('explains why the calibration gave up', async () => {
    const service = TestBed.inject(VitalsService);
    vi.useFakeTimers();
    await service.consentAndStart(video);
    vi.advanceTimersByTime(CALIBRATION_MAX_S * 1000);
    vi.useRealTimers();

    const el = await render();

    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/could not get a steady signal/i);
    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/light/i);
  });

  it('offers a fresh start, not a reload, when the measurement stopped during a session', async () => {
    const service = TestBed.inject(VitalsService);
    await service.consentAndStart(video);
    fake.emit('estimate', estimate());
    fake.emit('error', { code: 'vision_failed', message: 'gpu lost' });

    const el = await render();
    const alert = el.querySelector('[role="alert"]')?.textContent ?? '';

    expect(alert).toMatch(/stopped unexpectedly/i);
    expect(alert).toMatch(/turn on camera/i);
    expect(alert).not.toMatch(/reload/i);
  });

  it('shows the last error so the visitor knows why the camera stopped', async () => {
    TestBed.inject(VitalsService);
    fake.emit('error', { code: 'camera_denied' });

    const el = await render();

    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/camera/i);
  });

  describe('story mode', () => {
    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: VITALS_FACTORY, useValue: () => fake },
          { provide: STORY, useValue: true },
        ],
      });
    });

    it('offers "Back to chat", which returns to the chat', async () => {
      const service = TestBed.inject(VitalsService);
      service.openWelcome();
      const el = await render();

      const back = buttons(el).find((b) => b.textContent.trim() === 'Back to chat');
      expect(back).toBeDefined();
      back?.click();

      expect(service.screen()).toBe('chat');
    });

    it('hides "Back to chat" while the camera starts', async () => {
      fake.start.mockImplementationOnce(() => new Promise<void>(() => undefined));
      const fixture = TestBed.createComponent(Welcome);
      fixture.componentRef.setInput('video', video);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;

      buttons(el)[0]?.click();
      await fixture.whenStable();

      expect(buttons(el).some((b) => b.textContent.trim() === 'Back to chat')).toBe(false);
    });
  });

  it('has no "Back to chat" outside story mode', async () => {
    const el = await render();
    expect(buttons(el).some((b) => b.textContent.trim() === 'Back to chat')).toBe(false);
  });
});
