// One gesture, one trailing value. A slow camera command holds back intermediate
// sends. Release queues the final value immediately, ahead of a subsequent shot.
export function dialUpdates(initial: number, send: (value: number) => void | Promise<unknown>) {
  let latest = initial;
  let sent = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let closed = false;

  function settled() {
    busy = false;
    drain();
  }

  function drain() {
    if (closed || busy || timer !== undefined || sent === latest) return;
    sent = latest;
    timer = setTimeout(() => {
      timer = undefined;
      drain();
    }, 32);
    const result = send(sent);
    if (result) {
      busy = true;
      void result.then(settled, settled);
    }
  }

  function cancel() {
    closed = true;
    clearTimeout(timer);
  }

  return {
    move(value: number) {
      latest = value;
      drain();
    },
    finish(value = latest) {
      if (closed) return;
      cancel();
      if (value !== sent) void send(value);
    },
    cancel,
  };
}
