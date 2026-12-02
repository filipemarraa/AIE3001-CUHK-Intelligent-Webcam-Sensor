import { TestBed } from '@angular/core/testing';
import type { ExerciseSummary } from 'vitals-web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCRIPT, type ChatMessage, StoryService, TYPING_MS, resultMessage } from './story';

function summary(over: Partial<ExerciseSummary> = {}): ExerciseSummary {
  return { hrStart: null, hrEnd: null, rrMean: null, qualityMean: null, durationS: 60, method: 'pos', ...over };
}

const first = SCRIPT[0] as ChatMessage;
const second = SCRIPT[1] as ChatMessage;

const FULL = summary({ hrStart: 82, hrEnd: 74, rrMean: 6.04, qualityMean: 0.8 });

describe('SCRIPT', () => {
  it('has the three scripted lines in order', () => {
    expect(SCRIPT).toEqual([
      { from: 'ai', text: "Hi! I'm here to listen. How are you feeling today?" },
      { from: 'user', text: "I can't sleep lately. My mind won't stop racing." },
      {
        from: 'ai',
        text: "That sounds exhausting. Anxiety often shows up at night: the body stays on alert, so it's harder to wind down.",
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

  it('starts empty', () => {
    expect(story.messages()).toEqual([]);
    expect(story.typing()).toBe(false);
    expect(story.draft()).toBe('');
    expect(story.invited()).toBe(false);
  });

  it('shows typing, then the AI line after TYPING_MS', () => {
    story.advance();
    expect(story.typing()).toBe(true);
    expect(story.messages()).toEqual([]);
    vi.advanceTimersByTime(TYPING_MS - 1);
    expect(story.messages()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(story.typing()).toBe(false);
    expect(story.messages()).toEqual([first]);
  });

  it('puts the user line in the draft before sending it', () => {
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
    story.advance();
    expect(story.draft()).toBe(second.text);
    expect(story.messages()).toEqual([first]);
    story.advance();
    expect(story.draft()).toBe('');
    expect(story.messages()).toEqual([first, second]);
  });

  it('ignores advance while typing', () => {
    story.advance();
    story.advance();
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
    expect(story.messages()).toEqual([first]);
    vi.advanceTimersByTime(TYPING_MS * 3);
    expect(story.messages()).toEqual([first]);
  });

  it('invites only after the last line', () => {
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
    story.advance();
    story.advance();
    expect(story.invited()).toBe(false);
    story.advance();
    expect(story.invited()).toBe(false);
    vi.advanceTimersByTime(TYPING_MS);
    expect(story.messages()).toEqual(SCRIPT);
    expect(story.invited()).toBe(true);
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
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

  it('reset returns to the empty state', () => {
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
    story.advance();
    story.reset();
    expect(story.messages()).toEqual([]);
    expect(story.draft()).toBe('');
    expect(story.typing()).toBe(false);
    expect(story.invited()).toBe(false);
  });
  it('ended turns true only after the whole script', () => {
    expect(story.ended()).toBe(false);
    for (let i = 0; i < 3; i += 1) {
      story.advance();
      vi.advanceTimersByTime(TYPING_MS);
    }
    expect(story.ended()).toBe(false);
    story.advance();
    vi.advanceTimersByTime(TYPING_MS);
    expect(story.ended()).toBe(true);
    story.reset();
    expect(story.ended()).toBe(false);
  });

  it('finish closes the invitation', () => {
    for (let i = 0; i < 4; i += 1) {
      story.advance();
      vi.advanceTimersByTime(TYPING_MS);
    }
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
