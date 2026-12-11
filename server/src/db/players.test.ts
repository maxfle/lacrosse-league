import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import {
  getPlayer,
  getPlayerStats,
  getTeamRoster,
  getPlayersForUser,
  getEmailSharing,
  setEmailVisibility,
  setEmailApproval,
  linkPlayerRecords,
} from './players';
import { verifyEmail } from './users';

let team: TeamFixture;
beforeEach(async () => { team = await createTeamFixture(); });
afterEach(async () => { await team.cleanup(); });
afterAll(async () => { await pool.end(); });

const userIdOf = async (playerId: string) =>
  (await pool.query('SELECT user_id FROM players WHERE id = $1', [playerId])).rows[0].user_id;

describe('getPlayerStats', () => {
  it('returns the stat line for a completed game', async () => {
    const player = await team.addPlayer();
    const gameId = await team.addCompletedGame();
    await pool.query(
      'INSERT INTO player_game_stats (game_id, player_id, team_id, goals) VALUES ($1, $2, $3, 3)',
      [gameId, player.id, team.teamId]
    );

    const stats = await getPlayerStats(player.id);

    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ goals: 3, opponent: 'Test School' });
  });
});

describe('public roster email', () => {
  it('hides the email and account id by default', async () => {
    const user = await team.addUser();
    await team.addPlayer({ email: user.email, userId: user.id });

    const [row] = await getTeamRoster(team.teamId);

    expect(row.email).toBeNull();
    expect(row).not.toHaveProperty('invite_email');
    expect(row).not.toHaveProperty('user_id');
  });

  it('stays hidden until both the player and a coach agree', async () => {
    const user = await team.addUser();
    const player = await team.addPlayer({ email: user.email, userId: user.id });
    const publicEmail = async () => (await getTeamRoster(team.teamId))[0].email;

    expect(await setEmailVisibility(user.id, player.id, true)).toBe(true);
    expect(await publicEmail()).toBeNull();

    await setEmailApproval(player.id, true);
    expect(await publicEmail()).toBe(user.email);

    await setEmailVisibility(user.id, player.id, false);
    expect(await publicEmail()).toBeNull();
  });

  it('is not published by coach approval alone', async () => {
    const player = await team.addPlayer();

    await setEmailApproval(player.id, true);

    expect((await getTeamRoster(team.teamId))[0].email).toBeNull();
  });

  it("does not let someone else change a player's setting", async () => {
    const other = await team.addUser();
    const player = await team.addPlayer();

    expect(await setEmailVisibility(other.id, player.id, true)).toBe(false);
    expect((await getTeamRoster(team.teamId))[0].email).toBeNull();
  });
});

describe('who sees the email sharing controls', () => {
  it('gives the owner and the program coach the settings, and nobody else', async () => {
    const owner = await team.addUser();
    const coach = await team.addUser({ role: 'coach' });
    const outsider = await team.addUser({ role: 'coach' });
    await team.addCoach(coach.id);
    const player = await team.addPlayer({ email: owner.email, userId: owner.id });
    const base = { requested: false, approved: false, email: owner.email };

    expect(await getEmailSharing({ id: owner.id, role: 'player' }, player.id))
      .toEqual({ ...base, isOwner: true, canApprove: false });
    expect(await getEmailSharing({ id: coach.id, role: 'coach' }, player.id))
      .toEqual({ ...base, isOwner: false, canApprove: true });
    expect(await getEmailSharing({ id: outsider.id, role: 'coach' }, player.id)).toBeNull();
  });
});

describe('linking accounts to roster entries', () => {
  it('links a player when they verify their email, ignoring letter case', async () => {
    const user = await team.addUser({ email: 'Link.Case@example.com', verified: false });
    const player = await team.addPlayer({ email: 'link.case@example.com' });
    await pool.query("UPDATE users SET verification_token = 'tok-link' WHERE id = $1", [user.id]);

    expect(await verifyEmail('tok-link')).toBe(true);

    expect(await userIdOf(player.id)).toBe(user.id);
  });

  it('does not link an unverified account', async () => {
    const user = await team.addUser({ verified: false });
    const player = await team.addPlayer({ email: user.email });

    await linkPlayerRecords(user.id);

    expect(await userIdOf(player.id)).toBeNull();
  });

  it('does not link a coach account', async () => {
    const user = await team.addUser({ role: 'coach' });
    const player = await team.addPlayer({ email: user.email });

    await linkPlayerRecords(user.id);

    expect(await userIdOf(player.id)).toBeNull();
  });

  it('rejects an unknown verification token', async () => {
    expect(await verifyEmail('nope')).toBe(false);
  });
});

describe('getPlayer', () => {
  it('includes the current team so the school link can go to a real team page', async () => {
    const player = await team.addPlayer();
    const found = await getPlayer(player.id);
    expect(found?.team_id).toBe(team.teamId);
    expect(found?.school_name).toBe('Test School');
  });

  it('says whether a public recruitment profile exists, without exposing it', async () => {
    const owner = await team.addUser();
    const player = await team.addPlayer({ userId: owner.id });
    expect((await getPlayer(player.id))?.has_public_recruitment_profile).toBe(false);
    await pool.query('INSERT INTO recruitment_profiles (player_id, is_public) VALUES ($1, true)', [player.id]);
    expect((await getPlayer(player.id))?.has_public_recruitment_profile).toBe(true);
  });

  it('returns null for an unknown player', async () => {
    expect(await getPlayer('00000000-0000-0000-0000-000000000000')).toBeNull();
  });
});
