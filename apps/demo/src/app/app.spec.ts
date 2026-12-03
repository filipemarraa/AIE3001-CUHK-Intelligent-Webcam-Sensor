import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { FakeVitals, estimate } from './testing/fake-vitals';
import { SIMULATED, STORY, VITALS_FACTORY, VitalsService } from './vitals.service';

describe('App', () => {
  let fake: FakeVitals;
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;

  beforeEach(async () => {
    fake = new FakeVitals();
    TestBed.configureTestingModule({ providers: [{ provide: VITALS_FACTORY, useValue: () => fake }] });
    fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  function button(text: string): HTMLButtonElement {
    const found = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === text);
    if (found === undefined) throw new Error(`no "${text}" button`);
    return found;
  }

  it('opens on the welcome screen without touching the camera', () => {
    expect(el.querySelector('app-welcome')).not.toBeNull();
    expect(fake.start).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="camera-indicator"]')?.textContent).toMatch(/camera off/i);
  });

  it('passes its own video element to the module on consent', async () => {
    button('Turn on camera').click();
    await fixture.whenStable();

    expect(fake.start).toHaveBeenCalledWith({ video: el.querySelector('video') });
    expect(el.querySelector('[data-testid="camera-indicator"]')?.textContent).toMatch(/camera on/i);
    expect(el.querySelector('app-welcome')).toBeNull();
  });

  it('keeps one video element from calibration to exercise and shows the framing guide only while calibrating', async () => {
    const service = TestBed.inject(VitalsService);
    const video = el.querySelector('video');
    await service.consentAndStart(document.createElement('video'));
    await fixture.whenStable();

    expect(el.querySelector('app-calibration')).not.toBeNull();
    expect(el.querySelector('[data-testid="framing-guide"]')).not.toBeNull();

    fake.emit('estimate', estimate());
    await fixture.whenStable();

    expect(el.querySelector('app-exercise')).not.toBeNull();
    expect(el.querySelector('[data-testid="framing-guide"]')).toBeNull();
    expect(el.querySelector('video')).toBe(video);
    expect(el.querySelector('app-transparency-panel')).not.toBeNull();
  });

  it('never shows "The camera is off" over a camera that is already on while the face tracker loads', async () => {
    expect(el.querySelector('.stage')?.textContent).toContain('The camera is off');
    fake.start.mockImplementationOnce(() => new Promise<void>(() => undefined));

    button('Turn on camera').click();
    await fixture.whenStable();

    expect(el.querySelector('app-welcome')).not.toBeNull();
    expect(el.querySelector('.stage')?.textContent).not.toContain('The camera is off');
    expect(el.querySelector('.stage')?.textContent).toContain('Starting');
    expect(el.querySelector('[data-testid="camera-indicator"]')?.textContent).toMatch(/camera on/i);
  });

  it('moves the focus to the heading of each new screen', async () => {
    const service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(el.querySelector('#calibration-title'));

    fake.emit('estimate', estimate());
    await fixture.whenStable();
    expect(document.activeElement).toBe(el.querySelector('#exercise-title'));
  });

  it('names the university and the school, and steps back during the exercise', async () => {
    const aside = (): HTMLElement | null => el.querySelector('[data-testid="affiliation"]');
    expect(aside()?.textContent).toContain('The Chinese University of Hong Kong, Shenzhen');
    expect(aside()?.textContent).toContain('School of Artificial Intelligence');
    expect(Array.from(aside()?.querySelectorAll('img') ?? []).map((img) => img.getAttribute('src'))).toEqual([
      '/logos/cuhksz.png',
      '/logos/sai.png',
    ]);
    expect(aside()?.classList.contains('dim')).toBe(false);

    const service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate());
    await fixture.whenStable();

    expect(service.screen()).toBe('exercise');
    expect(aside()?.classList.contains('dim')).toBe(true);
  });

  it('shows no simulation banner with the real module', () => {
    expect(el.querySelector('[data-testid="simulated-banner"]')).toBeNull();
  });

  it('keeps Exit visible on every screen and Exit returns to welcome', async () => {
    const service = TestBed.inject(VitalsService);
    expect(button('Exit')).toBeTruthy();

    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate());
    await fixture.whenStable();
    expect(service.screen()).toBe('exercise');

    button('Exit').click();
    await fixture.whenStable();

    expect(fake.stop).toHaveBeenCalled();
    expect(el.querySelector('app-welcome')).not.toBeNull();
    expect(el.querySelector('[data-testid="camera-indicator"]')?.textContent).toMatch(/camera off/i);
  });

  it('shows "Face found" on the stage only while a face is tracked', async () => {
    const service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="face-found"]')).toBeNull();

    fake.emit('estimate', estimate());
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="face-found"]')?.textContent.trim()).toBe('Face found');

    fake.emit('estimate', estimate({ reason: 'no_face', hrBpm: null, confidence: 'invalid' }));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="face-found"]')).toBeNull();
  });
});

describe('App with the simulated module (?mock=1)', () => {
  let fake: FakeVitals;
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;

  beforeEach(async () => {
    fake = new FakeVitals();
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => fake },
        { provide: SIMULATED, useValue: true },
      ],
    });
    fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('says on every screen that the numbers are simulated, and never that the camera is on', async () => {
    const banner = (): string | undefined => el.querySelector('[data-testid="simulated-banner"]')?.textContent;
    const indicator = (): string | undefined => el.querySelector('[data-testid="camera-indicator"]')?.textContent;
    expect(banner()).toMatch(/simulated/i);
    expect(indicator()).toMatch(/camera off/i);

    const service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate());
    await fixture.whenStable();

    expect(service.screen()).toBe('exercise');
    expect(banner()).toMatch(/not your own/i);
    expect(indicator()).toMatch(/camera off/i);
    expect(indicator()).not.toMatch(/camera on/i);
    expect(el.querySelector('.stage')?.textContent).toMatch(/camera is not used/i);
    expect(el.querySelector('[data-testid="face-found"]')).toBeNull();
  });
});

describe('App in the story mode', () => {
  it('opens on the chat, full width and without the camera stage', async () => {
    const fake = new FakeVitals();
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => fake },
        { provide: STORY, useValue: true },
      ],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('app-chat')).not.toBeNull();
    expect(el.querySelector('app-welcome')).toBeNull();
    expect(el.querySelector('main')?.classList.contains('split')).toBe(false);
    expect(el.querySelector('.stage')?.hasAttribute('hidden')).toBe(true);
  });

  describe('story class', () => {
    function create(story: boolean): HTMLElement {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: VITALS_FACTORY, useValue: () => new FakeVitals() },
          { provide: STORY, useValue: story },
        ],
      });
      const created = TestBed.createComponent(App);
      created.detectChanges();
      return created.nativeElement as HTMLElement;
    }

    it('is on the root only in story mode, which also drops the device camera dot', () => {
      const storyEl = create(true);
      expect(storyEl.classList.contains('story')).toBe(true);
      expect(storyEl.querySelector('.device-camera')).toBeNull();

      const kioskEl = create(false);
      expect(kioskEl.classList.contains('story')).toBe(false);
      expect(kioskEl.querySelector('.device-camera')).not.toBeNull();
    });
  });
});
