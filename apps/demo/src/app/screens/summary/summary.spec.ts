import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeVitals, estimate } from '../../testing/fake-vitals';
import { StoryService } from '../chat/story';
import { STORY, VITALS_FACTORY, VitalsService } from '../../vitals.service';
import { Summary } from './summary';

describe('Summary', () => {
  let fake: FakeVitals;
  let service: VitalsService;

  beforeEach(async () => {
    fake = new FakeVitals();
    TestBed.configureTestingModule({ providers: [{ provide: VITALS_FACTORY, useValue: () => fake }] });
    service = TestBed.inject(VitalsService);
    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate());
  });

  async function render(showNumbers = true): Promise<{ el: HTMLElement; text: string }> {
    service.showNumbers.set(showNumbers);
    service.finishExercise();
    const fixture = TestBed.createComponent(Summary);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: el.textContent.replace(/\s+/g, ' ') };
  }

  it('shows the exercise results', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6.2, qualityMean: 0.804, durationS: 120, method: 'pos' };
    const { text } = await render();

    expect(text).toContain('Heart rate at start: 70 bpm');
    expect(text).toContain('Heart rate at end: 64 bpm');
    expect(text).toContain('Average breathing: 6.2 breaths/min');
    expect(text).toContain('Signal quality: good (80%)');
    expect(text).toMatch(/smaller than about 5 bpm/);
  });

  it('keeps the numbers hidden until the visitor asks, as during the exercise', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6.2, qualityMean: 0.8, durationS: 120, method: 'pos' };
    const fixture = await (async () => {
      service.finishExercise();
      const f = TestBed.createComponent(Summary);
      await f.whenStable();
      return f;
    })();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toMatch(/bpm/);

    const show = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Show my results');
    show?.click();
    await fixture.whenStable();

    expect(el.textContent.replace(/\s+/g, ' ')).toContain('Heart rate at start: 70 bpm');
  });

  it('describes the signal quality in words', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6, qualityMean: 0.62, durationS: 120, method: 'pos' };
    expect((await render()).text).toContain('Signal quality: fair (62%)');
  });

  it('calls a low signal quality poor', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6, qualityMean: 0.3, durationS: 120, method: 'pos' };
    expect((await render()).text).toContain('Signal quality: poor (30%)');
  });

  it('explains an empty result instead of showing only dashes', async () => {
    fake.summaryValue = { hrStart: null, hrEnd: null, rrMean: null, qualityMean: 0.2, durationS: 120, method: 'pos' };
    const { text } = await render(false);

    expect(text).toMatch(/could not get a steady reading/i);
    expect(text).toMatch(/light/i);
    expect(text).not.toContain('Show my results');
  });

  it('rounds the heart rate to an integer and the breathing rate to one decimal', async () => {
    fake.summaryValue = { hrStart: 70.4, hrEnd: 63.6, rrMean: 6.0412, qualityMean: 0.8, durationS: 120, method: 'pos' };
    const { text } = await render();

    expect(text).toContain('Heart rate at start: 70 bpm');
    expect(text).toContain('Heart rate at end: 64 bpm');
    expect(text).toContain('Average breathing: 6.0 breaths/min');
  });

  it('shows a dash for missing values', async () => {
    fake.summaryValue = { hrStart: null, hrEnd: null, rrMean: 6, qualityMean: null, durationS: 5, method: 'pos' };
    const { text } = await render();

    expect(text).toContain('Heart rate at start: — bpm');
    expect(text).toContain('Heart rate at end: — bpm');
    expect(text).toContain('Signal quality: —');
  });

  it('"Start again" returns to the welcome screen', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6, qualityMean: 0.8, durationS: 120, method: 'pos' };
    const { el } = await render();
    const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Start again');

    button?.click();

    expect(service.screen()).toBe('welcome');
    expect(service.summary()).toBeNull();
  });

  it('does not offer "Back to chat" outside the story mode', async () => {
    fake.summaryValue = { hrStart: 70, hrEnd: 64, rrMean: 6, qualityMean: 0.8, durationS: 120, method: 'pos' };
    const { el } = await render();

    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Back to chat')).toBe(false);
  });
});

describe('Summary in the story mode', () => {
  it('"Back to chat" returns to the chat and ends it with the result', async () => {
    const fake = new FakeVitals();
    fake.summaryValue = { hrStart: 82, hrEnd: 74, rrMean: 6, qualityMean: 0.8, durationS: 120, method: 'pos' };
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => fake },
        { provide: STORY, useValue: true },
      ],
    });
    const service = TestBed.inject(VitalsService);
    const story = TestBed.inject(StoryService);
    await service.consentAndStart(document.createElement('video'));
    fake.emit('estimate', estimate());
    service.finishExercise();
    const fixture = TestBed.createComponent(Summary);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.some((b) => b.textContent.trim() === 'Start again')).toBe(false);

    buttons.find((b) => b.textContent.trim() === 'Back to chat')?.click();

    expect(service.screen()).toBe('chat');
    expect(story.messages().at(-1)?.text).toContain('your heart rate went from 82 to 74 bpm');
  });
});
