import { pool } from './pool';
import { Actor, canManagePlayer } from './permissions';

/** Input the player can correct. */
export class ProfileError extends Error {}

export interface ProfileInput {
  gpa?: string | number | null;
  possibleMajors?: string;
  travelClubs?: string;
  awards?: string;
  commitmentStatus?: string;
  committedTo?: string;
  extracurriculars?: string;
  phone?: string;
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
}

const COMMITMENT_STATUSES = ['uncommitted', 'has_offer', 'committed', 'signed'];
const CONTACT_FIELDS = ['phone', 'parent_name', 'parent_phone', 'parent_email'];

const ownsPlayer = async (userId: string, playerId: string) =>
  (await pool.query('SELECT 1 FROM players WHERE id = $1 AND user_id = $2', [playerId, userId])).rows.length > 0;

/** The owner gets a blank profile (exists: false) before their first save. */
export async function getRecruitmentProfile(actor: Actor | null, playerId: string) {
  const player = (await pool.query<{ first_name: string; last_name: string; user_id: string | null }>(
    'SELECT first_name, last_name, user_id FROM players WHERE id = $1',
    [playerId]
  )).rows[0];
  if (!player) return 'not_found' as const;

  // actor is null for visitors without an account; they only ever see public profiles.
  const isOwner = actor !== null && player.user_id === actor.id;
  const canManage = actor !== null && (await canManagePlayer(actor, playerId));
  const stored = (await pool.query<Record<string, unknown>>(
    'SELECT * FROM recruitment_profiles WHERE player_id = $1',
    [playerId]
  )).rows[0];

  if (!stored && !isOwner) return 'not_found' as const;
  if (stored && !stored.is_public && !isOwner && !canManage) return 'private' as const;

  const profile: Record<string, unknown> = {
    ...(stored ?? { player_id: playerId, is_public: false, commitment_status: 'uncommitted' }),
    first_name: player.first_name,
    last_name: player.last_name,
    isOwner,
    canManage,
    exists: Boolean(stored),
    highlightLinks: stored
      ? (await pool.query(
          'SELECT id, url, label FROM highlight_links WHERE recruitment_profile_id = $1 ORDER BY created_at',
          [stored.id]
        )).rows
      : [],
  };
  if (!isOwner && !canManage) CONTACT_FIELDS.forEach((field) => delete profile[field]);
  return profile;
}

const text = (value?: string) => value?.trim() || null;

/** Returns null if the player record does not belong to this user. */
export async function saveRecruitmentProfile(userId: string, playerId: string, input: ProfileInput) {
  if (!(await ownsPlayer(userId, playerId))) return null;

  const gpa = input.gpa === '' || input.gpa == null ? null : Number(input.gpa);
  // 5.0 allows for weighted GPAs.
  if (gpa !== null && !(gpa >= 0 && gpa <= 5)) throw new ProfileError('GPA must be between 0 and 5');
  const status = input.commitmentStatus || 'uncommitted';
  if (!COMMITMENT_STATUSES.includes(status)) throw new ProfileError('Unknown commitment status');

  const result = await pool.query(
    `INSERT INTO recruitment_profiles
       (player_id, gpa, possible_majors, travel_clubs, awards, commitment_status, committed_to, extracurriculars, phone, parent_name, parent_phone, parent_email)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (player_id) DO UPDATE SET
       gpa=$2, possible_majors=$3, travel_clubs=$4, awards=$5,
       commitment_status=$6, committed_to=$7, extracurriculars=$8,
       phone=$9, parent_name=$10, parent_phone=$11, parent_email=$12,
       updated_at=NOW()
     RETURNING *`,
    [
      playerId, gpa, text(input.possibleMajors), text(input.travelClubs), text(input.awards), status,
      text(input.committedTo), text(input.extracurriculars), text(input.phone), text(input.parentName),
      text(input.parentPhone), text(input.parentEmail),
    ]
  );
  return result.rows[0];
}

/** Returns null if this user has no saved profile for the player. */
export async function addHighlightLink(userId: string, playerId: string, url: string, label?: string) {
  // Links are rendered for coaches to click, so only web addresses are allowed.
  let protocol = '';
  try {
    protocol = new URL(url).protocol;
  } catch {
    // not a URL at all
  }
  if (protocol !== 'https:' && protocol !== 'http:') {
    throw new ProfileError('Enter a full web address starting with https://');
  }

  const result = await pool.query(
    `INSERT INTO highlight_links (recruitment_profile_id, url, label)
     SELECT rp.id, $3, $4 FROM recruitment_profiles rp
     JOIN players pl ON pl.id = rp.player_id
     WHERE pl.id = $1 AND pl.user_id = $2
     RETURNING *`,
    [playerId, userId, url, text(label)]
  );
  return result.rows[0] ?? null;
}

/** The player asks for their profile to go public. Returns who to tell, null if they do not own the player. */
export async function requestPublic(userId: string, playerId: string) {
  if (!(await ownsPlayer(userId, playerId))) return null;
  const updated = await pool.query<{ first_name: string; last_name: string }>(
    `UPDATE recruitment_profiles rp SET public_requested = true, updated_at = NOW()
     FROM players pl WHERE rp.player_id = pl.id AND pl.id = $1
     RETURNING pl.first_name, pl.last_name`,
    [playerId]
  );
  if (updated.rows.length === 0) return 'no_profile' as const;
  const coaches = await pool.query<{ email: string; is_head_coach: boolean }>(
    `SELECT u.email, pc.is_head_coach FROM players pl
     JOIN program_coaches pc ON pc.program_id = pl.program_id
     JOIN users u ON u.id = pc.user_id WHERE pl.id = $1`,
    [playerId]
  );
  const heads = coaches.rows.filter((c) => c.is_head_coach);
  return {
    name: `${updated.rows[0].first_name} ${updated.rows[0].last_name}`,
    coachEmails: (heads.length ? heads : coaches.rows).map((c) => c.email),
  };
}

/** A profile goes public only when the player asked and a coach approves. Making it private clears the request. */
export async function setVisibility(actor: Actor, playerId: string, isPublic: boolean) {
  if (!(await canManagePlayer(actor, playerId))) return 'forbidden' as const;
  const stored = (await pool.query<{ public_requested: boolean }>(
    'SELECT public_requested FROM recruitment_profiles WHERE player_id = $1', [playerId]
  )).rows[0];
  if (!stored) return 'not_found' as const;
  if (isPublic && !stored.public_requested) return 'not_requested' as const;
  const result = await pool.query(
    `UPDATE recruitment_profiles SET is_public = $2, public_requested = $2, updated_at = NOW()
     WHERE player_id = $1 RETURNING *`,
    [playerId, isPublic]
  );
  return result.rows[0] as { is_public: boolean };
}
