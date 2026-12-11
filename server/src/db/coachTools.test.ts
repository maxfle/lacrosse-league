import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { AdminError } from './admin';
import { getManagedRoster, removeFromRoster, updatePlayer } from './roster';
import { findGoalieStatsProblem, getGameStatsForTeam } from './gameStats';

let fx: TeamFixture;
let coach: { id: string; role: 'coach' };
let stranger: { id: string; role: 'coach' };

beforeAll(async () => {
  fx = await createTeamFixture();
  coach = { id: (await fx.addUser({ role: 'coach' })).id, role: 'coach' };
  await fx.addCoach(coach.id);
  stranger = { id: (await fx.addUser({ role: 'coach' })).id, role: 'coach' };
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('updatePlayer', () => {
  it('lets the coach fix a name, number, position and class year', async () => {
    const p = await fx.addPlayer();
    const out = await updatePlayer(coach, p.id, { first_name: 'Sam', last_name: 'Fixed', jersey_number: '22', position: 'goalie', grad_year: 2028 });
    expect(out).toMatchObject({ first_name: 'Sam', jersey_number: '22', position: 'goalie', grad_year: 2028 });
  });

  it('keeps other coaches out', async () => {
    const p = await fx.addPlayer();
    expect(await updatePlayer(stranger, p.id, { first_name: 'Nope' })).toBe('forbidden');
  });

  it('rejects an invalid position or jersey number', async () => {
    const p = await fx.addPlayer();
    await expect(updatePlayer(coach, p.id, { position: 'striker' })).rejects.toBeInstanceOf(AdminError);
    await expect(updatePlayer(coach, p.id, { jersey_number: 'abc' })).rejects.toBeInstanceOf(AdminError);
    await expect(updatePlayer(coach, p.id, { first_name: '  ' })).rejects.toBeInstanceOf(AdminError);
  });

  it('reports an unknown player as not found', async () => {
    expect(await updatePlayer(coach, '00000000-0000-0000-0000-000000000000', { first_name: 'x' })).toBe('not_found');
  });
});

describe('removeFromRoster', () => {
  it('takes the player off this team but keeps the player and their stats', async () => {
    const p = await fx.addPlayer();
    expect(await removeFromRoster(coach, fx.teamId, p.id)).toBe('removed');
    expect((await getManagedRoster(fx.teamId)).map((r) => r.id)).not.toContain(p.id);
    const kept = await pool.query('SELECT 1 FROM players WHERE id = $1', [p.id]);
    expect(kept.rows).toHaveLength(1);
  });

  it('keeps other coaches out and reports players who are not on the roster', async () => {
    const p = await fx.addPlayer();
    expect(await removeFromRoster(stranger, fx.teamId, p.id)).toBe('forbidden');
    await removeFromRoster(coach, fx.teamId, p.id);
    expect(await removeFromRoster(coach, fx.teamId, p.id)).toBe('not_found');
  });
});

describe('getGameStatsForTeam', () => {
  it('returns the saved score and each player\'s stats, including coach-only stats', async () => {
    const p = await fx.addPlayer();
    const game = await fx.addCompletedGame();
    await pool.query('INSERT INTO game_periods (game_id, period_number, home_score, away_score) VALUES ($1, 1, 4, 2)', [game]);
    await pool.query('INSERT INTO player_game_stats (game_id, player_id, team_id, goals, goals_allowed) VALUES ($1, $2, $3, 3, 6)', [game, p.id, fx.teamId]);
    await pool.query('INSERT INTO player_game_stats_private (game_id, player_id, unforced_turnovers) VALUES ($1, $2, 5)', [game, p.id]);

    const out = await getGameStatsForTeam(coach, game, fx.teamId);
    if (typeof out === 'string') throw new Error(out);
    expect(out.periods).toEqual([{ period_number: 1, home_score: 4, away_score: 2 }]);
    expect(out.players.find((x) => x.player_id === p.id)).toMatchObject({ goals: 3, goals_allowed: 6, unforced_turnovers: 5 });
  });

  it('keeps other coaches out', async () => {
    const game = await fx.addCompletedGame();
    expect(await getGameStatsForTeam(stranger, game, fx.teamId)).toBe('forbidden');
  });
});

describe('findGoalieStatsProblem', () => {
  it('allows saves and goals allowed for goalies only', async () => {
    const goalie = await fx.addPlayer();
    await pool.query("UPDATE players SET position = 'goalie' WHERE id = $1", [goalie.id]);
    const attacker = await fx.addPlayer();
    expect(await findGoalieStatsProblem([{ player_id: goalie.id, saves: 8 }])).toBeNull();
    expect(await findGoalieStatsProblem([{ player_id: attacker.id, saves: 0 }])).toBeNull();
    expect(await findGoalieStatsProblem([{ player_id: attacker.id, saves: 3 }])).toMatch(/only goalies/i);
    expect(await findGoalieStatsProblem([{ player_id: attacker.id, goals_allowed: 2 }])).toMatch(/only goalies/i);
    expect(await findGoalieStatsProblem([{ player_id: goalie.id, goals_allowed: 7, goals: 1, ground_balls: 3, caused_turnovers: 1 }])).toBeNull();
  });
});
