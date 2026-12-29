export function createOutbox(send, changed) {
  const jobs = new Set();
  function remove(job,sent = false) {
    clearTimeout(job.timer);
    if (jobs.delete(job)) changed(sent ? job : null);
  }
  async function deliver(job) {
    if (!jobs.has(job) || job.state !== "waiting") return;
    const delay = job.time - Date.now();
    if (delay > 0) {
      // Recheck the wall clock periodically, including after device sleep.
      job.timer = setTimeout(() => deliver(job), Math.min(delay, 60000));
      return;
    }
    job.state = "sending";
    changed();
    try {
      await send(job.message);
    } catch {
      if (!jobs.has(job)) return;
      job.state = "failed";
      changed();
      return;
    }
    remove(job,true);
  }
  return {
    entries:() => [...jobs].sort((a,b) => a.time - b.time),
    plan(message,time) {
      if (!Number.isFinite(time) || time <= Date.now()) return false;
      const job = {message,time,state:"waiting"};
      jobs.add(job);
      deliver(job);
      changed();
      return true;
    },
    cancel(job) {
      if (job.state !== "sending") remove(job);
    },
    // Hold only unsent timers while the server processes a leave request.
    pauseRoom(roomId) {
      const paused = [...jobs].filter(job => job.message.roomId === roomId && job.state === "waiting");
      for (const job of paused) clearTimeout(job.timer);
      return left => {
        for (const job of paused) {
          if (left) remove(job);
          else deliver(job);
        }
      };
    },
    clear() {
      for (const job of jobs) clearTimeout(job.timer);
      jobs.clear();
      changed();
    }
  };
}

export async function sendPair(first,second,send) {
  if (first.roomId === second.roomId || !first.text.trim() || !second.text.trim()) {
    throw new Error("Zwei Chats und zwei Texte erforderlich");
  }
  return Promise.allSettled([first,second].map(async message => send(message)));
}
