import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import {
  getPlayerStats,
  getTeamRoster,
  getPlayersForUser,
  setEmailVisibility,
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

  it('shows the email once the player makes it public', async () => {
    const user = await team.addUser();
    const player = await team.addPlayer({ email: user.email, userId: user.id });

    expect(await setEmailVisibility(user.id, player.id, true)).toBe(true);

    expect((await getTeamRoster(team.teamId))[0].email).toBe(user.email);
    expect(await getPlayersForUser(user.id)).toEqual([{ id: player.id, email_public: true }]);
  });

  it("does not let someone else change a player's setting", async () => {
    const other = await team.addUser();
    const player = await team.addPlayer();

    expect(await setEmailVisibility(other.id, player.id, true)).toBe(false);
    expect((await getTeamRoster(team.teamId))[0].email).toBeNull();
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
