import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { importRoster, RosterError } from './roster';
import { getTeamRoster } from './players';

let team: TeamFixture;
beforeEach(async () => { team = await createTeamFixture(); });
afterEach(async () => { await team.cleanup(); });
afterAll(async () => { await pool.end(); });

const row = { first_name: 'New', last_name: 'Player', jersey_number: '4', position: 'goalie', grad_year: '2001', email: 'New.Import@example.com' };

describe('importRoster', () => {
  it("files players under the team's season and reports only new ones for invites", async () => {
    const first = await importRoster(team.teamId, [row]);
    const again = await importRoster(team.teamId, [{ ...row, jersey_number: '5' }]);

    expect(first.added.map((p) => p.email)).toEqual(['new.import@example.com']);
    expect(again).toMatchObject({ imported: 1, added: [] });
    expect(await getTeamRoster(team.teamId)).toMatchObject([{ jersey_number: '5', season_year: 2000 }]);
  });

  it('rejects a bad row and imports nothing', async () => {
    const bad = { ...row, email: 'bad@example.com', jersey_number: 'X1' };

    await expect(importRoster(team.teamId, [row, bad])).rejects.toThrow(RosterError);

    expect(await getTeamRoster(team.teamId)).toEqual([]);
  });
});
