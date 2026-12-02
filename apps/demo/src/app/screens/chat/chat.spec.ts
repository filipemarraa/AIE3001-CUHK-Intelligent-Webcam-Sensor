import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeVitals } from '../../testing/fake-vitals';
import { CALIBRATION_MAX_S, STORY, VITALS_FACTORY, VitalsService } from '../../vitals.service';
import { Chat } from './chat';
import { SCRIPT, StoryService, TYPING_MS } from './story';

describe('Chat', () => {
  let fake: FakeVitals;
  let fixture: ComponentFixture<Chat>;
  let el: HTMLElement;
  let story: StoryService;
  let vitals: VitalsService;

  beforeEach(async () => {
    fake = new FakeVitals();
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => fake },
        { provide: STORY, useValue: true },
      ],
    });
    story = TestBed.inject(StoryService);
    vitals = TestBed.inject(VitalsService);
    fixture = TestBed.createComponent(Chat);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function button(text: string): HTMLButtonElement {
    const found = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === text);
    if (found === undefined) throw new Error(`no "${text}" button`);
    return found;
  }

  async function next(): Promise<void> {
    vi.useFakeTimers();
    button('Next').click();
    vi.advanceTimersByTime(TYPING_MS);
    vi.useRealTimers();
    await fixture.whenStable();
  }

  async function playScript(): Promise<void> {
    await next();
    await next();
    await next();
    await next();
  }

  it('shows the header and the concept badge', () => {
    expect(el.textContent).toContain('DesabafaAI');
    expect(el.textContent).toContain('AI emotional support');
    expect(el.querySelector('[data-testid="concept-badge"]')?.textContent.trim()).toBe('Concept: scripted chat, no AI');
    expect(el.textContent).toContain('AI support · not a substitute for a professional');
    expect(el.querySelector('input')?.getAttribute('placeholder')).toBe('Type how you feel…');
    expect(el.querySelector('[role="log"]')).not.toBeNull();
  });

  it('gives the heading the initial focus and keeps the Next button in the Tab order', () => {
    expect(document.activeElement).toBe(el.querySelector('#chat-title'));
    expect(button('Next').hasAttribute('tabindex')).toBe(false);
  });

  it('advances with the Next button: typing, then the first line', () => {
    vi.useFakeTimers();
    button('Next').click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="typing"]')).not.toBeNull();

    vi.advanceTimersByTime(TYPING_MS);
    fixture.detectChanges();
    vi.useRealTimers();

    expect(el.querySelector('[data-testid="typing"]')).toBeNull();
    expect(el.querySelector('[role="log"]')?.textContent).toContain(SCRIPT[0]?.text);
  });

  it('advances with Enter when the focus is not on a button', async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(story.typing()).toBe(true);
  });

  it('leaves Enter on a button to the button', async () => {
    button('Next').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(story.typing()).toBe(false);
  });

  it('shows the invitation at the end of the script', async () => {
    expect(el.querySelector('[data-testid="invite"]')).toBeNull();
    await playScript();

    const invite = el.querySelector('[data-testid="invite"]');
    expect(invite?.textContent).toContain(
      'A short breathing pause can help your body slow down. Want to try one, guided by your camera?',
    );
  });

  it('"Start breathing" opens the welcome screen and keeps the invitation', async () => {
    await playScript();

    button('Start breathing').click();

    expect(vitals.screen()).toBe('welcome');
    expect(story.invited()).toBe(true);
  });

  it('"Not now" answers and removes the invitation', async () => {
    await playScript();

    button('Not now').click();
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="invite"]')).toBeNull();
    expect(el.querySelector('[role="log"]')?.textContent).toContain("That's okay. I'm here whenever you want to try.");
  });

  it('hides Next once the script ended and offers a way back to the invitation after "Not now"', async () => {
    await playScript();
    button('Not now').click();
    await fixture.whenStable();

    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Next')).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(story.typing()).toBe(false);

    button('Try the breathing pause').click();
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="invite"]')).not.toBeNull();
    expect(
      Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Try the breathing pause'),
    ).toBe(false);
  });

  it('after the result only "Try the breathing pause" is offered', async () => {
    await playScript();
    story.finish(null);
    await fixture.whenStable();

    const labels = Array.from(el.querySelectorAll('button')).map((b) => b.textContent.trim());
    expect(labels).not.toContain('Start breathing');
    expect(labels).toContain('Try the breathing pause');
  });

  it('shows the camera error above the log, with the welcome text', async () => {
    fake.emit('error', { code: 'camera_denied', message: 'denied' });
    await fixture.whenStable();

    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('The camera permission was refused.');
  });

  it('shows the no-signal notice', async () => {
    vi.useFakeTimers();
    await vitals.consentAndStart(document.createElement('video'));
    vi.advanceTimersByTime(CALIBRATION_MAX_S * 1000);
    fixture.detectChanges();
    vi.useRealTimers();

    const text = el.querySelector('[role="alert"]')?.textContent ?? '';
    expect(text).toContain('We could not get a steady signal.');
    expect(text).toContain('Start breathing');
    expect(text).not.toContain('Turn on camera');
  });
});
