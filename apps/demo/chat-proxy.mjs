// Server side of the live chat of the presentation mode. The OpenRouter key exists only in this process.
export const MODEL = 'meta-llama/llama-4-maverick';
export const UPSTREAM_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGES = 16;
const MAX_CONTENT_CHARS = 500;
const MAX_REPLY_WORDS = 60;
const UPSTREAM_TIMEOUT_MS = 8000;

export const CRISIS_REPLY =
  "I'm really glad you told me. You deserve support right now. Please reach out to a local crisis line or someone you trust.";

const LOOPBACK_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;

const CRISIS_TERMS = /kill myself|suicid|end my life|self[- ]?harm|hurt myself|want to die|cut myself/i;

export const SYSTEM_PROMPT = `You are a warm, casual companion in a student wellbeing app. Talk like a close friend who truly gets it.
- Replies under 25 words. Never start two replies the same way.
- Ask one open question that invites the person to say more. No interrogation.
- Validate the feeling, not decisions. No therapy jargon. Never say "it's totally normal", "that sounds really hard", "thank you for sharing".
- Never diagnose, never promise improvement or cure, never call this therapy.
- When the person describes body tension, racing thoughts, poor sleep or stress, gently offer a short breathing pause. Never push it.
Output only JSON: {"reply": string, "offer_breathing": boolean}.
Set offer_breathing true only in the reply that offers the pause. That reply should lead into it without repeating "slow down".`;

const RESULT_USER_LINE = 'I just finished the breathing pause.';

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) tooBig = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(tooBig ? null : Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => {
      resolve(null);
    });
  });
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validMessages(messages) {
  return (
    Array.isArray(messages) &&
    messages.length >= 1 &&
    messages.length <= MAX_MESSAGES &&
    messages.every(
      (m) =>
        isPlainObject(m) &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.length >= 1 &&
        m.content.length <= MAX_CONTENT_CHARS,
    )
  );
}

function numberOrNull(value) {
  if (value === undefined || value === null) return null;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseValues(values) {
  if (values === undefined || values === null) return { hrStart: null, hrEnd: null, rrMean: null };
  if (!isPlainObject(values)) return null;
  const parsed = {
    hrStart: numberOrNull(values.hrStart),
    hrEnd: numberOrNull(values.hrEnd),
    rrMean: numberOrNull(values.rrMean),
  };
  return Object.values(parsed).includes(undefined) ? null : parsed;
}

export function resultPrompt({ hrStart, hrEnd, rrMean }) {
  const parts = [];
  if (hrStart !== null) parts.push(`${String(Math.round(hrStart))} bpm at start`);
  if (hrEnd !== null) parts.push(`${String(Math.round(hrEnd))} bpm at end`);
  if (rrMean !== null) parts.push(`average breathing ${rrMean.toFixed(1)} breaths/min`);
  const measured = parts.length === 0 ? 'none' : parts.join(', ');
  return `The person just finished a 2-minute guided breathing pause. Measured values: ${measured}. Comment in under 30 words using only these numbers, without interpreting them medically. If no values are given, say no stable reading was captured and ask how they feel. JSON {"reply": string, "offer_breathing": false}.`;
}

function withoutEarlierCrisis(messages) {
  const kept = [];
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    const isLast = i === messages.length - 1;
    if (!isLast && m.role === 'user' && CRISIS_TERMS.test(m.content)) {
      const next = messages[i + 1];
      if (next?.role === 'assistant' && next.content === CRISIS_REPLY) i += 1;
      continue;
    }
    kept.push(m);
  }
  return kept;
}

function parseModelReply(content) {
  if (typeof content !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  const { reply, offer_breathing: offer } = parsed;
  if (typeof reply !== 'string' || reply.trim() === '' || typeof offer !== 'boolean') return null;
  if (reply.trim().split(/\s+/).length > MAX_REPLY_WORDS) return null;
  return { reply: reply.trim(), offer_breathing: offer };
}

export function createChatHandler(options = {}) {
  const apiKey = 'apiKey' in options ? options.apiKey : process.env.OPENROUTER_API_KEY;
  const fetch = options.fetch ?? globalThis.fetch;
  const key = typeof apiKey === 'string' && apiKey !== '' ? apiKey : null;

  async function callModel(messages) {
    try {
      const upstream = await fetch(UPSTREAM_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          provider: { only: ['parasail'], zdr: true, data_collection: 'deny' },
          temperature: 0.75,
          max_tokens: 200,
          stream: false,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (!upstream.ok) return null;
      const data = await upstream.json();
      return parseModelReply(data?.choices?.[0]?.message?.content);
    } catch {
      return null;
    }
  }

  return async function handle(req, res) {
    if (req.method === 'GET') {
      json(res, 200, { live: key !== null });
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'GET, POST', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !LOOPBACK_ORIGIN.test(origin)) {
      json(res, 403, { error: 'Forbidden origin' });
      return;
    }
    if (!/^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
      json(res, 415, { error: 'Send application/json' });
      return;
    }
    const raw = await readBody(req);
    let body;
    try {
      body = raw === null ? null : JSON.parse(raw);
    } catch {
      body = null;
    }
    if (!isPlainObject(body)) {
      json(res, 400, { error: 'Invalid request' });
      return;
    }

    let messages;
    let forceNoOffer = false;
    if (body.kind === 'chat') {
      if (!validMessages(body.messages)) {
        json(res, 400, { error: 'Invalid messages' });
        return;
      }
      const latestUser = body.messages.findLast((m) => m.role === 'user');
      if (latestUser !== undefined && CRISIS_TERMS.test(latestUser.content)) {
        json(res, 200, { reply: CRISIS_REPLY, offer_breathing: false });
        return;
      }
      messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...withoutEarlierCrisis(body.messages)];
    } else if (body.kind === 'result') {
      const values = parseValues(body.values);
      if (values === null) {
        json(res, 400, { error: 'Invalid values' });
        return;
      }
      forceNoOffer = true;
      messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'system', content: resultPrompt(values) },
        { role: 'user', content: RESULT_USER_LINE },
      ];
    } else {
      json(res, 400, { error: 'Invalid kind' });
      return;
    }

    if (key === null) {
      json(res, 503, { error: 'Live replies are not configured' });
      return;
    }
    const reply = await callModel(messages);
    if (reply === null) {
      json(res, 502, { error: 'The model did not answer' });
      return;
    }
    json(res, 200, forceNoOffer ? { reply: reply.reply, offer_breathing: false } : reply);
  };
}
