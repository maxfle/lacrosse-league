import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { Actor } from './permissions';
import { getRecruitmentProfile, saveRecruitmentProfile, addHighlightLink, ProfileError } from './recruitment';

let team: TeamFixture;
let owner: Actor;
let outsider: Actor;
let playerId: string;

beforeEach(async () => {
  team = await createTeamFixture();
  owner = { id: (await team.addUser()).id, role: 'player' };
  outsider = { id: (await team.addUser()).id, role: 'player' };
  playerId = (await team.addPlayer({ userId: owner.id })).id;
});
afterEach(async () => { await team.cleanup(); });
afterAll(async () => { await pool.end(); });

describe('getRecruitmentProfile', () => {
  it('gives the owner a blank profile to fill in when none exists', async () => {
    expect(await getRecruitmentProfile(owner, playerId)).toMatchObject({
      first_name: 'Test', is_public: false, commitment_status: 'uncommitted',
      isOwner: true, exists: false, highlightLinks: [],
    });
  });

  it('is not found for anyone else when none exists', async () => {
    expect(await getRecruitmentProfile(outsider, playerId)).toBe('not_found');
  });

  it('stays private from other players once saved', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { phone: '555-0100' });

    expect(await getRecruitmentProfile(outsider, playerId)).toBe('private');
    expect(await getRecruitmentProfile(owner, playerId)).toMatchObject({ exists: true, phone: '555-0100' });
  });

  it('never shows contact details to other players', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { phone: '555-0100' });
    await pool.query('UPDATE recruitment_profiles SET is_public = true WHERE player_id = $1', [playerId]);

    const seen = await getRecruitmentProfile(outsider, playerId);

    expect(seen).toMatchObject({ isOwner: false, canManage: false });
    expect(seen).not.toHaveProperty('phone');
  });
});

describe('saveRecruitmentProfile', () => {
  it('treats empty form fields as not provided', async () => {
    expect(await saveRecruitmentProfile(owner.id, playerId, { gpa: '', awards: '' }))
      .toMatchObject({ gpa: null, awards: null });
  });

  it('rejects an impossible GPA', async () => {
    await expect(saveRecruitmentProfile(owner.id, playerId, { gpa: '38' })).rejects.toThrow(ProfileError);
  });

  it("will not write another player's profile", async () => {
    expect(await saveRecruitmentProfile(outsider.id, playerId, {})).toBeNull();
  });
});

describe('addHighlightLink', () => {
  beforeEach(async () => { await saveRecruitmentProfile(owner.id, playerId, {}); });

  it('accepts a web address', async () => {
    expect(await addHighlightLink(owner.id, playerId, 'https://www.hudl.com/video/1'))
      .toMatchObject({ url: 'https://www.hudl.com/video/1' });
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'not a url'])('rejects %s', async (url) => {
    await expect(addHighlightLink(owner.id, playerId, url)).rejects.toThrow(ProfileError);
  });
});
