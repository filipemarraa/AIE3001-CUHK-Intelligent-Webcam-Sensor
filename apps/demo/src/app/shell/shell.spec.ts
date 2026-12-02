import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { ExerciseSummary } from 'vitals-web';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STEP_MS, StoryService } from '../screens/chat/story';
import { FakeVitals } from '../testing/fake-vitals';
import { STORY, VITALS_FACTORY, VitalsService } from '../vitals.service';
import { Shell } from './shell';

const SUMMARY: ExerciseSummary = {
  hrStart: 80,
  hrEnd: 70,
  rrMean: 6,
  qualityMean: 0.8,
  durationS: 120,
  method: 'pos',
};

describe('Shell Exit', () => {
  let fake: FakeVitals;
  let fixture: ComponentFixture<Shell>;
  let vitals: VitalsService;
  let story: StoryService;

  function setup(storyMode: boolean): void {
    fake = new FakeVitals();
    TestBed.configureTestingModule({
      providers: [
        { provide: VITALS_FACTORY, useValue: () => fake },
        { provide: STORY, useValue: storyMode },
      ],
    });
    vitals = TestBed.inject(VitalsService);
    story = TestBed.inject(StoryService);
    fixture = TestBed.createComponent(Shell);
  }

  function exit(): void {
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.exit');
    if (button === null) throw new Error('no exit button');
    button.click();
  }

  describe('story mode', () => {
    beforeEach(() => {
      setup(true);
    });

    it('on the summary screen posts the measured result to the chat', () => {
      fake.summaryValue = SUMMARY;
      vitals.finishExercise();
      expect(vitals.screen()).toBe('summary');

      exit();

      expect(vitals.screen()).toBe('chat');
      expect(story.messages().at(-1)?.text).toMatch(/heart rate went from \d+ to \d+ bpm/);
    });

    it('on the chat restarts the conversation', () => {
      vi.useFakeTimers();
      story.start();
      vi.advanceTimersByTime(STEP_MS * 2);
      expect(story.messages().length).toBe(2);

      exit();

      expect(vitals.screen()).toBe('chat');
      expect(story.started()).toBe(false);
      expect(story.messages()).toEqual([]);
      vi.advanceTimersByTime(STEP_MS * 10);
      expect(story.messages()).toEqual([]);
      vi.useRealTimers();
    });

    it('elsewhere leaves the chat untouched', () => {
      vitals.openWelcome();

      exit();

      expect(vitals.screen()).toBe('chat');
      expect(story.messages()).toEqual([]);
    });
  });

  describe('regular mode', () => {
    beforeEach(() => {
      setup(false);
    });

    it('on the chat does not touch the story', () => {
      story.finish(null);

      exit();

      expect(story.messages().length).toBe(1);
    });

    it('on the summary screen only exits', () => {
      fake.summaryValue = SUMMARY;
      vitals.finishExercise();

      exit();

      expect(vitals.screen()).toBe('welcome');
      expect(story.messages()).toEqual([]);
    });
  });
});
