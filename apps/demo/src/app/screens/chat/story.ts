import { Injectable, computed, signal } from '@angular/core';
import type { ExerciseSummary } from 'vitals-web';
import { breathingRateText, heartRateText } from '../../format';

export interface ChatMessage {
  from: 'ai' | 'user';
  text: string;
}

export const SCRIPT: readonly ChatMessage[] = [
  { from: 'ai', text: "Hi! I'm here to listen. How are you feeling today?" },
  { from: 'user', text: "I can't sleep lately. My mind won't stop racing." },
  {
    from: 'ai',
    text: "That sounds exhausting. Anxiety often shows up at night: the body stays on alert, so it's harder to wind down.",
  },
];

export const TYPING_MS = 900;

const DECLINE_TEXT = "That's okay. I'm here whenever you want to try.";
const NO_READING_TEXT = "I couldn't get a steady reading this time, but the pause still counts. How do you feel now?";

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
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
  private readonly _messages = signal<readonly ChatMessage[]>([]);
  private readonly _typing = signal(false);
  private readonly _draft = signal('');
  private readonly _invited = signal(false);
  private readonly position = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly messages = this._messages.asReadonly();
  readonly typing = this._typing.asReadonly();
  readonly draft = this._draft.asReadonly();
  readonly invited = this._invited.asReadonly();
  readonly ended = computed(() => this.position() >= SCRIPT.length);

  advance(): void {
    if (this._typing() || this._invited() || this.ended()) return;
    const line = SCRIPT[this.position()];
    if (!line) return;
    if (line.from === 'ai') {
      this._typing.set(true);
      this.timer = setTimeout(() => {
        this.timer = null;
        this._typing.set(false);
        this.commit(line);
      }, TYPING_MS);
    } else if (this._draft() === '') {
      this._draft.set(line.text);
    } else {
      this._draft.set('');
      this.commit(line);
    }
  }

  decline(): void {
    this.append({ from: 'ai', text: DECLINE_TEXT });
    this._invited.set(false);
  }

  reinvite(): void {
    this._invited.set(true);
  }

  finish(summary: ExerciseSummary | null): void {
    this.append({ from: 'ai', text: resultMessage(summary) });
    this._invited.set(false);
  }

  reset(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.position.set(0);
    this._messages.set([]);
    this._typing.set(false);
    this._draft.set('');
    this._invited.set(false);
  }

  private commit(line: ChatMessage): void {
    this.append(line);
    this.position.update((n) => n + 1);
    if (this.ended()) this._invited.set(true);
  }

  private append(line: ChatMessage): void {
    this._messages.update((messages) => [...messages, line]);
  }
}
