import { TestBed } from '@angular/core/testing';
import { CloudConnection } from './cloud-connection';
import type { FirebaseConnection } from './firebase-connection';

const PROJECT = { db: {} } as FirebaseConnection;
const OTHER_PROJECT = { db: {} } as FirebaseConnection;

describe('CloudConnection', () => {
  let connection: CloudConnection;
  let error: jest.SpyInstance;

  beforeEach(() => {
    connection = TestBed.inject(CloudConnection);
    error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => error.mockRestore());

  it('holds no project until one is used', () => {
    expect(connection.current()).toBeNull();
    expect(connection.take()).toBeNull();
  });

  it('hands out the project used', () => {
    connection.use(PROJECT);

    expect(connection.current()).toBe(PROJECT);
    expect(connection.take()).toBe(PROJECT);
  });

  it('takes another project until a backend was built on one', () => {
    connection.use(PROJECT);
    connection.current();

    connection.use(OTHER_PROJECT);

    expect(connection.take()).toBe(OTHER_PROJECT);
    expect(error).not.toHaveBeenCalled();
  });

  it('refuses another project once a backend was built, and says so', () => {
    connection.take();

    connection.use(PROJECT);

    expect(connection.current()).toBeNull();
    expect(error).toHaveBeenCalledWith(
      'The game cloud was set up after the game started - staying on this device.'
    );
  });

  it('takes the same project again once a backend was built on it', () => {
    connection.use(PROJECT);
    connection.take();

    connection.use({ ...PROJECT });

    expect(connection.current()?.db).toBe(PROJECT.db);
    expect(error).not.toHaveBeenCalled();
  });
});
