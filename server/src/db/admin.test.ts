import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { AdminError, decideCoach, promoteToAdmin, saveRecruitingPeriod } from './admin';

let fx: TeamFixture;

beforeAll(async () => {
  fx = await createTeamFixture();
});

afterEach(async () => {
  await pool.query('DELETE FROM recruiting_period WHERE start_date < $1', ['2001-01-01']);
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('saveRecruitingPeriod', () => {
  it('saves a valid period', async () => {
    const admin = await fx.addUser({ role: 'admin' });
    const row = await saveRecruitingPeriod(admin.id, {
      periodType: 'contact', startDate: '2000-06-15', endDate: '2000-08-01',
    });
    expect(row.period_type).toBe('contact');
  });

  it('rejects a period type that does not exist', async () => {
    const admin = await fx.addUser({ role: 'admin' });
    await expect(
      saveRecruitingPeriod(admin.id, { periodType: 'bogus', startDate: '2000-06-15', endDate: '2000-08-01' })
    ).rejects.toBeInstanceOf(AdminError);
  });

  it('rejects a period that ends before it starts', async () => {
    const admin = await fx.addUser({ role: 'admin' });
    await expect(
      saveRecruitingPeriod(admin.id, { periodType: 'dead', startDate: '2000-08-01', endDate: '2000-06-15' })
    ).rejects.toBeInstanceOf(AdminError);
  });

  it('rejects dates that are not dates', async () => {
    const admin = await fx.addUser({ role: 'admin' });
    await expect(
      saveRecruitingPeriod(admin.id, { periodType: 'dead', startDate: 'soon', endDate: '2000-08-01' })
    ).rejects.toBeInstanceOf(AdminError);
  });
});

describe('promoteToAdmin', () => {
  it('promotes a coach', async () => {
    const coach = await fx.addUser({ role: 'coach' });
    expect((await promoteToAdmin(coach.id))?.role).toBe('admin');
  });

  it('refuses to change a super admin, so the owner cannot be demoted', async () => {
    const boss = await fx.addUser({ role: 'super_admin' });
    await expect(promoteToAdmin(boss.id)).rejects.toBeInstanceOf(AdminError);
    const { rows } = await pool.query('SELECT role FROM users WHERE id = $1', [boss.id]);
    expect(rows[0].role).toBe('super_admin');
  });

  it('returns null for a user that does not exist or an invalid id', async () => {
    expect(await promoteToAdmin('00000000-0000-0000-0000-000000000000')).toBeNull();
    expect(await promoteToAdmin('not-a-uuid')).toBeNull();
  });
});

describe('decideCoach', () => {
  it('approves a coach and returns their details', async () => {
    const coach = await fx.addUser({ role: 'coach' });
    expect(await decideCoach(coach.id, true)).toMatchObject({ email: coach.email });
    const { rows } = await pool.query('SELECT is_approved FROM users WHERE id = $1', [coach.id]);
    expect(rows[0].is_approved).toBe(true);
  });

  it('only changes coaches', async () => {
    const player = await fx.addUser({ role: 'player' });
    expect(await decideCoach(player.id, false)).toBeNull();
  });

  it('returns null for an unknown or malformed id instead of crashing', async () => {
    expect(await decideCoach('not-a-uuid', true)).toBeNull();
  });
});
