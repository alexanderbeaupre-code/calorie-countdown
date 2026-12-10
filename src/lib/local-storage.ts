// Web: the browser's own localStorage.
export const storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage;
