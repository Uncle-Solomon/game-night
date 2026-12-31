/** localStorage can be switched off or full. The game still works without it. */
export const load = <T,>(key: string, fallback: T): T => {
  try {
    const v = window.localStorage.getItem(`bbo:${key}`);
    return v == null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
export const save = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(`bbo:${key}`, JSON.stringify(value));
  } catch {
    // Nothing to do.
  }
};
export const forget = (key: string) => {
  try {
    window.localStorage.removeItem(`bbo:${key}`);
  } catch {
    // Nothing to do.
  }
};
