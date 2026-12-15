import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_TIMEOUT_MS, ChatApi } from './chat-api';

describe('ChatApi', () => {
  let api: ChatApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ChatApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('status is true only when the server says live', async () => {
    const live = api.status();
    http.expectOne({ method: 'GET', url: '/api/chat' }).flush({ live: true });
    expect(await live).toBe(true);
    const off = api.status();
    http.expectOne('/api/chat').flush({ live: false });
    expect(await off).toBe(false);
    const odd = api.status();
    http.expectOne('/api/chat').flush({ live: 'yes' });
    expect(await odd).toBe(false);
  });

  it('status is false on an error', async () => {
    const result = api.status();
    http.expectOne('/api/chat').flush('no', { status: 500, statusText: 'x' });
    expect(await result).toBe(false);
  });

  it('reply posts the chat kind and maps the answer', async () => {
    const messages = [{ role: 'user' as const, content: 'hi' }];
    const result = api.reply(messages);
    const req = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(req.request.body).toEqual({ kind: 'chat', messages });
    req.flush({ reply: 'Hello there', offer_breathing: true });
    expect(await result).toEqual({ reply: 'Hello there', offerBreathing: true });
  });

  it('result posts the values', async () => {
    const values = { hrStart: 80, hrEnd: null, rrMean: 6 };
    const result = api.result(values);
    const req = http.expectOne('/api/chat');
    expect(req.request.body).toEqual({ kind: 'result', values });
    req.flush({ reply: 'ok 80', offer_breathing: false });
    expect(await result).toEqual({ reply: 'ok 80', offerBreathing: false });
  });

  it.each([
    ['an error status', () => ({ body: 'x', init: { status: 502, statusText: 'bad' } })],
    ['a missing reply', () => ({ body: { offer_breathing: false }, init: {} })],
    ['an empty reply', () => ({ body: { reply: '', offer_breathing: false }, init: {} })],
    ['a non-boolean offer', () => ({ body: { reply: 'x', offer_breathing: 1 }, init: {} })],
    ['a null body', () => ({ body: null, init: {} })],
  ])('maps %s to null', async (_name, build) => {
    const result = api.reply([{ role: 'user', content: 'hi' }]);
    const { body, init } = build();
    http.expectOne('/api/chat').flush(body, init);
    expect(await result).toBeNull();
  });

  it('maps a timeout to null', async () => {
    vi.useFakeTimers();
    const result = api.reply([{ role: 'user', content: 'hi' }]);
    http.expectOne('/api/chat');
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS);
    expect(await result).toBeNull();
  });

  it('is inert without an HttpClient', async () => {
    TestBed.resetTestingModule();
    const bare = TestBed.inject(ChatApi);
    expect(await bare.status()).toBe(false);
    expect(await bare.reply([{ role: 'user', content: 'hi' }])).toBeNull();
    expect(await bare.result({ hrStart: null, hrEnd: null, rrMean: null })).toBeNull();
  });
});
