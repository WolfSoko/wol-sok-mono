import { deleteDoc, doc, setDoc, updateDoc } from '@angular/fire/firestore';
import { vi } from 'vitest';
import { type CollectionReference } from './database-types';
import { Repo } from './repo.service';

vi.mock('@angular/fire/firestore', async () => ({
  doc: vi.fn(() => ({ path: 'col/id' })),
  setDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
}));

describe('Repo', () => {
  const col = { path: 'col' } as unknown as CollectionReference<{
    id: string;
    name: string;
  }>;

  it('writes a document under the id it names, replacing what was there', async () => {
    await new Repo(col).setDoc('id', { id: 'id', name: 'n' });

    expect(doc).toHaveBeenCalledWith(col, 'id');
    expect(setDoc).toHaveBeenCalledWith(
      { path: 'col/id' },
      {
        id: 'id',
        name: 'n',
      }
    );
  });

  it('deletes the document of an id', async () => {
    await new Repo(col).deleteDoc('id');

    expect(doc).toHaveBeenCalledWith(col, 'id');
    expect(deleteDoc).toHaveBeenCalledWith({ path: 'col/id' });
  });

  it('changes some fields of the document of an id', async () => {
    await new Repo(col).updateDocById('id', { name: 'm' });

    expect(doc).toHaveBeenCalledWith(col, 'id');
    expect(updateDoc).toHaveBeenCalledWith({ path: 'col/id' }, { name: 'm' });
  });
});
