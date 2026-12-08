import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import type { StaffIdentity } from './types';
import { db } from './db';

const MAX_LINKS_PER_WINDOW = 3;
const RATE_LIMIT_WINDOW_MINUTES = 15;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueMagicLink(
  email: string,
): Promise<{ email: string; token: string } | null> {
  const client = await db.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const staffResult = await client.query<{
      id: string;
      email: string;
    }>(
      `SELECT id::text AS id, email
       FROM prof
       WHERE LOWER(email) = LOWER($1)
         AND role IN ('teacher', 'admin')
       FOR UPDATE`,
      [email],
    );
    const staff = staffResult.rows[0];

    if (!staff) {
      await client.query('COMMIT');
      transactionStarted = false;
      return null;
    }

    await client.query(
      `DELETE FROM auth_magic_link
       WHERE prof_id = $1
         AND created_at < NOW() - INTERVAL '30 days'`,
      [staff.id],
    );

    const rateLimitResult = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM auth_magic_link
       WHERE prof_id = $1
        AND created_at >= NOW() - ($2::double precision * INTERVAL '1 minute')`,
      [staff.id, RATE_LIMIT_WINDOW_MINUTES],
    );

    if (rateLimitResult.rows[0].count >= MAX_LINKS_PER_WINDOW) {
      await client.query('COMMIT');
      transactionStarted = false;
      return null;
    }

    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);

    await client.query(
      `INSERT INTO auth_magic_link (prof_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`,
      [staff.id, tokenHash],
    );

    await client.query('COMMIT');
    transactionStarted = false;

    return { email: staff.email, token };
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Failed to roll back magic-link transaction.', {
          name:
            rollbackError instanceof Error
              ? rollbackError.name
              : 'UnknownError',
        });
      }
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function consumeMagicLink(
  token: string,
): Promise<StaffIdentity | undefined> {
  const result = await db.query<StaffIdentity>(
    `WITH consumed AS (
       UPDATE auth_magic_link
       SET consumed_at = NOW()
       WHERE token_hash = $1
         AND expires_at > NOW()
         AND consumed_at IS NULL
       RETURNING prof_id
     )
     SELECT p.id::text AS id, p.nom_prenom AS name, p.email, p.role
     FROM consumed c
     JOIN prof p ON p.id = c.prof_id
     WHERE p.role IN ('teacher', 'admin')`,
    [hashToken(token)],
  );

  return result.rows[0];
}
