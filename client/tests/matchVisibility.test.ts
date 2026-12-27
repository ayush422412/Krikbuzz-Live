import assert from 'node:assert/strict';
import test from 'node:test';
import { isDemoMatch } from '../src/services/matchVisibility.ts';

test('fan categories exclude reserved demo IDs and preserve ordinary matches', () => {
  assert.equal(isDemoMatch({ _id: '123', publicId: 'demo' }), true);
  assert.equal(isDemoMatch({ _id: '456', publicId: 'demo-0000000001' }), true);
  assert.equal(isDemoMatch({ _id: '789', publicId: 'india-australia' }), false);
  assert.equal(isDemoMatch({ _id: '123' }), false);
  assert.equal(isDemoMatch({ _id: 'demonstration' }), false);
});
