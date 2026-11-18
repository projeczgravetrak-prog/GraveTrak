import test from 'node:test';
import assert from 'node:assert/strict';
import { ownOfficeAuditPage } from './officeAudit.js';

test('each office accepts its own server page, including colleagues in that office', () => {
  for (const office of ['mayor', 'planning', 'staff']) {
    const page = { office, results: [{ office, actor_id: 1 }, { office, actor_id: 2 }] };
    assert.equal(ownOfficeAuditPage(page, office), page);
  }
});

test('a stale role response, mixed rows, malformed response or citizen scope fails closed', () => {
  assert.throws(() => ownOfficeAuditPage({ office: 'mayor', results: [] }, 'planning'));
  assert.throws(() => ownOfficeAuditPage({ office: 'planning', results: [{ office: 'mayor' }] }, 'planning'));
  assert.throws(() => ownOfficeAuditPage({ office: 'planning' }, 'planning'));
  assert.throws(() => ownOfficeAuditPage({ office: 'user', results: [] }, 'user'));
});
