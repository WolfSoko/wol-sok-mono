import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  collection,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { rulesTestEnvironment } from '@wolsok/shared-firebase-emulator/rules';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The shell's Firestore rules (`../firestore.rules`) on the emulator: the
 * example shaders are public and read-only, a user's own shaders are theirs
 * alone and keep the shape the shader examples save (#3422).
 */
let env: RulesTestEnvironment;

const DEFAULTS = 'angularExamples/shaderExamples/defaultShaders';
const shadersOf = (uid: string) =>
  `angularExamples/shaderExamples/users/${uid}/shaders`;

const own = {
  id: 'own',
  description: 'Mine',
  steps: ['void main() {}'],
  step: 0,
  defaultId: null,
  createdAt: 1,
  updatedAt: 1,
};
const changedExample = {
  ...own,
  id: 'default-3',
  defaultId: '3',
  steps: ['a', 'b'],
  step: 1,
};

beforeAll(async () => {
  env = await rulesTestEnvironment(
    'demo-angular-examples-rules',
    readFileSync(join(__dirname, '../firestore.rules'), 'utf8')
  );
});

afterAll(() => env.cleanup());

beforeEach(() => env.clearFirestore());

const signedIn = (uid: string): Firestore =>
  env.authenticatedContext(uid).firestore() as unknown as Firestore;
const signedOut = (): Firestore =>
  env.unauthenticatedContext().firestore() as unknown as Firestore;

async function seed(path: string, data: object): Promise<void> {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore() as unknown as Firestore, path), data);
  });
}

describe('example shaders', () => {
  it('anyone reads them', async () => {
    await seed(`${DEFAULTS}/a`, { id: '0', code: 'c', description: 'd' });

    await assertSucceeds(getDocs(collection(signedOut(), DEFAULTS)));
  });

  it('nobody writes them', async () => {
    const data = { id: '0', code: 'c', description: 'd' };

    await assertFails(setDoc(doc(signedOut(), `${DEFAULTS}/a`), data));
    await assertFails(setDoc(doc(signedIn('u1'), `${DEFAULTS}/a`), data));
  });
});

describe("a user's shaders", () => {
  it('the owner saves, reads and deletes an own shader', async () => {
    const db = signedIn('u1');
    const ref = doc(db, `${shadersOf('u1')}/own`);

    await assertSucceeds(setDoc(ref, own));
    await assertSucceeds(setDoc(ref, { ...own, steps: ['a', 'b'], step: 1 }));
    // A step back or forward changes only the shown step.
    await assertSucceeds(updateDoc(ref, { step: 0, updatedAt: 2 }));
    await assertFails(updateDoc(ref, { step: 2 }));
    await assertSucceeds(getDocs(collection(db, shadersOf('u1'))));
    await assertSucceeds(deleteDoc(ref));
  });

  it('the owner saves a changed example under its default id', async () => {
    await assertSucceeds(
      setDoc(
        doc(signedIn('u1'), `${shadersOf('u1')}/default-3`),
        changedExample
      )
    );
  });

  it('nobody else reads, writes or deletes them', async () => {
    await seed(`${shadersOf('u1')}/own`, own);
    const other = signedIn('u2');
    const ref = doc(other, `${shadersOf('u1')}/own`);

    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, own));
    await assertFails(deleteDoc(ref));
    await assertFails(getDoc(doc(signedOut(), `${shadersOf('u1')}/own`)));
  });

  const { updatedAt: _, ...withoutUpdatedAt } = changedExample;

  it.each([
    ['an unknown field', 'own', { ...own, extra: true }],
    ['a missing field', 'default-3', withoutUpdatedAt],
    ['an id other than the document id', 'own', { ...own, id: 'other' }],
    ['no steps', 'own', { ...own, steps: [] }],
    ['more than 50 steps', 'own', { ...own, steps: Array(51).fill('x') }],
    ['a step that is no code', 'own', { ...own, steps: [42] }],
    ['a shown step past the last', 'own', { ...own, step: 1 }],
    ['a fractional step', 'own', { ...own, steps: ['a', 'b'], step: 0.5 }],
    ['an empty description', 'own', { ...own, description: '' }],
    [
      'a description over 100 characters',
      'own',
      { ...own, description: 'x'.repeat(101) },
    ],
  ])('refuses a shader with %s', async (_, id, data) => {
    await assertFails(
      setDoc(doc(signedIn('u1'), `${shadersOf('u1')}/${id}`), data)
    );
  });

  it('refuses an own shader under a default id, and a change of another default', async () => {
    const db = signedIn('u1');

    await assertFails(
      setDoc(doc(db, `${shadersOf('u1')}/default-3`), {
        ...own,
        id: 'default-3',
      })
    );
    await assertFails(
      setDoc(doc(db, `${shadersOf('u1')}/default-4`), {
        ...changedExample,
        id: 'default-4',
      })
    );
  });

  it('keeps the old per-user path closed', async () => {
    await assertFails(
      setDoc(doc(signedIn('u1'), 'angularExamples/shaderExamples/u1/own'), own)
    );
  });
});
