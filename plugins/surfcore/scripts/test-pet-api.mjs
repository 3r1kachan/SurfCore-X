// Retired desktop-pet API contract: callers receive a visible, structured 410.
import assert from 'node:assert/strict';
import { createRemovedPetApi, PET_REMOVED } from '../lib/pet-removed.js';

const api = createRemovedPetApi();
const response = {
  statusCode: 0,
  headers: {},
  body: '',
  setHeader(name, value) { this.headers[name] = value; },
  end(body) { this.body = String(body ?? ''); },
};

assert.equal(api.prefix, '/dsh-surfcore/pet-api');
await api.handle({ method: 'GET' }, response);
assert.equal(response.statusCode, 410);
assert.match(response.headers['Content-Type'], /application\/json/i);
assert.deepEqual(JSON.parse(response.body), PET_REMOVED);
assert.equal(PET_REMOVED.ok, false);
assert.equal(PET_REMOVED.code, 'pet.removed');
assert.ok(PET_REMOVED.error);
assert.ok(PET_REMOVED.hint);
assert.equal(api.writeHostFile(), undefined);

console.log('pet-api removal contract tests OK');
