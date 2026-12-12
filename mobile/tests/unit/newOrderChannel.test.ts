import { strict as assert } from 'node:assert';
import test from 'node:test';
import { NEW_ORDER_CHANNEL, ORDER_UPDATES_CHANNEL } from '../../src/features/notifications/pushRules';

test('the new-order channel is loud: max importance and a long vibration, with its own id', () => {
  assert.equal(NEW_ORDER_CHANNEL.importance, 5);
  assert.notEqual(NEW_ORDER_CHANNEL.id, ORDER_UPDATES_CHANNEL.id);
  assert.ok(NEW_ORDER_CHANNEL.vibrationPattern.length >= 5);
  assert.ok(NEW_ORDER_CHANNEL.vibrationPattern.filter((n) => n >= 500).length >= 3);
});
