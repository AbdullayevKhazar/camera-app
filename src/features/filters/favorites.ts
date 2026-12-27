// Accept only current bundled IDs. Original is already present in every group.
export function createFavorites(
  ids: readonly string[],
  read: () => Promise<unknown>,
  write: (value: readonly string[]) => Promise<void>,
  failed: (operation: 'read' | 'write') => void,
) {
  const allowed = new Set(ids.filter(Boolean));
  const listeners = new Set<() => void>();
  let current: readonly string[] | undefined;
  let saved: readonly string[] = [];
  let loading = false;
  let writing = false;
  function publish(value: readonly string[]) {
    current = value;
    listeners.forEach((listener) => listener());
  }
  async function load() {
    if (current || loading) return;
    loading = true;
    try {
      const data = await read();
      saved = Array.isArray(data) ? [...new Set(data.filter((id) => allowed.has(id)))] : [];
      publish(saved);
    } catch {
      // Don't overwrite an unreadable file. Retry on the next panel mount.
      failed('read');
    } finally {
      loading = false;
    }
  }

  // Keep only the newest pending snapshot, even across rapid close/reopen.
  async function flush() {
    if (writing) return;
    writing = true;
    while (current && current !== saved) {
      const next = current;
      try {
        await write(next);
        saved = next;
      } catch {
        if (current === next) {
          publish(saved);
          failed('write');
        }
      }
    }
    writing = false;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      void load();
      return () => listeners.delete(listener);
    },
    read: () => current,
    toggle(id: string) {
      if (!current || !allowed.has(id)) return;
      publish(current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]);
      void flush();
    },
  };
}
