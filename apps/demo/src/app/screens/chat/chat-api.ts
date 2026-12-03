import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

export const API_TIMEOUT_MS = 8000;
const ENDPOINT = '/api/chat';

export interface ApiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatValues {
  hrStart: number | null;
  hrEnd: number | null;
  rrMean: number | null;
}

export interface ChatReply {
  reply: string;
  offerBreathing: boolean;
}

function toReply(body: unknown): ChatReply | null {
  if (typeof body !== 'object' || body === null) return null;
  const { reply, offer_breathing: offer } = body as { reply?: unknown; offer_breathing?: unknown };
  if (typeof reply !== 'string' || reply.trim() === '' || typeof offer !== 'boolean') return null;
  return { reply, offerBreathing: offer };
}

// Every call maps any failure to false or null: the caller always has the script to fall back on.
// HttpClient is optional so that screens built without it (unit tests) stay offline.
@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient, { optional: true });

  async status(): Promise<boolean> {
    if (this.http === null) return false;
    try {
      const body = await firstValueFrom(this.http.get<{ live?: unknown }>(ENDPOINT).pipe(timeout(API_TIMEOUT_MS)));
      return body.live === true;
    } catch {
      return false;
    }
  }

  reply(messages: readonly ApiMessage[]): Promise<ChatReply | null> {
    return this.post({ kind: 'chat', messages });
  }

  result(values: ChatValues): Promise<ChatReply | null> {
    return this.post({ kind: 'result', values });
  }

  private async post(body: object): Promise<ChatReply | null> {
    if (this.http === null) return null;
    try {
      return toReply(await firstValueFrom(this.http.post<unknown>(ENDPOINT, body).pipe(timeout(API_TIMEOUT_MS))));
    } catch {
      return null;
    }
  }
}
