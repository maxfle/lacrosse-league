import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { pool } from '../db/pool';
import { signToken } from '../utils/jwt';
import { createTeamFixture, TeamFixture } from '../test/fixtures';

// Which roles may call which URL. The rules behind each route are tested in db/*.test.ts;
// this checks the routes are actually wired to them.
type Role = 'super_admin' | 'admin' | 'coach' | 'player';
const ALL: Role[] = ['super_admin', 'admin', 'coach', 'player'];
const STAFF: Role[] = ['super_admin', 'admin', 'coach'];
const ADMINS: Role[] = ['super_admin', 'admin'];
const ID = '00000000-0000-0000-0000-000000000000';

type Method = 'get' | 'post' | 'patch' | 'delete';
// [method, path, roles that may call it, whether an unapproved coach is refused]
const PROTECTED: [Method, string, Role[], boolean][] = [
  ['get', '/api/admin/pending-coaches', ADMINS, false],
  ['post', '/api/admin/approve-coach', ADMINS, false],
  ['get', '/api/admin/team-requests', ADMINS, false],
  ['post', `/api/admin/team-requests/${ID}`, ADMINS, false],
  ['post', '/api/admin/recruiting-period', ADMINS, false],
  ['get', '/api/admin/programs', ADMINS, false],
  ['get', '/api/admin/users', ['super_admin'], false],
  ['post', '/api/admin/promote', ['super_admin'], false],
  ['post', '/api/leagues', ['super_admin'], false],
  ['post', `/api/leagues/${ID}/conferences`, ADMINS, false],
  ['post', '/api/teams', ADMINS, false],
  ['get', '/api/teams/mine', STAFF, true],
  ['get', `/api/teams/${ID}/managed-roster`, STAFF, true],
  ['delete', `/api/teams/${ID}/roster/${ID}`, STAFF, true],
  ['post', '/api/teams/requests', ['coach'], true],
  ['get', '/api/teams/requests/mine', ['coach'], false],
  ['post', '/api/games', STAFF, true],
  ['get', `/api/games/${ID}/team-stats/${ID}`, STAFF, true],
  ['post', `/api/games/${ID}/stats`, STAFF, true],
  ['patch', `/api/players/${ID}`, STAFF, true],
  ['patch', `/api/players/${ID}/email-approval`, STAFF, true],
  ['patch', `/api/players/${ID}/email-visibility`, ['player'], false],
  ['post', '/api/players/csv-upload', STAFF, true],
  ['get', '/api/players/csv-template', STAFF, false],
  ['post', '/api/articles', ADMINS, false],
  ['get', '/api/articles/manage/list', STAFF, false],
  ['post', '/api/recruitment', ['player'], false],
  ['post', `/api/recruitment/${ID}/highlight-links`, ['player'], false],
  ['post', `/api/recruitment/${ID}/request-public`, ['player'], false],
  ['patch', `/api/recruitment/${ID}/visibility`, STAFF, true],
  // Any signed-in user:
  ['get', '/api/players/me', ALL, false],
  ['get', '/api/auth/me', ALL, false],
  ['patch', `/api/articles/${ID}`, ALL, false],
  ['post', `/api/articles/${ID}/published`, ALL, false],
  ['delete', `/api/articles/${ID}`, ALL, false],
];

const PUBLIC: [Method, string][] = [
  ['get', '/api/health'],
  ['get', '/api/leagues'],
  ['get', '/api/teams'],
  ['get', '/api/standings/seasons'],
  ['get', '/api/articles'],
];

let fx: TeamFixture;
const tokens = {} as Record<Role | 'pendingCoach', string>;

beforeAll(async () => {
  fx = await createTeamFixture();
  for (const role of ALL) {
    const user = await fx.addUser({ role });
    await pool.query('UPDATE users SET is_approved = true WHERE id = $1', [user.id]);
    tokens[role] = signToken(user.id);
  }
  const pending = await fx.addUser({ role: 'coach' });
  await pool.query('UPDATE users SET is_approved = false WHERE id = $1', [pending.id]);
  tokens.pendingCoach = signToken(pending.id);
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

const call = (method: Method, path: string, token?: string) => {
  const req = request(app)[method](path);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

describe('protected routes', () => {
  it.each(PROTECTED)('%s %s refuses visitors who are not signed in', async (method, path) => {
    const res = await call(method, path);
    expect(res.status).toBe(401);
  });

  it.each(PROTECTED)('%s %s refuses a token for a user that does not exist', async (method, path) => {
    const res = await call(method, path, signToken(ID));
    expect(res.status).toBe(401);
  });

  for (const role of ALL) {
    it.each(PROTECTED)(`%s %s as ${role}`, async (method, path, allowed) => {
      const res = await call(method, path, tokens[role]);
      if (allowed.includes(role)) {
        expect(res.body.error, 'should pass the role check').not.toBe('Forbidden');
        expect(res.status).not.toBe(401);
      } else {
        expect(res.status).toBe(403);
        expect(res.body.error).toBe('Forbidden');
      }
    });
  }

  it.each(PROTECTED.filter(([, , , needsApproval]) => needsApproval))(
    '%s %s waits for an admin to approve a new coach',
    async (method, path) => {
      const res = await call(method, path, tokens.pendingCoach);
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Account pending admin approval');
    }
  );
});

describe('public routes', () => {
  it.each(PUBLIC)('%s %s needs no sign-in', async (method, path) => {
    const res = await call(method, path);
    expect(res.status).toBe(200);
  });

  it('keeps a private recruiting profile from visitors who are not signed in', async () => {
    const res = await call('get', `/api/recruitment/${ID}`);
    expect([403, 404]).toContain(res.status);
  });
});
