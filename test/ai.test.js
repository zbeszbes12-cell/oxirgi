'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-ai-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'ai.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '0',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', BASE_URL: 'http://localhost',
});
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSystemPrompt, splitText, start } = require('../lib/telegram-ai');

test('AI javobini Telegram limitiga bo\'laklaydi', () => {
  const text = Array.from({ length: 500 }, (_, i) => `qator-${i}`).join('\n');
  const parts = splitText(text, 500);
  assert.ok(parts.length > 1);
  for (const p of parts) {
    assert.ok(p.length <= 500);
    assert.ok(p.length > 0);
  }
  assert.equal(parts.join('\n').replace(/\n+/g, '\n'), text.replace(/\n+/g, '\n'));
  assert.deepEqual(splitText('  qisqa javob  '), ['qisqa javob']);
  assert.deepEqual(splitText(''), []);
});

test('AI tizim ko\'rsatmasi do\'kon ma\'lumotlarini oladi va maxfiy kalitni oshkor qilmaydi', () => {
  const p = buildSystemPrompt();
  assert.ok(p.includes('Texnoqurilma'));
  assert.ok(p.includes('OPENAI_API_KEY') === false);
  assert.ok(p.includes('Admin parollari'));
  assert.ok(p.includes('Kelganda to\'lash'));
});

test('OpenAI javobini xavfsiz ajratadi', async () => {
  const cfg = require('../lib/config');
  const { askOpenai } = require('../lib/openai');
  const oldKey = cfg.openai.apiKey;
  const oldFetch = global.fetch;
  cfg.openai.apiKey = 'test-key';
  let seen = null;
  global.fetch = async (url, opts) => {
    seen = { url: String(url), body: JSON.parse(opts.body), auth: opts.headers.Authorization };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Salom, yordam beraman.' } }] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const answer = await askOpenai({ system: 'tizim', messages: [{ role: 'user', text: 'Salom' }] });
    assert.equal(answer, 'Salom, yordam beraman.');
    assert.equal(seen.url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(seen.body.model, 'gpt-4o-mini');
    assert.equal(seen.auth, 'Bearer test-key');
    assert.equal(seen.body.messages[0].role, 'system');
    assert.equal(seen.body.messages[1].role, 'user');
    assert.equal(seen.body.messages[1].content, 'Salom');
  } finally {
    cfg.openai.apiKey = oldKey;
    global.fetch = oldFetch;
  }
});

test('OpenAI kaliti bo\'lmasa bot polling ishga tushmaydi', () => {
  assert.equal(start(), null);
});

test('chek AI: summa mos kelmasa ogohlantiradi, kalit yo\'q bo\'lsa jim turadi', async () => {
  const cfg = require('../lib/config');
  const { checkReceipt, noteFor } = require('../lib/receipt-ai');
  const file = path.join(tmp, 'c.png');
  fs.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
  assert.equal((await checkReceipt(file, { number: 'TQ-111111', total: 100000 })).status, 'off');
  const oldKey = cfg.openai.apiKey; const oldFetch = global.fetch;
  cfg.openai.apiKey = 'k';
  let sent;
  const reply = (o) => async (url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(o) } }] }) }; };
  try {
    global.fetch = reply({ is_receipt: true, amount: 90000, success: true, note: '' });
    const bad = await checkReceipt(file, { number: 'TQ-111111', total: 100000 });
    assert.equal(bad.status, 'reject');
    assert.ok(sent.messages.at(-1).content.some((p) => p.type === 'image_url' && p.image_url.url.startsWith('data:image/png;base64,')));
    assert.deepEqual(sent.response_format, { type: 'json_object' });
    assert.ok(noteFor('TQ-111111').includes('🤖'));
    global.fetch = reply({ is_receipt: true, amount: 100000, success: true, note: '' });
    assert.equal((await checkReceipt(file, { number: 'TQ-222222', total: 100000 })).status, 'ok');
    global.fetch = async () => { throw new Error('boom'); };
    assert.equal((await checkReceipt(file, { number: 'TQ-333333', total: 1 })).status, 'error');
  } finally { cfg.openai.apiKey = oldKey; global.fetch = oldFetch; }
});

test('AI standart holatda hamma chatda ruxsat etilgan', () => {
  assert.deepEqual(require('../lib/config').telegram.aiChatIds, ['*']);
});

test('OpenAI chidamliligi: tanlangan model ishlatiladi, bo\'sh javob va xatolar aniq xabar beradi, kalit xatosida bitta urinish', async () => {
  const cfg = require('../lib/config'); const { askOpenai } = require('../lib/openai');
  const oldKey = cfg.openai.apiKey, oldFetch = global.fetch; cfg.openai.apiKey = 'k';
  const ok = (t) => new Response(JSON.stringify({ choices: [{ message: { content: t } }] }), { status: 200 });
  const err = (st, m) => new Response(JSON.stringify({ error: { message: m } }), { status: st });
  const calls = [];
  const run = async (handler) => { calls.length = 0; global.fetch = async (u, o) => { const b = JSON.parse(o.body); calls.push({ model: b.model }); return handler(calls.at(-1)); }; return askOpenai({ system: 's', messages: [{ role: 'user', text: 'x' }] }); };
  try {
    const { setSetting } = require('../lib/db');
    setSetting('openai_model', 'gpt-4o');
    assert.equal(await run(() => ok('A')), 'A');
    assert.equal(calls[0].model, 'gpt-4o');
    setSetting('openai_model', 'gpt-4o-mini');
    assert.equal(await run(() => ok('B')), 'B');
    assert.equal(calls[0].model, 'gpt-4o-mini');
    await assert.rejects(() => run(() => ok('   ')), /openai_empty/);
    await assert.rejects(() => run(() => err(429, 'rate limit')), (e) => e.status === 429 && /openai_http_429/.test(e.message));
    await assert.rejects(() => run(() => err(401, 'Incorrect API key')), /openai_http_401/);
    assert.equal(calls.length, 1);
    cfg.openai.apiKey = '';
    await assert.rejects(() => askOpenai({ system: 's', messages: [{ role: 'user', text: 'x' }] }), /openai_not_configured/);
  } finally { cfg.openai.apiKey = oldKey; global.fetch = oldFetch; }
});
