import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { Actor, canManagePlayer, canManageTeam, getManageableTeams, findStatsViolation } from './permissions';

let mine: TeamFixture;
let theirs: TeamFixture;
let coach: Actor;
let gameId: string;
let myPlayer: string;
let theirPlayer: string;

beforeEach(async () => {
  mine = await createTeamFixture();
  theirs = await createTeamFixture();
  const user = await mine.addUser({ role: 'coach' });
  await mine.addCoach(user.id);
  coach = { id: user.id, role: 'coach' };
  myPlayer = (await mine.addPlayer()).id;
  theirPlayer = (await theirs.addPlayer()).id;
  gameId = (await pool.query(
    `INSERT INTO games (home_team_id, away_team_id, game_date) VALUES ($1, $2, '2000-04-01') RETURNING id`,
    [mine.teamId, theirs.teamId]
  )).rows[0].id;
});
afterEach(async () => {
  await mine.cleanup();
  await theirs.cleanup();
});
afterAll(async () => { await pool.end(); });

describe('who can manage what', () => {
  it('limits a coach to their own program', async () => {
    expect(await canManageTeam(coach, mine.teamId)).toBe(true);
    expect(await canManageTeam(coach, theirs.teamId)).toBe(false);
    expect(await canManagePlayer(coach, myPlayer)).toBe(true);
    expect(await canManagePlayer(coach, theirPlayer)).toBe(false);
    expect((await getManageableTeams(coach)).map((t) => t.id)).toEqual([mine.teamId]);
  });

  it('lets admins manage any team and players none', async () => {
    expect(await canManageTeam({ ...coach, role: 'admin' }, theirs.teamId)).toBe(true);
    expect(await canManageTeam({ ...coach, role: 'player' }, mine.teamId)).toBe(false);
  });
});

describe('findStatsViolation', () => {
  const line = (playerId: string, teamId: string) => ({ player_id: playerId, team_id: teamId });

  it('allows a coach to enter stats for their own players', async () => {
    expect(await findStatsViolation(coach, gameId, [line(myPlayer, mine.teamId)])).toBeNull();
  });

  it("rejects stats for the opponent's players", async () => {
    expect(await findStatsViolation(coach, gameId, [line(theirPlayer, theirs.teamId)])).not.toBeNull();
  });

  it("rejects an opponent's player filed under the coach's team", async () => {
    expect(await findStatsViolation(coach, gameId, [line(theirPlayer, mine.teamId)])).not.toBeNull();
  });

  it('rejects a coach who is in neither team', async () => {
    const outsider = await theirs.addUser({ role: 'coach' });
    expect(await findStatsViolation({ id: outsider.id, role: 'coach' }, gameId, [])).not.toBeNull();
  });
});
