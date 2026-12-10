// iOS / Android: expo-sqlite provides a localStorage global backed by SQLite.
import 'expo-sqlite/localStorage/install';

export const storage: Storage | null = globalThis.localStorage ?? null;
