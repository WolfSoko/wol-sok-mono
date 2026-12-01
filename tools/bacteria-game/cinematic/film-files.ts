/**
 * What a film or poster file really is, told from its bytes: a film, a
 * picture, or what a checkout without Git LFS leaves in place of one. The
 * renders of apps/bacteria-wars-cinematic are Git LFS files, and CI and the
 * deploys check out without LFS, so a file with a film's name need not be
 * the film.
 *
 * Imports nothing but Node's own modules, so the tests load it as it is.
 */
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';

/** How every Git LFS pointer file starts. */
const LFS_POINTER_START = 'version https://git-lfs';
/** A JPEG starts with its start-of-image marker and the first of the next. */
const JPEG_START = [0xff, 0xd8, 0xff];
/** The box every MP4 starts with. */
const MP4_FIRST_BOX = 'ftyp';
/** A box starts with its length in four bytes and its name in four more. */
const BOX_HEADER_BYTES = 8;
/** A length of 1 says the real one follows the name, in eight bytes. */
const LENGTH_FOLLOWS = 1;
const LONG_BOX_HEADER_BYTES = 2 * BOX_HEADER_BYTES;
/** A length of 0 says the box runs to the end of the file. */
const TO_THE_END = 0;

export type FileKind =
  | 'missing'
  | 'empty'
  | 'lfs-pointer'
  | 'mp4'
  | 'jpeg'
  | 'unknown';

/** What to say about a file that is not what was asked for. */
const FOUND_INSTEAD: Record<FileKind, string> = {
  missing: 'is missing',
  empty: 'is empty',
  'lfs-pointer':
    'is a Git LFS pointer, not the file itself: this checkout has no LFS ' +
    'files, fetch them with `git lfs pull`',
  mp4: 'is an MP4 film',
  jpeg: 'is a JPEG picture',
  unknown: 'is neither a film nor a picture',
};

/** A top-level box of an MP4: its name and where its content is. */
export interface Mp4Box {
  name: string;
  contentStart: number;
  contentBytes: number;
}

/** Runs `read` on an open file and closes it again. */
function withFile<T>(file: string, read: (descriptor: number) => T): T {
  const descriptor = openSync(file, 'r');
  try {
    return read(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

/** Up to `length` bytes of an open file from `position` on. */
function bytesAt(descriptor: number, position: number, length: number): Buffer {
  const bytes = Buffer.alloc(length);
  const read = readSync(descriptor, bytes, 0, length, position);
  return bytes.subarray(0, read);
}

function boxName(header: Buffer): string {
  return header.subarray(4, BOX_HEADER_BYTES).toString('latin1');
}

/** How many bytes a box takes with its header, and how many the header. */
function boxLayout(
  header: Buffer,
  bytesLeft: number
): { boxBytes: number; headerBytes: number } {
  const stated = header.readUInt32BE(0);
  if (stated === LENGTH_FOLLOWS) {
    return {
      boxBytes: Number(header.readBigUInt64BE(BOX_HEADER_BYTES)),
      headerBytes: LONG_BOX_HEADER_BYTES,
    };
  }
  return {
    boxBytes: stated === TO_THE_END ? bytesLeft : stated,
    headerBytes: BOX_HEADER_BYTES,
  };
}

/** What a file is, by how it starts. */
export function fileKind(file: string): FileKind {
  if (!existsSync(file)) {
    return 'missing';
  }
  const start = withFile(file, (descriptor) =>
    bytesAt(descriptor, 0, LFS_POINTER_START.length)
  );
  if (start.length === 0) {
    return 'empty';
  }
  if (start.toString('latin1') === LFS_POINTER_START) {
    return 'lfs-pointer';
  }
  if (JPEG_START.every((byte, at) => start[at] === byte)) {
    return 'jpeg';
  }
  return boxName(start) === MP4_FIRST_BOX ? 'mp4' : 'unknown';
}

/**
 * Fails unless a file is of that kind, saying what is there instead and, for
 * a Git LFS pointer, how to get the file.
 */
export function assertFileKind(file: string, wanted: 'mp4' | 'jpeg'): void {
  const kind = fileKind(file);
  if (kind !== wanted) {
    throw new Error(`${file} ${FOUND_INSTEAD[kind]}`);
  }
}

/**
 * The top-level boxes of an MP4, in the file's order: `ftyp`, then `moov`
 * (the index) and `mdat` (the pictures and the sound), in the order that
 * decides whether a browser can play the film while it still loads.
 */
export function mp4Boxes(file: string): Mp4Box[] {
  return withFile(file, (descriptor) => {
    const fileBytes = fstatSync(descriptor).size;
    const boxes: Mp4Box[] = [];
    let start = 0;
    while (start + BOX_HEADER_BYTES <= fileBytes) {
      const header = bytesAt(descriptor, start, LONG_BOX_HEADER_BYTES);
      const { boxBytes, headerBytes } = boxLayout(header, fileBytes - start);
      if (boxBytes < headerBytes) {
        throw new Error(`${file} has a broken box at byte ${start}`);
      }
      boxes.push({
        name: boxName(header),
        contentStart: start + headerBytes,
        contentBytes: boxBytes - headerBytes,
      });
      start += boxBytes;
    }
    return boxes;
  });
}

/** The content of a box found by `mp4Boxes`. */
export function mp4BoxContent(file: string, box: Mp4Box): Buffer {
  return withFile(file, (descriptor) =>
    bytesAt(descriptor, box.contentStart, box.contentBytes)
  );
}
