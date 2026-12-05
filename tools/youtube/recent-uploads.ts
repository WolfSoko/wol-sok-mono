/**
 * The ids of the videos this machine uploaded last, kept in a small file.
 *
 * The channel's uploads playlist lists a new video only after a few minutes,
 * so a run right after another (the deploy's retry after 30 s, #3363) would
 * not find what the first one uploaded and upload it again. `videos.list`
 * answers for an id at once, so the channel looks these ids up beside the
 * playlist's; a video deleted meanwhile is simply not returned.
 *
 * A missing or damaged file reads as no uploads: the run then relies on the
 * playlist alone, as before.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** As many ids as one `videos.list` call takes. */
export const RECENT_UPLOADS_KEPT = 50;

/** Where a deploy and its retry on the same runner share the ids. */
export const RECENT_UPLOADS_FILE = join(
  tmpdir(),
  'wolsok-youtube-recent-uploads.json'
);

/** The ids recorded in `file`, oldest first. */
export function readRecentUploads(file: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  return isIdList(parsed) ? parsed : [];
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string');
}

/** Adds `id` as the newest upload, keeping the last `RECENT_UPLOADS_KEPT`. */
export function recordUpload(file: string, id: string): void {
  const ids = [
    ...readRecentUploads(file).filter((each) => each !== id),
    id,
  ].slice(-RECENT_UPLOADS_KEPT);
  writeFileSync(file, JSON.stringify(ids));
}
