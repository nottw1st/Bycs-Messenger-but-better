// Matrix IDs are matched in the plain-text body and replaced with safe text nodes.
const userIdPattern = /(^|[^\p{L}\p{N}._%+@-])(@[^\s@:<>"'()[\]{},!?;]+:(?:\[[a-f\d:]+\]|[a-z\d](?:[a-z\d.-]*[a-z\d])?)(?::\d+)?)/giu;

export function memberName(room,id) {
  const member = room.getMember(id);
  const name = member?.rawDisplayName || member?.name;
  return name && name !== id ? name : id?.slice(1).split(":")[0].replace(/[._-]+/g," ") || "Unbekannt";
}

export function messageText(event) {
  if (event.isRedacted()) return "Nachricht gelöscht";
  if (event.isDecryptionFailure()) return "Der Schlüssel für diese Nachricht fehlt auf diesem Gerät.";
  const text = event.getContent().body;
  if (typeof text !== "string" || !text) return "Verschlüsselte Nachricht";
  return event.replyEventId ? text.replace(/^(?:>[^\r\n]*\r?\n)+\r?\n/,"") : text;
}

export function appendMessageText(element,text,room) {
  let end = 0;
  for (const match of text.matchAll(userIdPattern)) {
    const [,prefix,id] = match;
    const start = match.index + prefix.length;
    const pill = document.createElement("span");
    pill.className = "mention";
    pill.textContent = "@" + memberName(room,id);
    element.append(text.slice(end,start),pill);
    end = start + id.length;
  }
  element.append(text.slice(end));
}

export function plainDisplayText(text,room) {
  return text.replace(userIdPattern,(_match,prefix,id) => prefix + "@" + memberName(room,id));
}

export function threadReplyCount(room,event) {
  const id = event.getId();
  return Math.max(room.getThread(id)?.length || 0,
    event.getServerAggregatedRelation("m.thread")?.count || 0,
    event.getServerAggregatedRelation("io.element.thread")?.count || 0);
}

export function isMainMessage(event) {
  return !event.isRelation("m.thread") && !event.isRelation("io.element.thread") &&
    (!event.threadRootId || event.threadRootId === event.getId());
}
