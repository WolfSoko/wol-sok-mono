import type { Auth, UserRecord } from 'firebase-admin/auth';
import { deleteUserOf, userRecordOf } from './auth-users';

const NOT_FOUND = { code: 'auth/user-not-found' };

describe('the Auth users', () => {
  it('reads a user, null for one that does not exist', async () => {
    const user = { uid: 'ada' } as UserRecord;
    const found: Pick<Auth, 'getUser'> = { getUser: async () => user };
    const missing: Pick<Auth, 'getUser'> = {
      getUser: () => Promise.reject(NOT_FOUND),
    };

    expect(await userRecordOf(found, 'ada')).toBe(user);
    expect(await userRecordOf(missing, 'ada')).toBeNull();
  });

  it('deletes a user, and counts one already gone as deleted', async () => {
    const deleteUser = jest.fn(async (_uid: string) => undefined);

    await deleteUserOf({ deleteUser }, 'ada');
    await deleteUserOf({ deleteUser: () => Promise.reject(NOT_FOUND) }, 'ada');

    expect(deleteUser).toHaveBeenCalledWith('ada');
  });

  it('throws any other failure', async () => {
    const boom = { code: 'auth/internal-error' };

    await expect(
      userRecordOf({ getUser: () => Promise.reject(boom) }, 'ada')
    ).rejects.toBe(boom);
    await expect(
      deleteUserOf({ deleteUser: () => Promise.reject(boom) }, 'ada')
    ).rejects.toBe(boom);
  });
});
