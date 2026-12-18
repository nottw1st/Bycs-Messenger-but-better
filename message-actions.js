import { EventStatus } from "matrix-js-sdk";
import { memberName, messageText, plainDisplayText, threadReplyCount } from "./message-content.js";

const emojis = ["👍", "❤️", "😂", "😮", "😢", "🎉", "🔥", "🙌", "✅", "👀", "🤔", "🙏"];
const emojiPattern = /^(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)*)$/u;

export function createMessageActions(node, getClient, getRoom, refresh, setStatus, actions) {
  const dialog = document.getElementById("message-details");
  const title = document.getElementById("message-details-title");
  const body = document.getElementById("message-details-body");
  const note = document.getElementById("message-details-status");
  const pending = new Set();
  const pane = document.getElementById("thread");
  const menus = new WeakMap();
  let details;
  let hold, holdTimer, suppressClickUntil = 0;

  document.getElementById("close-message-details").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!details || dialog.open) return;
    const bubble = [...pane.children].find(el => el.dataset.eventId === details.id);
    if (!document.activeElement?.matches("#draft")) {
      bubble?.querySelector(details.kind === "read" ? ".ticks" : ".message-more")?.focus({preventScroll:true});
    }
    details = null;
  });
  function cancelHold() {
    clearTimeout(holdTimer);
    hold = null;
  }
  pane.addEventListener("contextmenu",event => {
    const show = menus.get(event.target.closest(".bubble"));
    if (!show) return;
    event.preventDefault();
    cancelHold();
    if (!dialog.open) show(event.clientX || event.clientY ? event : null);
  });
  pane.addEventListener("pointerdown",event => {
    cancelHold();
    if (event.pointerType === "mouse" || !event.isPrimary || event.button !== 0 || event.target.closest("button")) return;
    const bubble = event.target.closest(".bubble");
    const show = menus.get(bubble);
    if (!show) return;
    hold = {id:event.pointerId,x:event.clientX,y:event.clientY};
    holdTimer = setTimeout(() => {
      if (!bubble.isConnected || dialog.open) return;
      suppressClickUntil = performance.now() + 450;
      show();
    },500);
  });
  document.addEventListener("pointermove",event => {
    if (hold?.id === event.pointerId && Math.hypot(event.clientX-hold.x,event.clientY-hold.y) > 10) cancelHold();
  });
  for (const type of ["pointerup","pointercancel"]) document.addEventListener(type,cancelHold);
  pane.addEventListener("scroll",cancelHold,{passive:true});
  pane.addEventListener("click",event => {
    if (performance.now() < suppressClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); }
  },true);
  pane.addEventListener("keydown",event => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    const show = menus.get(event.target.closest(".bubble"));
    if (show) { event.preventDefault(); show(); }
  });

  function button(className, text, label, onClick) {
    const control = node("button",className,text);
    control.type = "button";
    control.title = label;
    control.setAttribute("aria-label",label);
    control.onclick = onClick;
    return control;
  }
  function open(kind, room, id) {
    details = {kind,room,id};
    title.textContent = kind === "read" ? "Gelesen von" : kind === "reaction" ? "Emoji-Reaktion" : "Nachricht";
    body.replaceChildren();
    note.hidden = true;
    dialog.classList.remove("positioned-menu");
    dialog.dataset.mode = kind;
    if (!dialog.open) dialog.showModal();
  }
  function readersFor(room, event, members, receipts) {
    return members.filter((member,index) => {
      const marker = receipts[index];
      return member.userId !== event.getSender() && marker &&
        (room.compareEventOrdering(marker,event.getId()) ?? -1) >= 0;
    });
  }
  function updateReaders(room, members, receiptsFor) {
    if (!dialog.open) return;
    const event = room === details.room && room.findEventById(details.id);
    if (!event || event.isRedacted()) { dialog.close(); return; }
    if (details.kind !== "read") return;
    const readers = readersFor(room,event,members,receiptsFor(event));
    if (!readers.length) {
      body.replaceChildren(node("p","","Es liegen noch keine sichtbaren Lesebestätigungen vor."));
      return;
    }
    const list = node("ul","reader-list","");
    for (const member of readers) {
      const name = member.userId === getClient().getUserId() ? "Du" : member.name || member.userId;
      list.append(node("li","",name));
    }
    body.replaceChildren(list);
  }
  function reactionsFor(room, eventId) {
    const reactions = new Map();
    const relations = room.relations.getChildEventsForEvent(eventId,"m.annotation","m.reaction");
    for (const reaction of relations?.getRelations() || []) {
      const key = reaction.getRelation()?.key;
      if (!key || reaction.isRedacted() || reaction.status === EventStatus.NOT_SENT) continue;
      if (!reactions.has(key)) reactions.set(key,new Map());
      reactions.get(key).set(reaction.getSender(),reaction);
    }
    return reactions;
  }
  function canReact(room, userId) {
    return room.getMyMembership() === "join" && room.currentState.maySendEvent("m.reaction",userId);
  }
  async function toggle(room, id, emoji, picker = null) {
    const client = getClient();
    const event = room.findEventById(id);
    if (!client || room !== getRoom() || !event || event.isRedacted() || event.status) return;
    const userId = client.getUserId();
    const own = reactionsFor(room,id).get(emoji)?.get(userId);
    if (own?.status || (!own && !canReact(room,userId))) return;
    const key = JSON.stringify([room.roomId,id,emoji]);
    if (pending.has(key)) return;
    pending.add(key);
    try {
      if (own) await client.redactEvent(room.roomId,own.getId());
      else await client.sendEvent(room.roomId,"m.reaction",{
        "m.relates_to":{rel_type:"m.annotation",event_id:id,key:emoji}
      });
      if (picker && details === picker) dialog.close();
    } catch (error) {
      if (error.event?.status === EventStatus.NOT_SENT) client.cancelPendingEvent(error.event);
      if (picker && details === picker) {
        note.textContent = "Die Reaktion konnte nicht gespeichert werden.";
        note.hidden = false;
      } else setStatus("Die Reaktion konnte nicht gespeichert werden.");
    } finally { pending.delete(key); refresh(); }
  }
  function showPicker(room, id) {
    open("reaction",room,id);
    const picker = details;
    const choices = node("div","emoji-picker","");
    for (const emoji of emojis) choices.append(button("",emoji,emoji,() => toggle(room,id,emoji,picker)));
    const custom = node("form","custom-reaction","");
    const input = node("input","","");
    input.autocomplete = "off";
    input.maxLength = 32;
    input.placeholder = "Eigenes Emoji";
    input.setAttribute("aria-label","Eigenes Emoji");
    const submit = node("button","","Reagieren");
    submit.type = "submit";
    custom.append(input,submit);
    custom.onsubmit = event => {
      event.preventDefault();
      const emoji = input.value.trim();
      if (emojiPattern.test(emoji)) toggle(room,id,emoji,picker);
      else {
        note.textContent = "Gib ein einzelnes Emoji ein.";
        note.hidden = false;
      }
    };
    body.append(choices,custom);
    choices.firstElementChild.focus();
  }
  function showMenu(room,event,members,receipts,anchor) {
    const id = event.getId();
    if (room !== getRoom() || event.isRedacted()) return;
    open("menu",room,id);
    const current = details;
    const showReaders = () => {
      open("read",room,id);
      updateReaders(room,members,() => receipts);
    };
    const text = plainDisplayText(messageText(event),room);
    const preview = node("div","message-menu-preview","");
    preview.append(node("strong","",memberName(room,event.getSender())),node("p","",text));
    body.append(preview);
    const ready = !event.status && !event.isDecryptionFailure();
    if (ready && canReact(room,getClient().getUserId())) {
      const strip = node("div","message-emoji-strip","");
      for (const emoji of emojis.slice(0,6)) strip.append(button("",emoji,emoji,() => toggle(room,id,emoji,current)));
      strip.append(button("","＋","Weitere Emojis",() => showPicker(room,id)));
      body.append(strip);
    }
    const list = node("div","message-menu-options","");
    function option(icon,label,run) {
      const control = button("message-menu-option","",label,run);
      const symbol = node("span","",icon);
      symbol.setAttribute("aria-hidden","true");
      control.append(symbol,node("span","",label));
      list.append(control);
    }
    if (ready && actions.canWrite()) option("↶","Antworten",() => { dialog.close(); actions.reply(event); });
    const count = threadReplyCount(room,event);
    if (!event.status && !actions.inThread() && (count || ready && actions.canWrite())) {
      option("☷",count ? "Thread öffnen" : "Im Thread antworten",() => { dialog.close(); actions.thread(event); });
    }
    if (!event.isDecryptionFailure()) option("⧉","Text kopieren",async () => {
      try { await navigator.clipboard.writeText(text); note.textContent = "Text kopiert."; }
      catch { note.textContent = "Kopieren ist hier gerade nicht verfügbar."; }
      note.hidden = false;
    });
    if (!event.status) option("✓","Gelesen von",showReaders);
    body.append(list);
    if (anchor && matchMedia("(pointer:fine)").matches) {
      dialog.classList.add("positioned-menu");
      const position = (point,size,limit) => Math.max(8,Math.min(point,limit-size-8))+"px";
      dialog.style.setProperty("--menu-x",position(anchor.clientX,dialog.offsetWidth,innerWidth));
      dialog.style.setProperty("--menu-y",position(anchor.clientY,dialog.offsetHeight,innerHeight));
    }
    body.querySelector("button")?.focus();
  }
  function append(room, event, members, receipts, bubble, meta) {
    const show = anchor => showMenu(room,event,members,receipts,anchor);
    menus.set(bubble,show);
    meta.append(button("message-more","⋯","Nachrichtenoptionen",show));
    if (event.status) {
      meta.append(node("span","ticks",event.status === EventStatus.NOT_SENT ? "!" : "…"));
      return;
    }
    const id = event.getId();
    const readers = readersFor(room,event,members,receipts);
    const recipients = members.length - Number(members.some(member => member.userId === event.getSender()));
    const allRead = recipients > 0 && readers.length === recipients && members.length === room.getJoinedMemberCount();
    meta.append(button(allRead ? "ticks read" : "ticks",allRead ? "✓✓" : "✓",
      allRead ? "Von allen gelesen. Leseliste anzeigen" : "Leseliste anzeigen",() => {
        open("read",room,id);
        updateReaders(room,members,() => receipts);
      }));
    if (event.isDecryptionFailure()) return;
    const userId = getClient().getUserId();
    const mayReact = canReact(room,userId);
    const chips = node("div","message-reactions","");
    for (const [emoji,senders] of reactionsFor(room,id)) {
      const own = senders.has(userId);
      const label = `${emoji} · ${[...senders.keys()].map(id => room.getMember(id)?.name || id).join(", ")}`;
      const chip = button("reaction-chip",`${emoji} ${senders.size}`,label,() => toggle(room,id,emoji));
      chip.disabled = !mayReact && !own;
      chip.setAttribute("aria-pressed",String(own));
      chips.append(chip);
    }
    if (chips.childElementCount) bubble.append(chips);
  }
  return {append,updateReaders};
}
