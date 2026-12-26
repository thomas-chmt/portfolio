const PREFIX = 'vtt-portfolio:'

/** localStorage peut être bloqué (navigation privée) : le jeu marche quand même, sans mémoire. */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch { return fallback }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch { /* rien à faire */ }
}
