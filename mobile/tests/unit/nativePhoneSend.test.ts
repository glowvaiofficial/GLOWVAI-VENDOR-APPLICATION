import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeAuthModule, sendNativeCode, type NativeAuth, type NativeSnapshot } from '../../src/features/onboarding/nativePhoneSend';

const P = '+910000000000';
function fake(emit: (ok: (s: NativeSnapshot) => void, bad?: (e: { code?: string }) => void) => void): () => NativeAuth {
  return () => ({ verifyPhoneNumber: () => ({ on: (_e, ok, bad) => { setImmediate(() => emit(ok, bad)); return undefined; } }) });
}

test('resolves with the verification id when the SMS is sent', async () => {
  assert.equal(await sendNativeCode(fake(ok => ok({ state: 'sent', verificationId: 'vid-1' })), P), 'vid-1');
});

test('an error snapshot rejects with the Firebase code', async () => {
  await assert.rejects(sendNativeCode(fake(ok => ok({ state: 'error', error: { code: 'auth/too-many-requests' } })), P), { code: 'auth/too-many-requests' });
});

test('the error callback rejects with its code', async () => {
  await assert.rejects(sendNativeCode(fake((_ok, bad) => bad?.({ code: 'auth/invalid-phone-number' })), P), { code: 'auth/invalid-phone-number' });
});

test('a throwing module rejects instead of hanging', async () => {
  await assert.rejects(sendNativeCode(() => { throw Object.assign(new Error('x'), { code: 'auth/internal-error' }); }, P), { code: 'auth/internal-error' });
});

test('no answer times out as a network error', async () => {
  await assert.rejects(sendNativeCode(fake(() => undefined), P, 20), { code: 'auth/network-request-failed' });
});

test('nativeAuthModule is null when the native module is not available', () => {
  assert.equal(nativeAuthModule(), null);
});
