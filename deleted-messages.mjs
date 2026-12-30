import { MatrixEventEvent } from "matrix-js-sdk";

// The optional device archive only feeds deleted bubbles. Never put its
// contents into Matrix events, replies, previews or notifications.
export function createDeletedMessages(allowed,displayText,storage) {
  let rooms = new WeakMap();
  let processed = new WeakMap();
  const watched = new WeakSet();
  function entries(room) {
    let saved = rooms.get(room);
    if (!saved) rooms.set(room,saved = new WeakMap());
    return saved;
  }
  function snapshot(event,room) {
    const type = event.getType();
    const skip = event.isRelation("m.replace") ||
      (type !== "m.room.message" && type !== "m.room.encrypted" && !event.isDecryptionFailure());
    const body = event.getContent().body;
    let text = null;
    if (!skip && type === "m.room.message" && !event.isDecryptionFailure() && typeof body === "string" && body) {
      try { text = displayText(event,room); } catch { /* Show the label only. */ }
    }
    const thread = event.threadRootId;
    return {text,skip,thread:thread !== event.getId() ? thread : undefined};
  }
  function remember(room,event,update = false,captured = null) {
    const archive = storage?.archive();
    if (!archive?.enabled() || !room || !event || !allowed(room) || !storage.allowed(room) ||
        event.status || !event.isEncrypted() || event.getRoomId() !== room.roomId) return;
    const id = event.getId(), sender = event.getSender();
    if (!id?.startsWith("$") || !sender) return;
    if (event.isRedacted()) {
      const saved = entries(room);
      const current = saved.get(event);
      if (current?.skip || processed.get(event) === "deleted") return;
      processed.set(event,"deleted");
      if (current?.text) {
        archive.saveMessage(room.roomId,id,sender,current);
        return;
      }
      archive.message(room.roomId,id,sender).then(value => {
        if (!value?.text || !event.isRedacted() || !archive.enabled() || rooms.get(room) !== saved ||
            !allowed(room) || !storage.allowed(room)) return;
        saved.set(event,value);
        storage.refresh();
      }).catch(storage.report);
      return;
    }
    if (event.getType() !== "m.room.message" || event.isDecryptionFailure() || event.isRelation("m.replace")) return;
    const content = event.getContent();
    if (!update && processed.get(event) === content) return;
    const value = captured || snapshot(event,room);
    if (!value.text) return;
    processed.set(event,content);
    value.time = event.getTs();
    value.reactions = storage.reactions(room,id);
    archive.saveMessage(room.roomId,id,sender,value);
  }
  function scan(room) {
    if (!storage?.archive()?.enabled() || !allowed(room)) return;
    for (const event of room.getLiveTimeline().getEvents()) remember(room,event);
    for (const thread of room.getThreads()) {
      for (const event of thread.events) remember(room,event);
    }
  }
  function watch(room) {
    if (watched.has(room)) return;
    watched.add(room);
    function capture(event) {
      if (event.isRedacted() || !allowed(room)) return;
      const type = event.getType();
      if (type !== "m.room.message" && !event.isEncrypted()) return;
      // Encrypted reactions, edits and password events also lose their type.
      // The unlocked password dialog has its own, shorter-lived display cache.
      const saved = entries(room);
      const value = snapshot(event,room);
      saved.set(event,value);
      if (value.text) {
        try { remember(room,event,true,value); } catch { storage?.report(); }
        if (storage?.archive()?.enabled()) processed.set(event,"deleted");
      } else if (!value.skip) queueMicrotask(() => remember(room,event));
    }
    room.on(MatrixEventEvent.BeforeRedaction,capture);
    // Initial sync can map events before their room is registered for re-emission.
    for (const event of room.getLiveTimeline().getEvents()) {
      event.on(MatrixEventEvent.BeforeRedaction,capture);
    }
    scan(room);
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
  return {watch,get,remember,scan,threadReplies,forget:room => rooms.delete(room),
    clear() { rooms = new WeakMap(); processed = new WeakMap(); }};
}
