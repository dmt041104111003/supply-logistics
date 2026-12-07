import Realm from 'realm';

const operations = new Map<string, Promise<void>>();

/** Realm can share the native handle for the same path. Hold the queue slot until close. */
export async function openLocalRealm(
  config: Realm.Configuration & { path: string },
  check = () => {}
) {
  const path = config.path;
  const previous = operations.get(path);
  let unlock!: () => void;
  const current = new Promise<void>((resolve) => { unlock = resolve; });
  operations.set(path, current);

  const release = () => {
    if (operations.get(path) === current) operations.delete(path);
    unlock();
  };

  if (previous) await previous;
  try {
    check();
    const realm = await Realm.open(config);
    const close = () => {
      try {
        if (!realm.isClosed) realm.close();
      } finally {
        release();
      }
    };
    try {
      check();
      return { realm, close };
    } catch (error) {
      close();
      throw error;
    }
  } catch (error) {
    release();
    throw error;
  }
}
