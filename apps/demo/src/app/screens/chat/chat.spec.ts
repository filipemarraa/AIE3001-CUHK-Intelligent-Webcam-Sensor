import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeVitals } from '../../testing/fake-vitals';
import { CALIBRATION_MAX_S, STORY, VITALS_FACTORY, VitalsService } from '../../vitals.service';
import { Chat } from './chat';
import { ChatApi } from './chat-api';
import { SCRIPT, STEP_MS, StoryService } from './story';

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
    vi.unstubAllGlobals();
  });

  function button(text: string): HTMLButtonElement {
    const found = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === text);
    if (found === undefined) throw new Error(`no "${text}" button`);
    return found;
  }

  async function playScript(): Promise<void> {
    vi.useFakeTimers();
    button('Start conversation').click();
    vi.advanceTimersByTime(STEP_MS * SCRIPT.length);
    vi.useRealTimers();
    await fixture.whenStable();
  }

  it('shows the header and the concept badge', () => {
    expect(el.textContent).toContain('DesabafaAI');
    expect(el.textContent).toContain('AI emotional support');
    expect(el.querySelector('[data-testid="concept-badge"]')?.textContent.trim()).toBe('Tested with students');
    expect(el.textContent).toContain('AI support · not a substitute for a professional');
    expect(el.querySelector('input')?.getAttribute('placeholder')).toBe('Type how you feel…');
    expect(el.querySelector('[role="log"]')).not.toBeNull();
  });

  it('starts empty with a primary Start button that has the initial focus', () => {
    expect(el.querySelectorAll('.bubble').length).toBe(0);
    expect(button('Start conversation').classList.contains('primary')).toBe(true);
    expect(document.activeElement).toBe(button('Start conversation'));
  });

  it('keeps the Start, invite and Try buttons in the Tab order', async () => {
    expect(button('Start conversation').hasAttribute('tabindex')).toBe(false);
    await playScript();
    expect(button('Start breathing').hasAttribute('tabindex')).toBe(false);
    button('Not now').click();
    await fixture.whenStable();
    expect(button('Try the breathing pause').hasAttribute('tabindex')).toBe(false);
  });

  it('Start hides the button, moves focus to the log and plays one message every STEP_MS', () => {
    vi.useFakeTimers();
    button('Start conversation').click();
    fixture.detectChanges();
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Start conversation')).toBe(
      false,
    );
    expect(document.activeElement).toBe(el.querySelector('[role="log"]'));
    expect(el.querySelector('[data-testid="typing"]')).not.toBeNull();

    vi.advanceTimersByTime(STEP_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="typing"]')).toBeNull();
    expect(el.querySelector('[role="log"]')?.textContent).toContain(SCRIPT[0]?.text);
    expect((el.querySelector('input') as HTMLInputElement).value).toBe(SCRIPT[1]?.text);

    vi.advanceTimersByTime(STEP_MS);
    fixture.detectChanges();
    vi.useRealTimers();
    expect((el.querySelector('input') as HTMLInputElement).value).toBe('');
    expect(el.querySelector('[role="log"]')?.textContent).toContain(SCRIPT[1]?.text);
  });

  it.each([
    [false, 'smooth'],
    [true, 'auto'],
  ])('scrolls the log to the newest message (reduced motion %s uses %s)', async (reduced, behavior) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    const scrollTo = vi.fn();
    const log = el.querySelector<HTMLElement>('[role="log"]');
    if (log === null) throw new Error('no log');
    log.scrollTo = scrollTo;
    Object.defineProperty(log, 'scrollHeight', { value: 480, configurable: true });

    story.start();
    await fixture.whenStable();

    expect(scrollTo).toHaveBeenCalledWith({ top: 480, behavior });
  });

  it('labels each story bubble with its sender and a time, and offers a disabled Send', async () => {
    await playScript();

    const bubbles = Array.from(el.querySelectorAll('.bubble:not(.typing)'));
    expect(bubbles.map((b) => b.querySelector('.bubble-from')?.textContent)).toEqual([
      'DesabafaAI',
      'You',
      'DesabafaAI',
      'You',
      'DesabafaAI',
    ]);
    expect(bubbles[0]?.querySelector('.bubble-time')?.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(button('Send').disabled).toBe(true);
    expect(el.querySelector('button.send')?.getAttribute('aria-label')).toBe('Send');
    expect(el.querySelector('h1')?.textContent).toContain('Conversation · Anonymous');
  });

  it('keeps each message time when the chat is rendered again later', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 9, 5));
    button('Start conversation').click();
    vi.advanceTimersByTime(STEP_MS * SCRIPT.length);
    vi.setSystemTime(new Date(2026, 0, 1, 18, 40));
    vi.useRealTimers();
    fixture.destroy();
    fixture = TestBed.createComponent(Chat);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    const times = Array.from(el.querySelectorAll('.bubble-time')).map((t) => t.textContent);
    expect(times).toEqual(Array<string>(SCRIPT.length).fill('09:05'));
  });

  it('has no Next button and Enter on the page does nothing', async () => {
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Next')).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(story.started()).toBe(false);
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

  it('offers a way back to the invitation after "Not now", without the Start button', async () => {
    await playScript();
    button('Not now').click();
    await fixture.whenStable();

    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Start conversation')).toBe(
      false,
    );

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

  describe('focus', () => {
    it('lands on "Start breathing" when the last line brings the invitation, described by the invitation text', async () => {
      await playScript();

      expect(document.activeElement).toBe(button('Start breathing'));
      const describedBy = button('Start breathing').getAttribute('aria-describedby');
      expect(describedBy).toBe('chat-invite-text');
      expect(el.querySelector(`#${describedBy ?? ''}`)?.textContent).toContain('A short breathing pause');
    });

    it('lands on "Try the breathing pause" after "Not now", described by the decline message', async () => {
      await playScript();

      button('Not now').click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(button('Try the breathing pause'));
      const target = el.querySelector(`#${button('Try the breathing pause').getAttribute('aria-describedby') ?? ''}`);
      expect(target?.textContent).toContain("That's okay.");
    });

    it('lands on "Start breathing" after "Try the breathing pause"', async () => {
      await playScript();
      button('Not now').click();
      await fixture.whenStable();

      button('Try the breathing pause').click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(button('Start breathing'));
    });

    it('lands on "Try the breathing pause" when the chat reopens after a result, described by the result', async () => {
      await playScript();
      fixture.destroy();
      story.finish(null);

      fixture = TestBed.createComponent(Chat);
      el = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(document.activeElement).toBe(button('Try the breathing pause'));
      const target = el.querySelector(`#${button('Try the breathing pause').getAttribute('aria-describedby') ?? ''}`);
      expect(target?.textContent).toContain('How do you feel now?');
      expect(target?.id).toBe(`msg-${String(story.messages().length - 1)}`);
    });

    it('keeps playing when the chat is rebuilt mid-script', async () => {
      vi.useFakeTimers();
      story.start();
      vi.advanceTimersByTime(STEP_MS);
      fixture.destroy();
      fixture = TestBed.createComponent(Chat);
      el = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      vi.advanceTimersByTime(STEP_MS * 10);
      vi.useRealTimers();
      await fixture.whenStable();

      expect(story.ended()).toBe(true);
      expect(el.querySelector('[data-testid="invite"]')).not.toBeNull();
    });
  });
});

describe('Chat mode', () => {
  async function render(
    online: boolean,
    answer: { reply: string; offer_breathing: boolean } | null = null,
  ): Promise<{ el: HTMLElement; fixture: ComponentFixture<Chat> }> {
    const api = {
      status: () => Promise.resolve(online),
      reply: () =>
        Promise.resolve(answer === null ? null : { reply: answer.reply, offerBreathing: answer.offer_breathing }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => new FakeVitals() },
        { provide: STORY, useValue: true },
        { provide: ChatApi, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(Chat);
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, fixture };
  }

  const chip = (el: HTMLElement) => el.querySelector('[data-testid="chat-mode"]')?.textContent.trim();
  const input = (el: HTMLElement) => el.querySelector<HTMLInputElement>('.chat-input');
  const typeOwn = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Type your own');

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    HTMLElement.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows "Scripted" next to the badge when the server is not live', async () => {
    const { el } = await render(false);
    expect(chip(el)).toBe('Scripted');
    expect(el.querySelector('[data-testid="concept-badge"]')?.textContent.trim()).toBe('Tested with students');
  });

  it('shows "Scripted" while no AI message has been written by the model', async () => {
    const { el } = await render(true);
    expect(chip(el)).toBe('Scripted');
  });

  it('says that messages go to an external model only when live', async () => {
    const live = await render(true);
    expect(live.el.querySelector('[data-testid="live-disclosure"]')?.textContent).toContain(
      'Messages in this chat are sent to an external AI model. Your camera and your measurements are not.',
    );
    TestBed.resetTestingModule();
    const scripted = await render(false);
    expect(scripted.el.querySelector('[data-testid="live-disclosure"]')).toBeNull();
  });

  it('shows "Live AI" once the model has replied', async () => {
    const { el, fixture } = await render(true, { reply: 'A real reply. What else?', offer_breathing: false });
    vi.useFakeTimers();
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Start conversation')
      ?.click();
    await vi.advanceTimersByTimeAsync(STEP_MS * 2);
    fixture.detectChanges();
    expect(chip(el)).toBe('Live AI');
  });

  it('offers "Type your own" only in live mode after the start, and it unlocks the input and Send', async () => {
    const { el, fixture } = await render(true);
    expect(typeOwn(el)).toBeUndefined();
    expect(input(el)?.readOnly).toBe(true);
    vi.useFakeTimers();
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Start conversation')
      ?.click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(typeOwn(el)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(STEP_MS);
    fixture.detectChanges();
    const own = typeOwn(el);
    expect(own).toBeDefined();
    own?.click();
    fixture.detectChanges();
    expect(input(el)?.readOnly).toBe(false);
    expect(typeOwn(el)).toBeUndefined();
    const send = el.querySelector<HTMLButtonElement>('button.send');
    expect(send?.disabled).toBe(true);
    const field = input(el);
    if (field === null) throw new Error('no input');
    field.value = 'hello';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(send?.disabled).toBe(false);
  });

  it.each([false, true])(
    'shows no "Try the breathing pause" button and no focus on it after a crisis message (invite first: %s)',
    async (inviteFirst) => {
      const { el, fixture } = await render(true);
      const story = TestBed.inject(StoryService);
      vi.useFakeTimers();
      Array.from(el.querySelectorAll('button'))
        .find((b) => b.textContent.trim() === 'Start conversation')
        ?.click();
      await vi.advanceTimersByTimeAsync(STEP_MS);
      if (inviteFirst) {
        await vi.advanceTimersByTimeAsync(STEP_MS * 10);
        expect(story.invited()).toBe(true);
      }
      story.enableTyping();
      story.setDraft('I want to die');
      story.sendTyped();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      const labels = Array.from(el.querySelectorAll('button')).map((b) => b.textContent.trim());
      expect(labels).not.toContain('Try the breathing pause');
      expect(labels).not.toContain('Start breathing');
      expect(el.textContent).toContain('local crisis line');
      expect(document.activeElement?.textContent.trim()).not.toBe('Try the breathing pause');
    },
  );

  it('never offers "Type your own" in scripted mode', async () => {
    const { el, fixture } = await render(false);
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Start conversation')
      ?.click();
    await fixture.whenStable();
    expect(typeOwn(el)).toBeUndefined();
    expect(input(el)?.readOnly).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('button.send')?.disabled).toBe(true);
  });
});
