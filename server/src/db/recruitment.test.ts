import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { Actor } from './permissions';
import { getRecruitmentProfile, saveRecruitmentProfile, addHighlightLink, ProfileError, requestPublic, setVisibility } from './recruitment';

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

describe('public profiles', () => {
  const coachOf = async () => {
    const u = await team.addUser({ role: 'coach' });
    await team.addCoach(u.id);
    return { id: u.id, role: 'coach' as const };
  };

  it('shows a public profile to anyone without an account, minus contact details', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { gpa: '3.5', phone: '555-0100', parentEmail: 'p@example.com' });
    await requestPublic(owner.id, playerId);
    expect(await setVisibility(await coachOf(), playerId, true)).toMatchObject({ is_public: true });

    const seen = await getRecruitmentProfile(null, playerId);
    expect(seen).toMatchObject({ first_name: 'Test', isOwner: false, canManage: false });
    expect(seen).not.toHaveProperty('phone');
    expect(seen).not.toHaveProperty('parent_email');
  });

  it('keeps a private profile hidden from visitors without an account', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { gpa: '3.5' });
    expect(await getRecruitmentProfile(null, playerId)).toBe('private');
    expect(await getRecruitmentProfile(null, (await team.addPlayer()).id)).toBe('not_found');
  });

  it('will not go public until the player has asked for it', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { gpa: '3.5' });
    expect(await setVisibility(await coachOf(), playerId, true)).toBe('not_requested');
    expect(await getRecruitmentProfile(null, playerId)).toBe('private');
  });

  it('lets the coach take a profile private again, which clears the request', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { gpa: '3.5' });
    await requestPublic(owner.id, playerId);
    const coach = await coachOf();
    await setVisibility(coach, playerId, true);
    expect(await setVisibility(coach, playerId, false)).toMatchObject({ is_public: false });
    expect(await setVisibility(coach, playerId, true)).toBe('not_requested');
  });

  it('only the coach of that player can change visibility, and only the owner can request', async () => {
    await saveRecruitmentProfile(owner.id, playerId, { gpa: '3.5' });
    expect(await requestPublic(outsider.id, playerId)).toBeNull();
    await requestPublic(owner.id, playerId);
    const other = await team.addUser({ role: 'coach' });
    expect(await setVisibility({ id: other.id, role: 'coach' }, playerId, true)).toBe('forbidden');
  });

  it('a request needs a saved profile first', async () => {
    expect(await requestPublic(owner.id, playerId)).toBe('no_profile');
  });
});
