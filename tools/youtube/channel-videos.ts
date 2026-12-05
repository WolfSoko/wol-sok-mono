/**
 * Which of the looked-up videos count as on the channel, by their tags.
 * Free of I/O, so `channel-videos.test.mjs` runs it as it is.
 */

/** A video on the channel. */
export interface ChannelVideo {
  id: string;
  /** `private` for every upload of a project YouTube has not audited. */
  privacy: string;
}

/** A video as `videos.list` returns it with `snippet` and `status`. */
export interface ListedVideo {
  id: string;
  snippet: { channelId: string; tags?: string[] };
  status: { privacyStatus: string; uploadStatus: string };
}

/** Upload states of a video that will never play. */
const BROKEN = new Set(['failed', 'rejected', 'deleted']);

/**
 * Every video of `channelId` that plays or will, by its tags; a later video
 * wins a tag. Failed and rejected uploads are left out, so their files go up
 * again, and so is a recorded id of another channel (an upload with another
 * token on the same machine), which `videos.list` returns as well.
 */
export function ownVideosByTag(
  videos: ListedVideo[],
  channelId: string
): Map<string, ChannelVideo> {
  const byTag = new Map<string, ChannelVideo>();
  for (const video of videos) {
    if (
      video.snippet.channelId !== channelId ||
      BROKEN.has(video.status.uploadStatus)
    ) {
      continue;
    }
    for (const tag of video.snippet.tags ?? []) {
      byTag.set(tag, { id: video.id, privacy: video.status.privacyStatus });
    }
  }
  return byTag;
}
