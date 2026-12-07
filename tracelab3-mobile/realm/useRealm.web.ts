// Realm's native database is unavailable in web builds. Keep web rendering
// independent from Realm's Node/native bindings; offline data is native-only.
const unsupported = async (): Promise<never> => {
  throw new Error('Offline Realm storage is only available in the native app.');
};

export default {
  realmWrite: unsupported,
  realmWriteMultiple: unsupported,
  realmUpdate: unsupported,
  realmRead: async () => [],
  realmDeleteOne: unsupported,
  realmDeleteAll: unsupported,
  realmReplaceAll: unsupported,
};
