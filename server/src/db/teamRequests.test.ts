import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { AdminError } from './admin';
import { decideTeamRequest, listMyTeamRequests, listPendingTeamRequests, requestTeam } from './teamRequests';

let fx: TeamFixture;
let conferenceId: string;
let admin: string;

beforeAll(async () => {
  fx = await createTeamFixture();
  conferenceId = (await pool.query('SELECT conference_id FROM teams WHERE id = $1', [fx.teamId])).rows[0].conference_id;
  admin = (await fx.addUser({ role: 'admin' })).id;
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

const newCoach = async () => (await fx.addUser({ role: 'coach' })).id;
const school = () => `School ${randomUUID().slice(0, 8)}`;

describe('requestTeam', () => {
  it('records a pending request the coach and admins can see', async () => {
    const coach = await newCoach();
    const name = school();
    const r = await requestTeam(coach, { schoolName: name, city: 'Mesa', conferenceId, seasonYear: 2027 });
    expect(r.status).toBe('pending');
    expect((await listMyTeamRequests(coach)).map((x) => x.id)).toEqual([r.id]);
    expect((await listPendingTeamRequests()).find((x) => x.id === r.id)).toMatchObject({ school_name: name, requester_name: 'Test User' });
  });

  it('rejects a blank school, an unknown conference and a silly season', async () => {
    const coach = await newCoach();
    await expect(requestTeam(coach, { schoolName: ' ', conferenceId, seasonYear: 2027 })).rejects.toBeInstanceOf(AdminError);
    await expect(requestTeam(coach, { schoolName: school(), conferenceId: randomUUID(), seasonYear: 2027 })).rejects.toBeInstanceOf(AdminError);
    await expect(requestTeam(coach, { schoolName: school(), conferenceId, seasonYear: 1850 })).rejects.toBeInstanceOf(AdminError);
  });

  it('rejects a duplicate pending request', async () => {
    const coach = await newCoach();
    const name = school();
    await requestTeam(coach, { schoolName: name, conferenceId, seasonYear: 2027 });
    await expect(requestTeam(coach, { schoolName: name.toUpperCase(), conferenceId, seasonYear: 2027 })).rejects.toBeInstanceOf(AdminError);
  });
});

describe('decideTeamRequest', () => {
  it('approving creates the school, the team and the coach link, with the requester as head coach', async () => {
    const coach = await newCoach();
    const r = await requestTeam(coach, { schoolName: school(), city: 'Mesa', conferenceId, seasonYear: 2027 });
    const out = await decideTeamRequest(admin, r.id, true);
    expect(out).toMatchObject({ status: 'approved', schoolName: expect.stringMatching(/^School /) });
    expect(out).toHaveProperty('requesterEmail');
    const link = await pool.query(
      `SELECT pc.is_head_coach, t.season_year FROM program_coaches pc
       JOIN teams t ON t.program_id = pc.program_id WHERE pc.user_id = $1`, [coach]);
    expect(link.rows).toEqual([{ is_head_coach: true, season_year: 2027 }]);
    expect((await listMyTeamRequests(coach))[0].status).toBe('approved');
    expect((await listPendingTeamRequests()).some((x) => x.id === r.id)).toBe(false);
  });

  it('reuses an existing school instead of duplicating it, and does not displace its head coach', async () => {
    await fx.addCoach(await newCoach()); // a coach is already attached to this school
    const coach = await newCoach();
    const r = await requestTeam(coach, { schoolName: 'test school', conferenceId, seasonYear: 2031 });
    await decideTeamRequest(admin, r.id, true);
    const { rows } = await pool.query(
      `SELECT pc.is_head_coach FROM program_coaches pc WHERE pc.user_id = $1 AND pc.program_id = $2`, [coach, fx.programId]);
    expect(rows).toEqual([{ is_head_coach: false }]);
  });

  it('rejecting creates nothing', async () => {
    const coach = await newCoach();
    const name = school();
    const r = await requestTeam(coach, { schoolName: name, conferenceId, seasonYear: 2027 });
    expect(await decideTeamRequest(admin, r.id, false)).toMatchObject({ status: 'rejected' });
    expect((await pool.query('SELECT 1 FROM programs WHERE school_name = $1', [name])).rows).toHaveLength(0);
  });

  it('cannot decide the same request twice, or one that does not exist', async () => {
    const coach = await newCoach();
    const r = await requestTeam(coach, { schoolName: school(), conferenceId, seasonYear: 2027 });
    await decideTeamRequest(admin, r.id, false);
    expect(await decideTeamRequest(admin, r.id, true)).toBe('already_decided');
    expect(await decideTeamRequest(admin, randomUUID(), true)).toBe('not_found');
    expect(await decideTeamRequest(admin, 'nope', true)).toBe('not_found');
  });
});
