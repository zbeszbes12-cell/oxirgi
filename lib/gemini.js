'use strict';
const cfg = require('./config');
const { getSetting } = require('./db');

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
// Eng tez -> sifatli zaxira. Admin panel > Sozlamalar'dan tanlanadi.
const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-flash-lite-latest',
];

function resolveModel() {
  const m = getSetting('gemini_model');
  if (GEMINI_MODELS.includes(m)) return m;
  if (GEMINI_MODELS.includes(cfg.gemini.model)) return cfg.gemini.model;
  return GEMINI_MODELS[0];
}

function wantsThinking(model) {
  return !/lite/i.test(model);
}

async function callOnce(model, { system, contents, json, timeoutMs, maxTokens, search, onMeta, temperature }, thinking) {
  const { apiKey } = cfg.gemini;
  const body = {
    systemInstruction: { parts: [{ text: String(system || '') }] },
    contents,
    ...(search ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: {
      temperature: temperature != null ? temperature : (json ? 0.15 : 0.7),
      topP: 0.95,
      topK: 40,
      maxOutputTokens: maxTokens,
      ...(thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  let r;
  try {
    r = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e && e.name === 'TimeoutError') throw Object.assign(new Error('gemini_timeout'), { status: 408 });
    throw Object.assign(new Error('gemini_network'), { status: 0 });
  }
  let data;
  try { data = await r.json(); } catch { data = null; }
  if (!r.ok) {
    const detail = data && data.error && data.error.message ? data.error.message.slice(0, 300) : '';
    const err = new Error(`gemini_http_${r.status}${detail ? ': ' + detail : ''}`);
    err.status = r.status; err.detail = detail;
    throw err;
  }
  if (!data) throw Object.assign(new Error('gemini_bad_response'), { status: 502 });
  if (data.promptFeedback && data.promptFeedback.blockReason) {
    throw Object.assign(new Error('gemini_blocked'), { status: 403, detail: data.promptFeedback.blockReason });
  }
  const candidate = data.candidates && data.candidates[0];
  if (onMeta && candidate && candidate.groundingMetadata) {
    try { onMeta(candidate.groundingMetadata); } catch { /* */ }
  }
  const parts = candidate && candidate.content && candidate.content.parts;
  const text = Array.isArray(parts)
    ? parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim()
    : '';
  if (!text) throw Object.assign(new Error('gemini_empty'), { status: 502 });
  return text.slice(0, 12000);
}

async function askGemini({
  system, messages, images = [], json = false,
  timeoutMs = 35_000, maxTokens = 4096, search = false, onMeta, fast = false, temperature,
}) {
  const { apiKey } = cfg.gemini;
  if (!apiKey) throw new Error('gemini_not_configured');
  if (!Array.isArray(messages) || !messages.length) throw new Error('gemini_no_messages');

  const contents = messages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] }));
  if (!contents.length) throw new Error('gemini_no_messages');
  for (const im of images) {
    if (im && im.data && im.mime) {
      contents[contents.length - 1].parts.push({ inlineData: { mimeType: im.mime, data: im.data } });
    }
  }
  const opts = { system, contents, json: json && !search, timeoutMs, maxTokens, search, onMeta, temperature };

  const first = resolveModel();
  const order = fast
    ? [first]
    : [first, ...GEMINI_MODELS.filter((m) => m !== first)].slice(0, 4);
  let firstErr = null;

  for (const model of order) {
    const attempts = wantsThinking(model) ? [true, false] : [false];
    let retryEmpty = false;
    for (const thinking of attempts) {
      try {
        const o = retryEmpty ? { ...opts, maxTokens: Math.max(maxTokens, 4096) } : opts;
        return await callOnce(model, o, thinking);
      } catch (e) {
        if (!firstErr) firstErr = e;
        if (e.message === 'gemini_empty') retryEmpty = true;
        const retrySame = e.message === 'gemini_empty' || e.status === 400;
        if (retrySame && thinking !== attempts[attempts.length - 1]) continue;
        if (e.status === 401 || e.status === 403 || e.message === 'gemini_not_configured') throw firstErr;
        break;
      }
    }
  }
  throw firstErr;
}

module.exports = { askGemini, GEMINI_MODELS, resolveModel };
