import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateReferralProgress,
  formatBdt,
  isReferralQualified,
  normalizeSupabaseUrl,
  roundBdt,
  sanitizeExternalUrl,
  validatePinChange,
} from './App';

test('normalizeSupabaseUrl strips trailing /rest/v1 paths to pure origin', () => {
  assert.equal(
    normalizeSupabaseUrl('https://ikjpglxbgvmxafvkcorw.supabase.co/rest/v1/'),
    'https://ikjpglxbgvmxafvkcorw.supabase.co'
  );
  assert.equal(
    normalizeSupabaseUrl('https://ikjpglxbgvmxafvkcorw.supabase.co'),
    'https://ikjpglxbgvmxafvkcorw.supabase.co'
  );
  assert.equal(normalizeSupabaseUrl('not-a-url'), '');
});

test('roundBdt avoids floating-point drift on 0.20 increments', () => {
  const total = roundBdt(0.2 + 0.2 + 0.2);
  assert.equal(total, 0.6);
  assert.equal(formatBdt(total), '0.60');
  assert.equal(formatBdt(3), '3.00');
});

test('referral qualification requires BOTH 20 ads watched and 10 tasks completed', () => {
  assert.equal(isReferralQualified(0, 0), false);
  assert.equal(isReferralQualified(20, 9), false);
  assert.equal(isReferralQualified(19, 10), false);
  assert.equal(isReferralQualified(20, 10), true);
  assert.equal(isReferralQualified(25, 12), true);

  const progress = calculateReferralProgress(14, 7, 20, 10);
  assert.equal(progress.adsRemaining, 6);
  assert.equal(progress.tasksRemaining, 3);
  assert.equal(progress.qualified, false);
});

test('validatePinChange enforces current PIN, length, match, and uniqueness', () => {
  const wrongCurrent = validatePinChange('2026', '1111', '5588', '5588');
  assert.equal(wrongCurrent.valid, false);

  const tooShort = validatePinChange('2026', '2026', '12', '12');
  assert.equal(tooShort.valid, false);

  const mismatch = validatePinChange('2026', '2026', '5588', '5589');
  assert.equal(mismatch.valid, false);

  const unchanged = validatePinChange('2026', '2026', '2026', '2026');
  assert.equal(unchanged.valid, false);

  const ok = validatePinChange('2026', '2026', '5588', '5588');
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.sanitizedPin, '5588');
  }
});

test('sanitizeExternalUrl accepts http/https links and blocks unsafe schemes', () => {
  assert.equal(sanitizeExternalUrl('https://t.me/MoneyMarket'), 'https://t.me/MoneyMarket');
  assert.equal(sanitizeExternalUrl('t.me/MoneyMarket'), 'https://t.me/MoneyMarket');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
});
