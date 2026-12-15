import { Injectable, computed, inject, signal } from '@angular/core';
import type { ExerciseSummary } from 'vitals-web';
import { breathingRateText, heartRateText } from '../../format';
import { ChatApi, type ApiMessage, type ChatReply, type ChatValues } from './chat-api';

export interface ChatMessage {
  from: 'ai' | 'user';
  text: string;
}

export const SCRIPT: readonly ChatMessage[] = [
  { from: 'ai', text: "Hey, I'm here. How's your week going?" },
  { from: 'user', text: 'Three exams, two deadlines, and I barely sleep.' },
  { from: 'ai', text: "That's a lot at once. What hits hardest when you lie down?" },
  { from: 'user', text: "My mind keeps racing through everything I haven't done." },
  { from: 'ai', text: "Sounds like your body is still in exam mode, even in bed. Let's give it a minute off." },
];

export const STEP_MS = 2000;
export const REPLY_GAP_MS = 1500;
export const MAX_AI_TURNS = 8;
export const MAX_TYPED_CHARS = 500;
const MAX_API_MESSAGES = 16;
const LIVE_REPLIES_BEFORE_INVITE = 3;

const RESERVE_LINE = 'Honestly, I just want my head to stop for a bit.';
const STUDENT_LINES: readonly string[] = [
  (SCRIPT[1] as ChatMessage).text,
  (SCRIPT[3] as ChatMessage).text,
  RESERVE_LINE,
];
const FALLBACK_REPLIES: readonly string[] = [(SCRIPT[2] as ChatMessage).text, (SCRIPT[4] as ChatMessage).text];

export const CRISIS_REPLY =
  "I'm really glad you told me. You deserve support right now. Please reach out to a local crisis line or someone you trust.";

const CRISIS_TERMS = /kill myself|suicid|end my life|self[- ]?harm|hurt myself|want to die|cut myself/i;

export function isCrisis(text: string): boolean {
  return CRISIS_TERMS.test(text);
}

const DECLINE_TEXT = "That's okay. I'm here whenever you want to try.";
const NUMBER_WORDS =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/i;
const SIGNED_NUMBER = /[-+\u2212]\.?\d/;
const UNVERIFIABLE_NUMBER = /(?:^|[^\d])\.\d|\d[eE][-+]?\d/;

const NO_READING_TEXT = "I couldn't get a steady reading this time, but the pause still counts. How do you feel now?";

export function clockTime(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizedNumber(text: string): string {
  const [whole = '', fraction = ''] = text.split('.');
  const integer = whole.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  return decimals === '' ? integer : `${integer}.${decimals}`;
}

function allowedNumbers(values: ChatValues): Set<string> {
  const allowed = new Set<string>();
  if (values.hrStart !== null) allowed.add(normalizedNumber(heartRateText(values.hrStart)));
  if (values.hrEnd !== null) allowed.add(normalizedNumber(heartRateText(values.hrEnd)));
  if (values.rrMean !== null) allowed.add(normalizedNumber(breathingRateText(values.rrMean)));
  return allowed;
}

function usesOnlyAllowedNumbers(text: string, values: ChatValues): boolean {
  if (SIGNED_NUMBER.test(text) || UNVERIFIABLE_NUMBER.test(text) || NUMBER_WORDS.test(text)) return false;
  const allowed = allowedNumbers(values);
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => allowed.has(normalizedNumber(n)));
}

export function resultMessage(summary: ExerciseSummary | null): string {
  if (!summary) return NO_READING_TEXT;
  const hrStart = finiteOrNull(summary.hrStart);
  const hrEnd = finiteOrNull(summary.hrEnd);
  const rrMean = finiteOrNull(summary.rrMean);
  const clauses: string[] = [];
  if (hrStart !== null && hrEnd !== null) {
    clauses.push(`your heart rate went from ${heartRateText(hrStart)} to ${heartRateText(hrEnd)} bpm`);
  } else if (hrEnd !== null) {
    clauses.push(`your heart rate was ${heartRateText(hrEnd)} bpm at the end`);
  } else if (hrStart !== null) {
    clauses.push(`your heart rate was ${heartRateText(hrStart)} bpm at the start`);
  }
  if (rrMean !== null) {
    clauses.push(`your breathing averaged ${breathingRateText(rrMean)} breaths/min`);
  }
  if (clauses.length === 0) return NO_READING_TEXT;
  return `While you breathed, ${clauses.join(' and ')}. How do you feel now?`;
}

@Injectable({ providedIn: 'root' })
export class StoryService {
  private readonly api = inject(ChatApi);
  private readonly _messages = signal<readonly ChatMessage[]>([]);
  private readonly _times = signal<readonly string[]>([]);
  private readonly _typing = signal(false);
  private readonly _draft = signal('');
  private readonly _invited = signal(false);
  private readonly _started = signal(false);
  private readonly _live = signal(false);
  private readonly _typingEnabled = signal(false);
  private readonly _liveDone = signal(false);
  private readonly _pending = signal(false);
  private readonly _openerDone = signal(false);
  private readonly _lastFromModel = signal(false);
  private readonly _inviteBlocked = signal(false);
  private readonly position = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private token = 0;
  private openerDone = false;
  private studentIndex = 0;
  private replies = 0;
  private readonly excluded = new Set<number>();

  readonly messages = this._messages.asReadonly();
  readonly times = this._times.asReadonly();
  readonly typing = this._typing.asReadonly();
  readonly draft = this._draft.asReadonly();
  readonly invited = this._invited.asReadonly();
  readonly started = this._started.asReadonly();
  readonly live = this._live.asReadonly();
  readonly typingEnabled = this._typingEnabled.asReadonly();
  readonly ended = computed(() => this.position() >= SCRIPT.length || this._liveDone());
  readonly inCrisis = this._inviteBlocked.asReadonly();
  readonly liveSource = computed(() => this._live() && this._lastFromModel());
  readonly canTypeOwn = computed(() => this._live() && this._openerDone() && !this._typingEnabled());
  readonly canSend = computed(
    () => this._typingEnabled() && !this._pending() && this._draft().trim() !== '' && this.aiTurns() < MAX_AI_TURNS,
  );

  private readonly aiTurns = computed(() => this._messages().filter((m) => m.from === 'ai').length);

  start(): void {
    if (this._started() || this.ended()) return;
    this._started.set(true);
    void this.refreshMode();
    this.scheduleNext();
  }

  checkMode(): void {
    void this.refreshMode();
  }

  enableTyping(): void {
    if (!this.canTypeOwn()) return;
    this.clearTimer();
    this._typingEnabled.set(true);
    this._draft.set('');
  }

  setDraft(text: string): void {
    if (this._typingEnabled()) this._draft.set(text.slice(0, MAX_TYPED_CHARS));
  }

  sendTyped(): void {
    if (!this.canSend()) return;
    const text = this._draft().trim();
    this._draft.set('');
    void this.say(text);
  }

  decline(): void {
    this._lastFromModel.set(false);
    this.append({ from: 'ai', text: DECLINE_TEXT });
    this._invited.set(false);
  }

  reinvite(): void {
    this._invited.set(true);
  }

  finish(summary: ExerciseSummary | null): void {
    this._invited.set(false);
    if (!this._live()) {
      this._lastFromModel.set(false);
      this.append({ from: 'ai', text: resultMessage(summary) });
      return;
    }
    void this.finishLive(summary);
  }

  reset(): void {
    this.token += 1;
    this.clearTimer();
    this.position.set(0);
    this._started.set(false);
    this._messages.set([]);
    this._times.set([]);
    this._typing.set(false);
    this._draft.set('');
    this._invited.set(false);
    this._live.set(false);
    this._typingEnabled.set(false);
    this._liveDone.set(false);
    this._pending.set(false);
    this._openerDone.set(false);
    this._lastFromModel.set(false);
    this._inviteBlocked.set(false);
    this.excluded.clear();
    this.openerDone = false;
    this.studentIndex = 0;
    this.replies = 0;
  }

  private async refreshMode(): Promise<void> {
    const token = this.token;
    const live = await this.api.status();
    if (token === this.token && !this.openerDone) this._live.set(live);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private scheduleNext(): void {
    const line = SCRIPT[this.position()];
    if (!line) return;
    if (line.from === 'ai') this._typing.set(true);
    else this._draft.set(line.text);
    this.timer = setTimeout(() => {
      this.timer = null;
      this._typing.set(false);
      this._draft.set('');
      this.commit(line);
      if (this.position() === 1) {
        this.openerDone = true;
        this._openerDone.set(true);
        if (this._live()) {
          this.nextStudentLine();
          return;
        }
      }
      if (!this.ended()) this.scheduleNext();
    }, STEP_MS);
  }

  private commit(line: ChatMessage): void {
    this.append(line);
    this.position.update((n) => n + 1);
    if (this.ended()) this._invited.set(true);
  }

  private nextStudentLine(): void {
    const line = STUDENT_LINES[this.studentIndex];
    if (line === undefined) {
      this.endLive();
      return;
    }
    this.studentIndex += 1;
    this._draft.set(line);
    this.timer = setTimeout(() => {
      this.timer = null;
      this._draft.set('');
      void this.say(line);
    }, STEP_MS);
  }

  private async say(text: string): Promise<void> {
    const token = this.token;
    this.excluded.add(this._messages().length);
    this.append({ from: 'user', text });
    if (isCrisis(text)) {
      this.clearTimer();
      this._typingEnabled.set(this._live());
      this._inviteBlocked.set(true);
      this._invited.set(false);
      this._liveDone.set(true);
      this._lastFromModel.set(false);
      this.excluded.add(this._messages().length);
      this.append({ from: 'ai', text: CRISIS_REPLY });
      return;
    }
    this.excluded.delete(this._messages().length - 1);
    this._typing.set(true);
    this._pending.set(true);
    const answer = await this.api.reply(this.apiMessages());
    if (token !== this.token) return;
    this._pending.set(false);
    this._typing.set(false);
    this.land(answer);
  }

  private land(answer: ChatReply | null): void {
    this.replies += 1;
    const fallback = FALLBACK_REPLIES[Math.min(this.replies, FALLBACK_REPLIES.length) - 1] ?? '';
    const leadsIntoPause = answer === null && this.replies >= FALLBACK_REPLIES.length;
    this._lastFromModel.set(answer !== null);
    this.append({ from: 'ai', text: answer?.reply ?? fallback });
    const turnsUsed = this.aiTurns() >= MAX_AI_TURNS;
    if (answer?.offerBreathing === true || leadsIntoPause || this.replies >= LIVE_REPLIES_BEFORE_INVITE || turnsUsed) {
      this.endLive();
      return;
    }
    if (!this._typingEnabled()) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.nextStudentLine();
      }, REPLY_GAP_MS);
    }
  }

  private endLive(): void {
    this.clearTimer();
    if (!this._typingEnabled()) this._draft.set('');
    this._liveDone.set(true);
    if (!this._inviteBlocked()) this._invited.set(true);
  }

  private async finishLive(summary: ExerciseSummary | null): Promise<void> {
    const token = this.token;
    const values: ChatValues = {
      hrStart: finiteOrNull(summary?.hrStart),
      hrEnd: finiteOrNull(summary?.hrEnd),
      rrMean: finiteOrNull(summary?.rrMean),
    };
    this._typing.set(true);
    const answer = await this.api.result(values);
    if (token !== this.token) return;
    this._typing.set(false);
    const usable = answer !== null && usesOnlyAllowedNumbers(answer.reply, values);
    this._lastFromModel.set(usable);
    this.append({ from: 'ai', text: usable ? answer.reply : resultMessage(summary) });
  }

  private apiMessages(): ApiMessage[] {
    return this._messages()
      .filter((_, i) => !this.excluded.has(i))
      .slice(-MAX_API_MESSAGES)
      .map((m) => ({
        role: m.from === 'ai' ? ('assistant' as const) : ('user' as const),
        content: m.text.slice(0, MAX_TYPED_CHARS),
      }));
  }

  private append(line: ChatMessage): void {
    this._messages.update((messages) => [...messages, line]);
    this._times.update((times) => [...times, clockTime(new Date())]);
  }
}
