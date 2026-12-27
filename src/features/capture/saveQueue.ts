export type Media = { file: string; original?: string };
export type Inbox = {
  pendingMedia(): Promise<Media[]>;
  saveMedia(uri: string): Promise<string | null>;
  discardMedia(uri: string): Promise<void>;
};
type Job = { primary: string; remaining: string[]; thumbnail?: string };
type Pending = { primary?: string; reason: 'save' | 'permission' | 'scan' };
type Snapshot = { busy: boolean; pending?: Pending; lastSaved?: string; thumbnail?: string };

// One consumer survives screen remounts. The native inbox is authoritative
// across process restarts, including a partially transferred pair.
export function createSaveQueue(inbox: Inbox, permission: () => Promise<boolean>) {
  const listeners = new Set<() => void>();
  const jobs: Job[] = [];
  const known = new Set<string>();
  let state: Snapshot = { busy: false };

  function publish(next: Snapshot) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function enqueue({ file, original }: Media) {
    const remaining: string[] = [];
    for (const uri of [file, original]) {
      if (!uri || known.has(uri)) continue;
      known.add(uri);
      remaining.push(uri);
    }
    if (remaining.length) jobs.push({ primary: file, remaining });
  }

  async function drain(scan = false, discard = false) {
    if (state.busy) return;
    publish({ ...state, busy: true });
    let lastSaved = state.lastSaved;
    let thumbnail = state.thumbnail;
    if (scan) {
      try {
        (await inbox.pendingMedia()).forEach(enqueue);
      } catch {
        publish({ busy: false, lastSaved, pending: { reason: 'scan' } });
        return;
      }
    }
    while (jobs[0]) {
      const job = jobs[0];
      const { primary, remaining } = job;
      try {
        if (!discard && !(await permission())) {
          publish({ busy: false, lastSaved, pending: { primary, reason: 'permission' } });
          return;
        }
        while (remaining[0]) {
          const uri = remaining[0];
          if (discard) await inbox.discardMedia(uri);
          else {
            const preview = await inbox.saveMedia(uri);
            if (preview && uri === primary) job.thumbnail = preview;
          }
          // Advance only after the transaction has succeeded.
          remaining.shift();
        }
      } catch {
        publish({ busy: false, lastSaved, pending: { primary, reason: 'save' } });
        return;
      }
      if (!discard) {
        lastSaved = primary;
        thumbnail = job.thumbnail;
      }
      discard = false;
      jobs.shift();
    }
    // Retain only recent callbacks. Older transfers have no source file left
    // for PhotoKit to import, even after a JS reload.
    for (const uri of known) {
      if (known.size <= 128) break;
      known.delete(uri);
    }
    publish({ busy: false, lastSaved, thumbnail });
  }

  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore() {
      if (!state.pending) return drain(true);
    },
    save(file: string, original?: string) {
      enqueue({ file, original });
      if (!state.pending && jobs.length) return drain();
    },
    retry(expected: Pending | undefined) {
      if (expected && expected === state.pending) return drain(expected.reason === 'scan');
    },
    discard(expected: Pending | undefined) {
      if (expected?.primary && expected === state.pending) return drain(false, true);
    },
  };
}
