'use strict';
const cfg = require('./config');
const { getSetting } = require('./db');

// OPENAI_BASE_URL bilan boshqa OpenAI-mos provayderga (masalan OpenRouter) o'tish mumkin.
const ENDPOINT = `${cfg.openai.baseUrl}/chat/completions`;
// ChatGPT eng tez versiyasi (gpt-4o-mini) + sifatli zaxira (gpt-4o).
// Admin panel > Sozlamalar'dan tanlanadi.
const OPENAI_MODELS = [
  'gpt-4o-mini',
  'gpt-4o',
];
// Boshqa provayder (OpenRouter) bo'lsa: admin ro'yxatida o'sha provayderning modellari ko'rinadi (aks holda
// sozlamani saqlash OpenAI model nomini yuborib, ulanishni buzardi).
const DEFAULT_BASE = 'https://api.openai.com/v1';
const IS_OPENROUTER = /openrouter\.ai/i.test(cfg.openai.baseUrl);
if (cfg.openai.baseUrl !== DEFAULT_BASE) {
  OPENAI_MODELS.length = 0;
  for (const m of [cfg.openai.model, 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']) if (m && !OPENAI_MODELS.includes(m)) OPENAI_MODELS.push(m);
}

function resolveModel() {
  const m = getSetting('openai_model');
  if (OPENAI_MODELS.includes(m)) return m;
  // .env da OPENAI_MODEL aniq berilgan bo'lsa (masalan tekin openai/gpt-oss-120b:free), shuni ishlatamiz.
  if (cfg.openai.modelFromEnv && cfg.openai.model) return cfg.openai.model;
  if (OPENAI_MODELS.includes(cfg.openai.model)) return cfg.openai.model;
  return OPENAI_MODELS[0];
}

function messageContent(m, images) {
  const parts = [{ type: 'text', text: String(m.text || '') }];
  if (images && images.length) {
    for (const im of images) {
      if (im && im.data && im.mime) {
        parts.push({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.data}` } });
      }
    }
  }
  return parts.length === 1 ? parts[0].text : parts;
}

async function callOnce(model, { system, messages, json, timeoutMs, maxTokens, temperature }) {
  const { apiKey } = cfg.openai;
  const body = {
    model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: messageContent(m, m.images) })),
    ],
    max_tokens: maxTokens,
    temperature: temperature != null ? temperature : (json ? 0.15 : 0.7),
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    // Tezlik (OpenRouter + gpt-oss): fikrlash kam, eng tez provayder tanlanadi.
    ...(IS_OPENROUTER ? { reasoning: { effort: 'low' }, provider: { sort: 'throughput' } } : {}),
  };
  let r;
  try {
    r = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}`, ...(IS_OPENROUTER ? { 'X-Title': 'Texnoqurilma' } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e && e.name === 'TimeoutError') throw Object.assign(new Error('openai_timeout'), { status: 408 });
    throw Object.assign(new Error('openai_network'), { status: 0 });
  }
  let data;
  try { data = await r.json(); } catch { data = null; }
  if (!r.ok) {
    const detail = data && data.error && data.error.message ? data.error.message.slice(0, 300) : '';
    const err = new Error(`openai_http_${r.status}${detail ? ': ' + detail : ''}`);
    err.status = r.status; err.detail = detail;
    throw err;
  }
  if (!data || !data.choices || !data.choices[0]) throw Object.assign(new Error('openai_bad_response'), { status: 502 });
  const text = data.choices[0].message && data.choices[0].message.content ? String(data.choices[0].message.content) : '';
  if (!text.trim()) throw Object.assign(new Error('openai_empty'), { status: 502 });
  return text.trim();
}

async function askOpenai({
  system, messages, images = [], json = false,
  timeoutMs = 35_000, maxTokens = 4096, fast = false, temperature,
}) {
  const { apiKey } = cfg.openai;
  if (!apiKey) throw new Error('openai_not_configured');
  if (!Array.isArray(messages) || !messages.length) throw new Error('openai_no_messages');

  const filtered = messages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => {
      const imgs = images && images.length ? [{ mime: images[0].mime, data: images[0].data }] : [];
      return { role: m.role === 'assistant' ? 'assistant' : 'user', text: m.text, images: imgs };
    });
  if (!filtered.length) throw new Error('openai_no_messages');

  const opts = { system, messages: filtered, json, timeoutMs, maxTokens, temperature };
  const first = resolveModel();
  const order = fast ? [first] : [first, ...OPENAI_MODELS.filter((m) => m !== first)].slice(0, 4);
  let firstErr = null;

  for (const model of order) {
    try {
      return await callOnce(model, opts);
    } catch (e) {
      if (!firstErr) firstErr = e;
      if (e.status === 401 || e.status === 403 || e.message === 'openai_not_configured') throw firstErr;
      break;
    }
  }
  throw firstErr;
}

module.exports = { askOpenai, OPENAI_MODELS, resolveModel };