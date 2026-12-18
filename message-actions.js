import { EventStatus } from "matrix-js-sdk";

const emojis = ["👍", "❤️", "😂", "😮", "😢", "🎉", "🔥", "🙌", "✅", "👀", "🤔", "🙏"];
const emojiPattern = /^(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)*)$/u;

export function createMessageActions(node, getClient, getRoom, refresh, setStatus) {
  const dialog = document.getElementById("message-details");
  const title = document.getElementById("message-details-title");
  const body = document.getElementById("message-details-body");
  const note = document.getElementById("message-details-status");
  const pending = new Set();
  let details;

  document.getElementById("close-message-details").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!details) return;
    const bubble = [...document.getElementById("thread").children].find(el => el.dataset.eventId === details.id);
    bubble?.querySelector(details.kind === "read" ? ".ticks" : ".add-reaction")?.focus({preventScroll:true});
    details = null;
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
    title.textContent = kind === "read" ? "Gelesen von" : "Emoji-Reaktion";
    body.replaceChildren();
    note.hidden = true;
    if (!dialog.open) dialog.showModal();
  }
  function readersFor(room, event, members, receipts) {
    return members.filter((member,index) => {
      const marker = receipts[index];
      return member.userId !== event.getSender() && marker &&
        (room.compareEventOrdering(marker,event.getId()) ?? -1) >= 0;
    });
  }
  function updateReaders(room, members = [], receipts = []) {
    if (!dialog.open || details?.kind !== "read") return;
    const event = room === details.room && room.findEventById(details.id);
    if (!event || event.isRedacted()) { dialog.close(); return; }
    const readers = readersFor(room,event,members,receipts);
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
  function append(room, event, members, receipts, bubble, meta) {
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
        updateReaders(room,members,receipts);
      }));
    if (event.isDecryptionFailure()) return;
    const userId = getClient().getUserId();
    const mayReact = canReact(room,userId);
    if (mayReact) meta.append(button("add-reaction","☺","Mit Emoji reagieren",() => showPicker(room,id)));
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
