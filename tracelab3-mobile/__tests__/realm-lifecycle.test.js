import Realm from 'realm';
import database from '@/realm/useRealm';
import { FarmerSchema, PlotSchema } from '@/realm/schemas';
import { isCurrentSession } from '@/utils/sessionRequests';

jest.mock('realm', () => ({
  open: jest.fn(),
  UpdateMode: { Modified: 'modified' },
}));
jest.mock('@/realm/context', () => ({ currentOfflinePath: () => 'offline-test.realm' }));
jest.mock('@/utils/sessionRequests', () => ({
  sessionGeneration: () => 1,
  isCurrentSession: jest.fn(() => true),
}));

beforeEach(() => {
  jest.clearAllMocks();
  isCurrentSession.mockReturnValue(true);
});

function mockSharedRealm() {
  let shared;
  Realm.open.mockImplementation(async () => {
    if (!shared || shared.isClosed) {
      const handle = {
        isClosed: false,
        objects: () => {
          if (handle.isClosed) throw new Error('Cannot access realm that has been closed.');
          return [{ id: 'fixture' }];
        },
        close: () => { handle.isClosed = true; },
      };
      shared = handle;
    }
    return shared;
  });
}

test('overlapping local reads finish before the shared handle is closed', async () => {
  mockSharedRealm();
  await expect(Promise.all([
    database.realmRead(PlotSchema),
    database.realmRead(FarmerSchema),
  ])).resolves.toEqual([[{ id: 'fixture' }], [{ id: 'fixture' }]]);
});

test('an unsuccessful open does not hold up the next operation', async () => {
  mockSharedRealm();
  Realm.open.mockRejectedValueOnce(new Error('open failed'));
  const first = database.realmRead(PlotSchema);
  const second = database.realmRead(FarmerSchema);
  await expect(first).rejects.toThrow('open failed');
  await expect(second).resolves.toEqual([{ id: 'fixture' }]);
});

test('an operation queued under an expired session never opens the file', async () => {
  mockSharedRealm();
  isCurrentSession.mockReturnValue(false);
  await expect(database.realmRead(PlotSchema)).rejects.toThrow('Offline context changed');
  expect(Realm.open).not.toHaveBeenCalled();
});
