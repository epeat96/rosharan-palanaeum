import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
import pg from 'pg';

test('live Astro endpoint authenticates dummy JWTs and persists concurrent confirmations', { skip: process.env.PAYOUT_HTTP_TEST !== '1' }, async () => {
  const pool = new pg.Pool({ connectionString: 'postgresql://postgres:payout_fixture_dummy@127.0.0.1:55406/payout_fixture' });
  const name = `http-payout-fixture-${Date.now()}`;
  const auth = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
  const token = async (actor: any) => new SignJWT(actor).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode('payout-fixture-dummy-secret'));
  const request = async (body: any, actor: any = auth) => fetch('http://localhost:4506/api/war/payouts', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Cookie: `rosharan_jwt=${await token(actor)}` } : {}) }, body: JSON.stringify(body) });
  try {
    await pool.query('CREATE TABLE IF NOT EXISTS reports (name text NOT NULL, faction_id bigint NOT NULL, data jsonb, PRIMARY KEY (name, faction_id))');
    const data = { meta: { ourFactionId: 55523 }, attacks: { members: [1, 2].map(attackerId => ({ attackerId, member: `Member ${attackerId}`, effectiveShares: 1 })) }, other: 'preserved' };
    await pool.query('INSERT INTO reports (name, faction_id, data) VALUES ($1, $2, $3)', [name, 55523, JSON.stringify(data)]);
    const body = { name, action: 'accept', budget: 11, remainder: 1, distribution: [1, 2].map(memberId => ({ memberId, amount: 5, shares: 1, enabled: true })) };
    assert.equal((await request(body, null)).status, 401);
    assert.equal((await request(body, { ...auth, position: 'Member' })).status, 403);
    assert.equal((await request(body, { ...auth, factionId: 999 })).status, 403);
    assert.equal((await request({ ...body, name: `${name}-missing` })).status, 404);
    assert.equal((await request({ ...body, budget: -1 })).status, 400);
    const accepted = await request(body); assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).payout.acceptedById, 99);
    assert.equal((await request(body)).status, 409);
    const confirms = await Promise.all([1, 2].map(memberId => request({ name, action: 'confirm', memberId, expectedRevision: 0 })));
    assert.deepEqual(confirms.map(r => r.status), [200, 200]);
    assert.equal((await request({ name, action: 'confirm', memberId: 1, expectedRevision: 0 })).status, 409);
    const saved = (await pool.query('SELECT data FROM reports WHERE name = $1', [name])).rows[0].data;
    assert.deepEqual(saved.payout.distribution.map((r: any) => r.paid), [true, true]);
    assert.equal(saved.other, 'preserved');
  } finally { await pool.query('DELETE FROM reports WHERE name = $1', [name]); await pool.end(); }
});
