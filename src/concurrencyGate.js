/**
 * Bounded FIFO concurrency semaphore with AbortSignal cancellation and queue cap
 * to keep heavy subprocess work inside a 512 MB container memory budget.
 */
function createConcurrencyGate({ maxConcurrent = 3, maxQueue = 8 } = {}) {
  const limit = Math.max(1, Number(maxConcurrent) || 1);
  const queueCap = Math.max(0, Number(maxQueue) || 0);
  let active = 0;
  const waiters = [];

  function dispatch() {
    while (active < limit && waiters.length > 0) {
      const next = waiters.shift();
      next.grant();
    }
  }

  function makeError(message, code) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function acquire({ signal } = {}) {
    if (signal?.aborted) {
      return Promise.reject(makeError('Request aborted before acquiring concurrency slot.', 'CLIENT_ABORTED'));
    }

    const buildRelease = () => {
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active = Math.max(0, active - 1);
        dispatch();
      };
    };

    if (active < limit) {
      active += 1;
      return Promise.resolve(buildRelease());
    }

    if (waiters.length >= queueCap) {
      return Promise.reject(makeError('Server is currently busy. Please try again shortly.', 'SERVER_BUSY'));
    }

    return new Promise((resolve, reject) => {
      const waiter = {
        grant: () => {
          cleanup();
          active += 1;
          resolve(buildRelease());
        }
      };

      const onAbort = () => {
        const idx = waiters.indexOf(waiter);
        if (idx !== -1) waiters.splice(idx, 1);
        cleanup();
        reject(makeError('Client disconnected while waiting in queue.', 'CLIENT_ABORTED'));
      };

      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      waiters.push(waiter);
    });
  }

  return {
    get activeCount() {
      return active;
    },
    get queuedCount() {
      return waiters.length;
    },
    acquire
  };
}

module.exports = {
  createConcurrencyGate
};
