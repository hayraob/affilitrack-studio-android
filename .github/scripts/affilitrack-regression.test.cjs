'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const htmlPath = path.join(__dirname, '..', '..', 'AffiliTrack Studio — Affiliate Analytics & Intelligence.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Compile every inline script before starting any Android packaging step.
const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)];
assert.ok(inlineScripts.length >= 2, 'Expected the inline app scripts to be present');
for (const [index, match] of inlineScripts.entries()) {
  new vm.Script(match[1], { filename: 'inline-script-' + (index + 1) + '.js' });
}

// Evaluate only the pure financial helpers; no DOM or browser APIs are required.
const helperStart = html.indexOf('function normalizeStatus(raw) {');
const helperEnd = html.indexOf('// --- V1.3:', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'Could not locate the financial helper section');
const helperSource = html.slice(helperStart, helperEnd);
const sandbox = {};
vm.runInNewContext(
  helperSource + '\nglobalThis.__rules = { normalizeStatus, isPotentialStatus, getPotentialCommission, getExactRowFingerprint };',
  sandbox
);
const rules = sandbox.__rules;

test('status classifier recognizes invalid, frozen, payable, and unknown states safely', () => {
  const cases = [
    ['Disqualified', 'INELIGIBLE'],
    ['Tidak memenuhi syarat', 'INELIGIBLE'],
    ['Belum memenuhi syarat', 'INELIGIBLE'],
    ['Cancelled', 'INELIGIBLE'],
    ['Canceled', 'INELIGIBLE'],
    ['Cancellation', 'INELIGIBLE'],
    ['not-eligible', 'INELIGIBLE'],
    ['Dibatalkan', 'INELIGIBLE'],
    ['Refunded', 'INELIGIBLE'],
    ['Paid but cancelled', 'INELIGIBLE'],
    ['Frozen', 'FROZEN'],
    ['Dibekukan', 'FROZEN'],
    ['Paid but frozen', 'FROZEN'],
    ['Sudah dibayar', 'PAID'],
    ['Settled', 'PAID'],
    ['Completed', 'PAID'],
    ['Processing', 'PROCESSING'],
    ['Pending', 'PROCESSING'],
    ['Belum dibayar', 'UNPAID'],
    ['Belum lunas', 'UNPAID'],
    ['Tidak dibayar', 'UNPAID'],
    ['Not paid', 'UNPAID'],
    ['Not settled', 'UNPAID'],
    ['Pending payment', 'UNPAID'],
    ['Awaiting payment', 'UNPAID'],
    ['', 'UNKNOWN'],
    ['Status baru dari platform', 'UNKNOWN']
  ];
  for (const [raw, expected] of cases) {
    assert.equal(rules.normalizeStatus(raw), expected, 'raw status: ' + JSON.stringify(raw));
  }
});

test('only paid, processing, and unpaid statuses enter valid commission totals', () => {
  const keys = ['PAID', 'PROCESSING', 'UNPAID', 'INELIGIBLE', 'FROZEN', 'UNKNOWN'];
  const expected = [true, true, true, false, false, false];
  keys.forEach((key, index) => assert.equal(rules.isPotentialStatus(key), expected[index], key));

  assert.equal(rules.getPotentialCommission({ statusKey: 'PAID', finalEarned: 1250, estComm: 9000 }), 1250);
  assert.equal(rules.getPotentialCommission({ statusKey: 'PROCESSING', finalEarned: 0, estComm: 900 }), 900);
  assert.equal(rules.getPotentialCommission({ statusKey: 'UNPAID', finalEarned: 0, estComm: 450 }), 450);
  for (const key of ['INELIGIBLE', 'FROZEN', 'UNKNOWN']) {
    assert.equal(rules.getPotentialCommission({ statusKey: key, finalEarned: 0, estComm: 999999 }), 0, key);
  }
});

test('exact row fingerprint keeps materially different rows and removes formatting-only noise', () => {
  const base = ['ORDER-1', 'SKU-1', 'Processing', 1000, 25];
  assert.equal(rules.getExactRowFingerprint(base), rules.getExactRowFingerprint(['ORDER-1', 'SKU-1', 'Processing', 1000, 25, '', '  ']));
  assert.notEqual(rules.getExactRowFingerprint(base), rules.getExactRowFingerprint(['ORDER-1', 'SKU-1', 'Frozen', 1000, 25]));
  assert.notEqual(rules.getExactRowFingerprint(base), rules.getExactRowFingerprint(['ORDER-1', 'SKU-1', 'Processing', 1500, 25]));
});

test('the HTML inline JavaScript parses without syntax errors', () => {
  assert.ok(inlineScripts.length >= 2);
});
