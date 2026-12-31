const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

test('quote and repeated invoice previews leave stock untouched', { timeout: 45000 }, async () => {
  const port = 33127;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: require('node:path').resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), GEMINI_API_KEY: '', ANTHROPIC_API_KEY: '' },
    stdio: 'ignore',
  });
  try {
    const url = 'http://127.0.0.1:' + port;
    let health;
    for (let i = 0; i < 50; i++) {
      try { health = await fetch(url + '/health').then(r => r.json()); break; } catch { await delay(100); }
    }
    assert.equal(health?.aiMode, 'mock');
    const stock = async () => (await fetch(url + '/api/stats').then(r => r.json())).allStockLevels;
    const before = await stock();
    assert.ok(before.length > 0);
    for (const [message, intent] of [
      ['Need quote for 3 CCTV cameras with installation', 'quote_request'],
      ['Generate invoice for 3 CCTV cameras with installation', 'invoice_request'],
      ['Generate invoice for 3 CCTV cameras with installation', 'invoice_request'],
    ]) {
      const result = await fetch(url + '/api/process', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, language: 'en' }),
      });
      assert.equal(result.status, 200);
      const draft = await result.json();
      assert.equal(draft.intent, intent);
      assert.ok(draft.generatedOutput.items.some(item => item.type === 'product' && item.quantity > 0));
      assert.match(draft.generatedOutput.documentHTML, /(?:INVOICE|QUOTATION) DRAFT/);
      assert.equal(draft.stockCommitted, false);
      assert.equal(draft.approvalMode, 'simulation');
      assert.deepEqual(await stock(), before);
    }
  } finally {
    child.kill();
  }
});
