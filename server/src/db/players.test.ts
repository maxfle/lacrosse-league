import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { getPlayerStats } from './players';

let team: TeamFixture;
beforeEach(async () => { team = await createTeamFixture(); });
afterEach(async () => { await team.cleanup(); });
afterAll(async () => { await pool.end(); });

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

