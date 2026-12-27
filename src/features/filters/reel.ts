import type { collections } from './catalog';

export type LookGroup = (typeof collections)[number]['id'] | 'all' | 'favorites' | 'legacy';

export function groupItems(
  group: LookGroup,
  all: readonly string[],
  legacy: readonly string[],
  profiles: readonly { id: string; collectionId: string }[],
  favorites: readonly string[],
) {
  if (group === 'all') return all;
  const members =
    group === 'legacy'
      ? legacy
      : group === 'favorites'
        ? favorites
        : profiles.filter((p) => p.collectionId === group).map((p) => p.id);
  return reelOrder([], members);
}

// A group switch supersedes a pending thumbnail request even when the last
// committed ID is already in the destination. Undefined means no command.
export function groupSelection(items: readonly string[], applied: string, pending: boolean) {
  if (items.includes(applied)) return pending ? applied : undefined;
  return items.find(Boolean) ?? '';
}

// Keep Original in the middle, with a look immediately available on either side.
export function reelOrder(names: readonly string[], profiles: readonly string[] = []) {
  const middle = Math.ceil(names.length / 2);
  const split = Math.floor(profiles.length / 2);
  return [
    ...names.slice(middle),
    ...profiles.slice(0, split),
    '',
    ...profiles.slice(split),
    ...names.slice(0, middle),
  ];
}

export type LookEngine = { look(resource: string, id: string): Promise<string> };

// The last native commit can be newer than the last JS acknowledgement.
// Even a rejected candidate therefore returns the actual active ID.
export function createLookRequests() {
  let version = 0;
  let pending = false;
  let confirmed = '';
  return {
    applied: () => confirmed,
    pending: () => pending,
    cancel() {
      version++;
      pending = false;
      confirmed = '';
    },
    async select(engine: LookEngine, id: string, resource: string) {
      const request = ++version;
      pending = true;
      try {
        const applied = await engine.look(resource, id);
        if (request === version) {
          if (typeof applied === 'string') confirmed = applied;
          return {
            applied: typeof applied === 'string' ? applied : undefined,
            failed: applied !== id,
          };
        }
      } catch {
        if (request === version) return { applied: undefined, failed: true };
      } finally {
        if (request === version) pending = false;
      }
    },
  };
}
export function reelIndex(x: number, step: number, count: number) {
  return Math.min(count - 1, Math.max(0, Math.round(x / step)));
}
