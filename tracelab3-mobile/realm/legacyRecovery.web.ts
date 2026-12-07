// Legacy Realm recovery is available only in the native mobile app.
export async function legacyPendingCounts(): Promise<{ farmers: number; plots: number }> {
  return { farmers: 0, plots: 0 };
}

export async function copyLegacyPending(_userId: number): Promise<void> {
  throw new Error('Offline Realm recovery is only available in the native app.');
}
