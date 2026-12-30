import { spoilerKey } from "./rich-messages.mjs";

// Matrix IDs are matched in the plain-text body and replaced with safe text nodes.
const userIdPattern = /(^|[^\p{L}\p{N}._%+@-])(@[^\s@:<>"'()[\]{},!?;]+:(?:\[[a-f\d:]+\]|[a-z\d](?:[a-z\d.-]*[a-z\d])?)(?::\d+)?)/giu;
const partsCache = new WeakMap();
const revealed = new WeakMap();

// Only extract plain text, Matrix user links and spoilers from inert markup.
// No received nodes, URLs, attributes or styles enter the live document.
function messageParts(event) {
  const {format,formatted_body:html,[spoilerKey]:hidden} = event.getContent();
  if (format !== "org.matrix.custom.html" || typeof html !== "string" ||
      !/data-mx-spoiler|matrix\.to\/#\/|matrix:u\//i.test(html)) return null;
  const cached = partsCache.get(event);
  if (cached?.html === html && cached.hidden === hidden) return cached.parts;
  const template = document.createElement("template");
  template.innerHTML = html;
  const parts = [];
  let spoilerIndex = 0;
  function read(parent,depth) {
    if (depth > 32) return;
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        parts.push({text:child.data});
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.localName;
      if (["mx-reply","style","script","template","svg","iframe"].includes(tag)) continue;
      if (tag === "br") { parts.push({text:"\n"}); continue; }
      if (tag === "span" && child.hasAttribute("data-mx-spoiler")) {
        const copy = child.cloneNode(true);
        for (const line of copy.querySelectorAll("br")) line.replaceWith("\n");
        const fallback = copy.textContent;
        const value = Array.isArray(hidden) ? hidden[spoilerIndex++] : null;
        parts.push({spoiler:true,text:fallback === "[Spoiler]" && typeof value === "string" ? value : fallback});
        continue;
      }
      if (tag === "a" && !child.querySelector("span[data-mx-spoiler]")) {
        const href = child.getAttribute("href") || "";
        const match = /^(?:https:\/\/matrix\.to\/#\/|matrix:u\/)([^?#]+)(?:\?.*)?$/i.exec(href);
        if (match) {
          try {
            const id = (href.startsWith("matrix:") ? "@" : "")+decodeURIComponent(match[1]);
            if (/^@[^:\s]+:[^\s/]+$/.test(id)) {
              parts.push({id,text:child.textContent || id});
              continue;
            }
          } catch { /* Invalid URI. Keep the visible label as plain text. */ }
        }
      }
      read(child,depth+1);
      if (["p","div","li","blockquote","pre"].includes(tag) && child.nextSibling) parts.push({text:"\n"});
    }
  }
  read(template.content,0);
  const result = parts.some(part => part.id || part.spoiler) ? parts : null;
  partsCache.set(event,{html,hidden,parts:result});
  revealed.delete(event);
  return result;
}

export function memberName(room,id) {
  const member = room.getMember(id);
  const name = member?.rawDisplayName || member?.name;
  return name && name !== id ? name : id?.slice(1).split(":")[0].replace(/[._-]+/g," ") || "Unbekannt";
}

export function messageText(event) {
  if (event.isRedacted()) return "Nachricht gelöscht";
  if (event.isDecryptionFailure()) return "Der Schlüssel für diese Nachricht fehlt auf diesem Gerät.";
  const parts = messageParts(event);
  if (parts) return parts.map(part => part.spoiler ? "[Spoiler]" : part.text).join("");
  const text = event.getContent().body;
  if (typeof text !== "string" || !text) return "Verschlüsselte Nachricht";
  return event.replyEventId ? text.replace(/^(?:>[^\r\n]*\r?\n)+\r?\n/,"") : text;
}

export function appendMessageText(element,event,room,self) {
  const text = messageText(event);
  const parts = !event.isRedacted() && !event.isDecryptionFailure() && messageParts(event);
  if (parts) {
    for (const [index,part] of parts.entries()) {
      if (part.spoiler) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "glitch-spoiler";
        if (!revealed.has(event)) revealed.set(event,new Set());
        const open = revealed.get(event);
        function paint() {
          const visible = open.has(index);
          button.setAttribute("aria-expanded",String(visible));
          button.setAttribute("aria-label",visible ? part.text+" · Spoiler verbergen" : "Spoiler aufdecken");
          button.textContent = visible ? part.text : "░▒ ▓▒ ░ ▓░";
        }
        button.onclick = () => {
          if (open.has(index)) open.delete(index); else open.add(index);
          paint();
        };
        paint();
        element.append(button);
      } else if (part.id) {
        const pill = document.createElement("span");
        pill.className = part.id === self ? "mention personal" : "mention";
        pill.title = part.id;
        pill.textContent = part.text.startsWith("@") ? part.text : "@"+part.text;
        element.append(pill);
      } else element.append(part.text);
    }
    return;
  }
  let end = 0;
  for (const match of text.matchAll(userIdPattern)) {
    const [,prefix,id] = match;
    const start = match.index + prefix.length;
    const pill = document.createElement("span");
    pill.className = id === self ? "mention personal" : "mention";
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
