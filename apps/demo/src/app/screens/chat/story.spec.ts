import { TestBed } from '@angular/core/testing';
import type { ExerciseSummary } from 'vitals-web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCRIPT, type ChatMessage, StoryService, STEP_MS, resultMessage } from './story';

function summary(over: Partial<ExerciseSummary> = {}): ExerciseSummary {
  return { hrStart: null, hrEnd: null, rrMean: null, qualityMean: null, durationS: 60, method: 'pos', ...over };
}

const first = SCRIPT[0] as ChatMessage;
const second = SCRIPT[1] as ChatMessage;

const FULL = summary({ hrStart: 82, hrEnd: 74, rrMean: 6.04, qualityMean: 0.8 });

describe('SCRIPT', () => {
  it('has the five scripted lines in order', () => {
    expect(SCRIPT).toEqual([
      { from: 'ai', text: "Hey, I'm here. How's your week going?" },
      { from: 'user', text: 'Three exams, two deadlines, and I barely sleep.' },
      { from: 'ai', text: "That's a lot at once. What hits hardest when you lie down?" },
      { from: 'user', text: "My mind keeps racing through everything I haven't done." },
      {
        from: 'ai',
        text: "Sounds like your body is still in exam mode, even in bed. Let's give it a minute off.",
      },
    ]);
  });
});

describe('StoryService', () => {
  let story: StoryService;

  beforeEach(() => {
    vi.useFakeTimers();
    story = TestBed.inject(StoryService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts empty and not started', () => {
    expect(story.started()).toBe(false);
    expect(story.messages()).toEqual([]);
    expect(story.typing()).toBe(false);
    expect(story.draft()).toBe('');
    expect(story.invited()).toBe(false);
  });

  it('exports a 2 s step', () => {
    expect(STEP_MS).toBe(2000);
  });

  it('start shows typing, then the first AI line after STEP_MS', () => {
    story.start();
    expect(story.started()).toBe(true);
    expect(story.typing()).toBe(true);
    expect(story.messages()).toEqual([]);
    vi.advanceTimersByTime(STEP_MS - 1);
    expect(story.messages()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(story.typing()).toBe(false);
    expect(story.messages()).toEqual([first]);
  });

  it('shows the user line as draft during the wait, then sends it', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS);
    expect(story.typing()).toBe(false);
    expect(story.draft()).toBe(second.text);
    expect(story.messages()).toEqual([first]);
    vi.advanceTimersByTime(STEP_MS);
    expect(story.draft()).toBe('');
    expect(story.messages()).toEqual([first, second]);
    expect(story.typing()).toBe(true);
  });

  it('invites after the fifth message and stops', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS * 4);
    expect(story.invited()).toBe(false);
    vi.advanceTimersByTime(STEP_MS);
    expect(story.messages()).toEqual(SCRIPT);
    expect(story.ended()).toBe(true);
    expect(story.invited()).toBe(true);
    vi.advanceTimersByTime(STEP_MS * 3);
    expect(story.messages()).toEqual(SCRIPT);
  });

  it('ignores a second start', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS);
    story.start();
    vi.advanceTimersByTime(STEP_MS);
    expect(story.messages()).toEqual([first, second]);
    vi.advanceTimersByTime(STEP_MS * 10);
    expect(story.messages()).toEqual(SCRIPT);
  });

  it('ignores start once the script ended', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS * 5);
    story.reinvite();
    story.start();
    expect(story.typing()).toBe(false);
    expect(story.messages()).toEqual(SCRIPT);
  });

  it('decline appends the AI reply and closes the invite', () => {
    story.decline();
    expect(story.messages()).toEqual([{ from: 'ai', text: "That's okay. I'm here whenever you want to try." }]);
    expect(story.invited()).toBe(false);
  });

  it('finish appends the result message', () => {
    story.finish(FULL);
    expect(story.messages()).toEqual([{ from: 'ai', text: resultMessage(FULL) }]);
  });

  it('reset returns to the empty state and clears the timer', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS);
    story.reset();
    expect(story.started()).toBe(false);
    expect(story.messages()).toEqual([]);
    expect(story.draft()).toBe('');
    expect(story.typing()).toBe(false);
    expect(story.invited()).toBe(false);
    expect(story.ended()).toBe(false);
    vi.advanceTimersByTime(STEP_MS * 10);
    expect(story.messages()).toEqual([]);
  });

  it('finish closes the invitation', () => {
    story.start();
    vi.advanceTimersByTime(STEP_MS * 5);
    expect(story.invited()).toBe(true);
    story.finish(null);
    expect(story.invited()).toBe(false);
  });

  it('reinvite shows the invitation again', () => {
    story.decline();
    story.reinvite();
    expect(story.invited()).toBe(true);
  });
});

describe('resultMessage', () => {
  it('uses everything when present', () => {
    expect(resultMessage(FULL)).toBe(
      'While you breathed, your heart rate went from 82 to 74 bpm and your breathing averaged 6.0 breaths/min. How do you feel now?',
    );
  });

  it('keeps only breathing', () => {
    expect(resultMessage(summary({ rrMean: 6 }))).toBe(
      'While you breathed, your breathing averaged 6.0 breaths/min. How do you feel now?',
    );
  });

  it('keeps only heart rate', () => {
    expect(resultMessage(summary({ hrStart: 82, hrEnd: 74 }))).toBe(
      'While you breathed, your heart rate went from 82 to 74 bpm. How do you feel now?',
    );
  });

  it('handles a single heart-rate end or start', () => {
    expect(resultMessage(summary({ hrEnd: 74, rrMean: 6 }))).toBe(
      'While you breathed, your heart rate was 74 bpm at the end and your breathing averaged 6.0 breaths/min. How do you feel now?',
    );
    expect(resultMessage(summary({ hrStart: 82 }))).toBe(
      'While you breathed, your heart rate was 82 bpm at the start. How do you feel now?',
    );
  });

  it('falls back with nothing or no summary', () => {
    const fallback = "I couldn't get a steady reading this time, but the pause still counts. How do you feel now?";
    expect(resultMessage(null)).toBe(fallback);
    expect(resultMessage(summary())).toBe(fallback);
  });

  it('treats non-finite values as unavailable', () => {
    expect(resultMessage(summary({ hrStart: NaN, hrEnd: 70, rrMean: 6 }))).toBe(
      'While you breathed, your heart rate was 70 bpm at the end and your breathing averaged 6.0 breaths/min. How do you feel now?',
    );
    expect(resultMessage(summary({ hrStart: NaN, hrEnd: NaN, rrMean: NaN }))).toBe(
      "I couldn't get a steady reading this time, but the pause still counts. How do you feel now?",
    );
  });
});
