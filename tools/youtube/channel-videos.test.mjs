import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ownVideosByTag } from './channel-videos.ts';

/** A video as `videos.list` returns it. */
function listed(
  id,
  { channelId = 'own', tags = [], uploadStatus = 'processed' } = {}
) {
  return {
    id,
    snippet: { channelId, tags },
    status: { privacyStatus: 'unlisted', uploadStatus },
  };
}

void describe('ownVideosByTag (#3363)', () => {
  void it('maps every tag of the channel own videos to the video', () => {
    const byTag = ownVideosByTag(
      [listed('a', { tags: ['trailer', 'sha256:1'] })],
      'own'
    );

    assert.deepEqual(
      [...byTag],
      [
        ['trailer', { id: 'a', privacy: 'unlisted' }],
        ['sha256:1', { id: 'a', privacy: 'unlisted' }],
      ]
    );
  });

  void it('leaves out a recorded video of another channel', () => {
    const byTag = ownVideosByTag(
      [listed('b', { channelId: 'other', tags: ['sha256:1'] })],
      'own'
    );

    assert.equal(byTag.size, 0);
  });

  void it('leaves out uploads that will never play, so their files go up again', () => {
    const byTag = ownVideosByTag(
      ['failed', 'rejected', 'deleted'].map((uploadStatus, i) =>
        listed(`c${i}`, { tags: [`sha256:${i}`], uploadStatus })
      ),
      'own'
    );

    assert.equal(byTag.size, 0);
  });

  void it('lets the later video win a tag, as the lookup order gives them', () => {
    const byTag = ownVideosByTag(
      [
        listed('old', { tags: ['sha256:1'] }),
        listed('new', { tags: ['sha256:1'] }),
      ],
      'own'
    );

    assert.equal(byTag.get('sha256:1')?.id, 'new');
  });
});
