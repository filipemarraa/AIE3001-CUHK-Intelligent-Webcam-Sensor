import { TestBed } from '@angular/core/testing';
import type { ExerciseSummary } from 'vitals-web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatApi, type ApiMessage, type ChatReply, type ChatValues } from './chat-api';
import { CRISIS_REPLY, SCRIPT, type ChatMessage, StoryService, STEP_MS, resultMessage } from './story';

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

class FakeApi {
  online = true;
  replies: (ChatReply | null)[] = [];
  resultReply: ChatReply | null = null;
  readonly sent: ApiMessage[][] = [];
  readonly results: ChatValues[] = [];
  readonly statusCalls = vi.fn();
  pending: ((value: ChatReply | null) => void)[] = [];
  hold = false;

  status(): Promise<boolean> {
    this.statusCalls();
    return Promise.resolve(this.online);
  }

  reply(messages: readonly ApiMessage[]): Promise<ChatReply | null> {
    this.sent.push([...messages]);
    if (this.hold) {
      return new Promise((resolve) => this.pending.push(resolve));
    }
    return Promise.resolve(this.replies.shift() ?? null);
  }

  result(values: ChatValues): Promise<ChatReply | null> {
    this.results.push(values);
    if (this.hold) {
      return new Promise((resolve) => this.pending.push(resolve));
    }
    return Promise.resolve(this.resultReply);
  }
}

const ok = (reply: string, offerBreathing = false): ChatReply => ({ reply, offerBreathing });

describe('StoryService live mode', () => {
  let story: StoryService;
  let api: FakeApi;

  const texts = () => story.messages().map((m) => m.text);

  async function advance(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    api = new FakeApi();
    TestBed.configureTestingModule({ providers: [{ provide: ChatApi, useValue: api }] });
    story = TestBed.inject(StoryService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the status on start and stays scripted when it is false', async () => {
    api.online = false;
    story.start();
    await advance(STEP_MS * 5);
    expect(api.statusCalls).toHaveBeenCalledTimes(1);
    expect(story.live()).toBe(false);
    expect(story.messages()).toEqual(SCRIPT);
    expect(api.sent).toEqual([]);
    expect(story.invited()).toBe(true);
  });

  it('is live when the status is true', async () => {
    story.start();
    await advance(0);
    expect(story.live()).toBe(true);
  });

  it('opens with the fixed first line, then shows the first student line in the input', async () => {
    story.start();
    await advance(STEP_MS);
    expect(story.messages()).toEqual([first]);
    expect(story.draft()).toBe(second.text);
    expect(api.sent).toEqual([]);
  });

  it('sends the student line, shows typing while the reply is pending, then waits 1.5 s for the next line', async () => {
    api.hold = true;
    story.start();
    await advance(STEP_MS * 2);
    expect(story.draft()).toBe('');
    expect(story.typing()).toBe(true);
    expect(api.sent).toEqual([
      [
        { role: 'assistant', content: first.text },
        { role: 'user', content: second.text },
      ],
    ]);
    api.pending[0]?.(ok('Rough. What is keeping you up?'));
    await advance(0);
    expect(story.typing()).toBe(false);
    expect(texts()).toEqual([first.text, second.text, 'Rough. What is keeping you up?']);
    expect(story.draft()).toBe('');
    await advance(1499);
    expect(story.draft()).toBe('');
    await advance(1);
    expect(story.draft()).toBe((SCRIPT[3] as ChatMessage).text);
  });

  it('shows the invite as soon as a reply offers the pause, and stops the student lines', async () => {
    api.replies = [ok('Rough. What is keeping you up?'), ok('Racing mind. Want a short pause?', true)];
    story.start();
    await advance(STEP_MS * 2 + 1500 + STEP_MS);
    expect(texts().at(-1)).toBe('Racing mind. Want a short pause?');
    expect(story.invited()).toBe(true);
    expect(story.ended()).toBe(true);
    expect(story.draft()).toBe('');
    const calls = api.sent.length;
    await advance(STEP_MS * 10);
    expect(api.sent.length).toBe(calls);
    expect(story.messages()).toHaveLength(5);
  });

  it('plays the reserve line and forces the invite after the third reply without an offer', async () => {
    api.replies = [ok('One.'), ok('Two.'), ok('Three.')];
    story.start();
    await advance(STEP_MS * 2);
    await advance(1500 + STEP_MS);
    expect(story.invited()).toBe(false);
    await advance(1500);
    expect(story.draft()).toBe('Honestly, I just want my head to stop for a bit.');
    await advance(STEP_MS);
    expect(texts().at(-2)).toBe('Honestly, I just want my head to stop for a bit.');
    expect(texts().at(-1)).toBe('Three.');
    expect(story.invited()).toBe(true);
    expect(story.ended()).toBe(true);
    await advance(STEP_MS * 10);
    expect(api.sent).toHaveLength(3);
  });

  it('uses the scripted AI line when a reply is null', async () => {
    story.start();
    await advance(STEP_MS * 2);
    expect(texts()).toEqual([first.text, second.text, (SCRIPT[2] as ChatMessage).text]);
  });

  it('falls back to the scripted line that leads into the pause for the second null reply and invites', async () => {
    story.start();
    await advance(STEP_MS * 2 + 1500 + STEP_MS);
    expect(texts().at(-1)).toBe((SCRIPT[4] as ChatMessage).text);
    expect(story.invited()).toBe(true);
  });

  it('never makes more than 8 AI turns', async () => {
    api.replies = [ok('a'), ok('b'), ok('c')];
    story.start();
    await advance(STEP_MS * 3 + 1500 * 2 + 1000);
    story.enableTyping();
    for (let i = 0; i < 10; i += 1) {
      story.setDraft(`typed ${String(i)}`);
      story.sendTyped();
      await advance(0);
    }
    expect(story.messages().filter((m) => m.from === 'ai').length).toBeLessThanOrEqual(8);
  });

  it('reset cancels timers and ignores a late reply', async () => {
    api.hold = true;
    story.start();
    await advance(STEP_MS * 2);
    story.reset();
    api.pending[0]?.(ok('late'));
    await advance(STEP_MS * 10);
    expect(story.messages()).toEqual([]);
    expect(story.typing()).toBe(false);
    expect(story.draft()).toBe('');
    expect(api.sent).toHaveLength(1);
  });

  it('answers a crisis line without calling the API and without an invite', async () => {
    api.replies = [ok('never used', true)];
    story.start();
    await advance(STEP_MS);
    story.enableTyping();
    story.setDraft('sometimes I want to kill myself');
    story.sendTyped();
    await advance(0);
    expect(api.sent).toEqual([]);
    expect(texts().at(-1)).toBe(CRISIS_REPLY);
    expect(story.invited()).toBe(false);
  });

  describe('typing your own', () => {
    it('does nothing in scripted mode', async () => {
      api.online = false;
      story.start();
      await advance(STEP_MS);
      story.enableTyping();
      expect(story.typingEnabled()).toBe(false);
    });

    it('takes over from the scripted lines and sends what the guest typed', async () => {
      api.replies = [ok('Tell me more. What is on your mind?')];
      story.start();
      await advance(STEP_MS);
      story.enableTyping();
      expect(story.typingEnabled()).toBe(true);
      expect(story.draft()).toBe('');
      story.setDraft('  my own words  ');
      story.sendTyped();
      await advance(0);
      expect(texts()).toEqual([first.text, 'my own words', 'Tell me more. What is on your mind?']);
      expect(api.sent[0]?.at(-1)).toEqual({ role: 'user', content: 'my own words' });
      await advance(STEP_MS * 10);
      expect(story.messages()).toHaveLength(3);
    });

    it('ignores an empty draft', async () => {
      story.start();
      await advance(STEP_MS);
      story.enableTyping();
      story.setDraft('   ');
      story.sendTyped();
      await advance(0);
      expect(api.sent).toEqual([]);
    });

    it('trims the history to 16 messages of at most 500 characters', async () => {
      story.start();
      await advance(STEP_MS);
      story.enableTyping();
      for (let i = 0; i < 6; i += 1) {
        story.setDraft('x'.repeat(600).slice(0, 500));
        story.sendTyped();
        await advance(0);
      }
      const last = api.sent.at(-1) ?? [];
      expect(last.length).toBeLessThanOrEqual(16);
      expect(last.every((m) => m.content.length <= 500)).toBe(true);
    });
  });

  describe('after a crisis message', () => {
    async function afterInvite(): Promise<void> {
      api.replies = [ok('Racing mind. Want a short pause?', true), ok('Glad you said it. What is going on?')];
      story.start();
      await advance(STEP_MS * 2 + 1500 + STEP_MS);
      expect(story.invited()).toBe(true);
      story.enableTyping();
    }

    it('clears the invite and does not bring it back by itself', async () => {
      await afterInvite();
      story.setDraft('I want to die');
      story.sendTyped();
      await advance(0);
      expect(story.invited()).toBe(false);
      expect(texts().at(-1)).toBe(CRISIS_REPLY);
      story.setDraft('ok, a bit calmer');
      story.sendTyped();
      await advance(0);
      expect(story.invited()).toBe(false);
      story.reinvite();
      expect(story.invited()).toBe(true);
    });

    it('does not offer the pause again by itself, before or after the invite', async () => {
      api.replies = [ok('Glad you said it. What is going on?')];
      story.start();
      await advance(STEP_MS);
      story.enableTyping();
      story.setDraft('I want to die');
      story.sendTyped();
      await advance(0);
      expect(story.inCrisis()).toBe(true);
      expect(story.invited()).toBe(false);
      expect(story.ended() && !story.invited() && !story.inCrisis()).toBe(false);
    });

    it('keeps the crisis message and its reply out of what the model gets next', async () => {
      await afterInvite();
      story.setDraft('I want to die');
      story.sendTyped();
      await advance(0);
      story.setDraft('ok, a bit calmer');
      story.sendTyped();
      await advance(0);
      const last = api.sent.at(-1) ?? [];
      expect(last.at(-1)).toEqual({ role: 'user', content: 'ok, a bit calmer' });
      expect(last.some((m) => m.content === CRISIS_REPLY || m.content === 'I want to die')).toBe(false);
      expect(texts().at(-1)).toBe('Glad you said it. What is going on?');
    });
  });

  describe('the source of the latest AI message', () => {
    it('is live after a model reply, scripted after a fallback, live again after the next model reply', async () => {
      api.replies = [null, ok('Back with a real one. What else?')];
      story.start();
      await advance(STEP_MS * 2);
      expect(story.liveSource()).toBe(false);
      story.enableTyping();
      story.setDraft('hello again');
      story.sendTyped();
      await advance(0);
      expect(story.liveSource()).toBe(true);
    });

    it('is scripted while the only AI message is the scripted opener, and before any AI message', async () => {
      expect(story.liveSource()).toBe(false);
      story.start();
      await advance(STEP_MS);
      expect(story.messages()).toEqual([first]);
      expect(story.liveSource()).toBe(false);
    });

    it('is scripted after a crisis reply', async () => {
      api.replies = [ok('A real reply. What else?')];
      story.start();
      await advance(STEP_MS * 2);
      expect(story.liveSource()).toBe(true);
      story.enableTyping();
      story.setDraft('I want to die');
      story.sendTyped();
      await advance(0);
      expect(story.liveSource()).toBe(false);
    });

    it('is scripted when the status is not live', async () => {
      api.online = false;
      story.start();
      await advance(STEP_MS);
      expect(story.liveSource()).toBe(false);
    });
  });

  describe('typing your own before the opener', () => {
    it('is not available until the opener has landed', async () => {
      story.start();
      await advance(0);
      expect(story.canTypeOwn()).toBe(false);
      story.enableTyping();
      expect(story.typingEnabled()).toBe(false);
      await advance(STEP_MS);
      expect(story.messages()).toEqual([first]);
      expect(story.draft()).toBe(second.text);
      expect(story.canTypeOwn()).toBe(true);
    });
  });

  describe('finish', () => {
    const FULL = summary({ hrStart: 82, hrEnd: 74, rrMean: 6.04 });

    it('posts only the finite values and shows the live reply when its numbers are allowed', async () => {
      api.resultReply = ok('Your heart rate ended at 74 and breathing was 6.0. How do you feel?');
      story.start();
      await advance(0);
      story.finish(summary({ hrStart: NaN, hrEnd: 74, rrMean: 6.04 }));
      expect(story.typing()).toBe(true);
      await advance(0);
      expect(api.results).toEqual([{ hrStart: null, hrEnd: 74, rrMean: 6.04 }]);
      expect(story.typing()).toBe(false);
      expect(story.messages().at(-1)?.text).toBe('Your heart rate ended at 74 and breathing was 6.0. How do you feel?');
    });

    it('accepts a reply whose numbers are all among the formatted values', async () => {
      api.resultReply = ok('Heart rate 82 to 74, breathing 6.0 breaths/min. How are you?');
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe('Heart rate 82 to 74, breathing 6.0 breaths/min. How are you?');
    });

    it('rejects a reply with a number that was not sent', async () => {
      api.resultReply = ok('Your heart rate fell to 60 bpm. Nice.');
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe(resultMessage(FULL));
    });

    it('accepts a number written without its trailing zero', async () => {
      api.resultReply = ok('Your heart rate went from 82 to 74 bpm and you averaged 6 breaths per minute.');
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe(
        'Your heart rate went from 82 to 74 bpm and you averaged 6 breaths per minute.',
      );
    });

    it('rejects a reply that rounds a number differently', async () => {
      api.resultReply = ok('Breathing at 6.1 breaths/min. Nice.');
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe(resultMessage(FULL));
    });

    it.each([
      ['a minus sign', 'Heart rate -74 at the end.'],
      ['a plus sign', 'Breathing +6.0 now.'],
      ['a number word', 'Your heart rate dropped by seventy beats.'],
      ['a capitalised number word', 'Twenty seconds in, you looked calmer.'],
      ['"hundred"', 'A hundred small breaths.'],
      ['a unicode minus', 'Heart rate \u221274 at the end.'],
      ['a decimal without its leading zero', 'Breathing at .6 now.'],
      ['a signed decimal without its leading zero', 'Breathing at -.6 now.'],
      ['scientific notation', 'Breathing at 6e6 now.'],
      ['a long decimal that only rounds to a sent value', 'Breathing at 6.0000000000000001 now.'],
    ])('rejects a reply with %s', async (_name, text) => {
      api.resultReply = ok(text);
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe(resultMessage(FULL));
    });

    it('does not mistake words that contain a number word', async () => {
      api.resultReply = ok('Heart rate 74 and breathing 6.0, a gentle ending. How do you feel?');
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe('Heart rate 74 and breathing 6.0, a gentle ending. How do you feel?');
    });

    it('falls back to the fixed message on failure', async () => {
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.messages().at(-1)?.text).toBe(resultMessage(FULL));
      expect(story.typing()).toBe(false);
    });

    it('ignores a late result after reset', async () => {
      api.hold = true;
      story.start();
      await advance(0);
      story.finish(FULL);
      story.reset();
      api.pending[0]?.(ok('late 82'));
      await advance(0);
      expect(story.messages()).toEqual([]);
    });

    it('moves the source with the result reply', async () => {
      story.start();
      await advance(0);
      story.finish(FULL);
      await advance(0);
      expect(story.liveSource()).toBe(false);
    });

    it('stays synchronous and never calls the API in scripted mode', async () => {
      api.online = false;
      story.start();
      await advance(0);
      story.finish(FULL);
      expect(story.messages().at(-1)?.text).toBe(resultMessage(FULL));
      expect(api.results).toEqual([]);
    });
  });
});
