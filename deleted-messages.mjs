import { MatrixEventEvent } from "matrix-js-sdk";

// Keep only the display text while the SDK still holds this event in memory.
// Never write it into Matrix content, history pages, replies or notifications.
export function createDeletedMessages(allowed,displayText) {
  let rooms = new WeakMap();
  const watched = new WeakSet();
  function watch(room) {
    if (watched.has(room)) return;
    watched.add(room);
    function capture(event) {
      if (event.isRedacted() || !allowed(room)) return;
      const type = event.getType();
      if (type !== "m.room.message" && !event.isEncrypted()) return;
      let saved = rooms.get(room);
      if (!saved) rooms.set(room,saved = new WeakMap());
      // Encrypted reactions, edits and password events also lose their type.
      // The unlocked password dialog has its own, shorter-lived display cache.
      const skip = event.isRelation("m.replace") ||
        (type !== "m.room.message" && type !== "m.room.encrypted" && !event.isDecryptionFailure());
      const body = event.getContent().body;
      let text = null;
      if (!skip && !event.isDecryptionFailure() && typeof body === "string" && body) {
        // A formatting error must never interrupt the SDK's redaction.
        try { text = displayText(event,room); } catch { /* Show the label only. */ }
      }
      const thread = event.threadRootId;
      saved.set(event,{text,skip,thread:thread !== event.getId() ? thread : undefined});
    }
    room.on(MatrixEventEvent.BeforeRedaction,capture);
    // Initial sync can map events before their room is registered for re-emission.
    for (const event of room.getLiveTimeline().getEvents()) {
      event.on(MatrixEventEvent.BeforeRedaction,capture);
    }
  }
  function get(room,event) {
    const saved = rooms.get(room)?.get(event);
    return saved && event.isRedacted() ? saved : undefined;
  }
  function threadReplies(room,threadId,replies) {
    if (!rooms.has(room)) return replies;
    // Matrix moves redacted replies to the main timeline. Keep the original
    // position in the thread without changing the SDK timeline or its order.
    const moved = room.getLiveTimeline().getEvents().filter(e => get(room,e)?.thread === threadId);
    if (!moved.length) return replies;
    const result = replies.slice();
    for (const event of moved) {
      if (result.some(e => e.getId() === event.getId())) continue;
      const next = result.findIndex(e => e.getTs() > event.getTs());
      result.splice(next < 0 ? result.length : next,0,event);
    }
    return result;
  }
  return {watch,get,threadReplies,forget:room => rooms.delete(room),clear:() => { rooms = new WeakMap(); }};
}
