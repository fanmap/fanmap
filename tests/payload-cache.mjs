import test from 'node:test';
import assert from 'node:assert/strict';
import { createPayloadReader } from '../supabase/functions/fanmap-access/payload-cache.mjs';

test('the directory is read once and reused while its stamp is unchanged', async () => {
  const db = {calls: {stamp: 0, payload: 0}};
  const io = {row: {stamp: '2026-12-09T04:08:03Z', payload: {teams: {arkansas: {}}}}};
  const read = createPayloadReader({
    async readStamp() { db.calls.stamp++; return io.row?.stamp ?? null; },
    async readPayload() { db.calls.payload++; return io.row ? {payload: io.row.payload, stamp: io.row.stamp} : null; },
    decorate: payload => ({...payload, giveImages: {}}),
  });
  const first = await read(), second = await read(), third = await read();
  assert.deepEqual(first, {teams: {arkansas: {}}, giveImages: {}});
  assert.equal(second, first);
  assert.equal(third, first);
  assert.deepEqual(db.calls, {stamp: 3, payload: 1});

  io.row = {stamp: '2026-12-10T00:00:00Z', payload: {teams: {arkansas: {}, texas: {}}}};
  const fresh = await read();
  assert.deepEqual(Object.keys(fresh.teams), ['arkansas', 'texas']);
  assert.equal(await read(), fresh);
  assert.deepEqual(db.calls, {stamp: 5, payload: 2});
});

test('a missing directory returns null and is not remembered', async () => {
  const io = {row: null}; let payloadReads = 0;
  const read = createPayloadReader({
    async readStamp() { return io.row?.stamp ?? null; },
    async readPayload() { payloadReads++; return io.row ? {payload: io.row.payload, stamp: io.row.stamp} : null; },
  });
  assert.equal(await read(), null);
  io.row = {stamp: 'a', payload: {teams: {}}};
  assert.deepEqual(await read(), {teams: {}});
  io.row = null;
  assert.equal(await read(), null);
  io.row = {stamp: 'a', payload: {teams: {x: 1}}};
  assert.deepEqual(await read(), {teams: {x: 1}});
  assert.equal(payloadReads, 2);
});

test('an import that lands between the two reads is cached under its own stamp', async () => {
  let stampReads = 0, payloadReads = 0;
  const read = createPayloadReader({
    async readStamp() { stampReads++; return stampReads === 1 ? 'old' : 'new'; },
    async readPayload() { payloadReads++; return {payload: {teams: {version: 'new'}}, stamp: 'new'}; },
  });
  assert.equal((await read()).teams.version, 'new');
  assert.equal((await read()).teams.version, 'new');
  assert.equal(payloadReads, 1);
});

test('a database error is passed on and the next request tries again', async () => {
  let fail = true, payloadReads = 0;
  const read = createPayloadReader({
    async readStamp() { if (fail) throw new Error('database unavailable'); return 's'; },
    async readPayload() { payloadReads++; return {payload: {teams: {}}, stamp: 's'}; },
  });
  await assert.rejects(read(), /database unavailable/);
  fail = false;
  assert.deepEqual(await read(), {teams: {}});
  assert.equal(payloadReads, 1);
});
