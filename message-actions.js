import { EventStatus } from "matrix-js-sdk";
import { memberName, messageText, plainDisplayText, threadReplyCount } from "./message-content.js";
import { loadReactionPage, reactionPeople, reactionsFor, removeLoadedReaction } from "./reaction-list.mjs";
import { extraReactions, isExtraReaction } from "./extra-reactions.mjs";

const emojis = [
  "👍","❤️","😂","😮","😢","🎉","🔥","🙌","✅","👀","🤔","🙏",
  "💯","🫡","🫶","😭","💀","🤣","😎","🥹","🤯","🫠","🤩","🥳",
  "💙","💜","🩷","💚","🖤","🤍","👋","👏","💪","👌","🤝","🤞",
  "🚀","⚡","✨","🏆","🧠","💡","📚","📝","🎯","⏰","☕","🍕"
];
const emojiPattern = /^(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)*)$/u;

export function reactionSummary(room,id) {
  return [...reactionsFor(room,id)].filter(([emoji]) => emoji.length <= 32 && emojiPattern.test(emoji))
    .map(([emoji,people]) => emoji+" × "+people.size).join("  ");
}

export function createMessageActions(node, getClient, getRoom, refresh, setStatus, actions) {
  const dialog = document.getElementById("message-details");
  const title = document.getElementById("message-details-title");
  const body = document.getElementById("message-details-body");
  const note = document.getElementById("message-details-status");
  const pending = new Set();
  const pane = document.getElementById("thread");
  const menus = new WeakMap();
  const statsButton = document.getElementById("chat-stats");
  let context;
  statsButton.onclick = () => {
    if (!context?.room || !getClient()) return;
    open("overview",context.room,null);
    statistics();
  };
  let details;
  let hold, holdTimer, suppressClickUntil = 0;

  document.getElementById("close-message-details").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!details || dialog.open) return;
    const bubble = [...pane.children].find(el => el.dataset.eventId === details.id);
    if (details.kind === "overview") statsButton.focus({preventScroll:true});
    if (!document.activeElement?.matches("#draft")) {
      const chip = [...(bubble?.querySelectorAll(".reaction-chip") || [])].find(el => el.dataset.emoji === details.origin);
      (chip || bubble?.querySelector(details.kind === "read" ? ".ticks" : ".message-more"))?.focus({preventScroll:true});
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

  function button(className, text, label, onClick, hint) {
    const control = node("button",className,text);
    control.type = "button";
    if (hint) control.dataset.hint = hint;
    else control.title = label;
    control.setAttribute("aria-label",label);
    control.onclick = onClick;
    return control;
  }
  function markExtra(control,emoji) {
    if (!isExtraReaction(emoji)) return control;
    control.classList.add("extra-reaction");
    const label = control.getAttribute("aria-label") || emoji;
    const hint = label+" · Extra außerhalb der ByCS-Auswahl";
    control.setAttribute("aria-label",hint);
    control.dataset.hint = hint;
    control.removeAttribute("title");
    return control;
  }
  function open(kind, room, id) {
    details = {kind,room,id};
    title.textContent = ({read:"Gelesen von",reaction:"Emoji-Reaktion",reactors:"Reaktionen",stats:"Nachrichtenstatistik",
      overview:actions.inThread() ? "Meine Threadstatistik" : "Meine Chatstatistik"})[kind] || "Nachricht";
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
  function updateReaders(room, members, receiptsFor, timeline) {
    if (timeline) context = {room,members,receiptsFor,timeline};
    if (!dialog.open) return;
    if (details.kind === "overview") {
      if (!room || room !== details.room || !getClient()) dialog.close();
      else statistics();
      return;
    }
    const event = room === details.room && room.findEventById(details.id);
    if (!event || event.isRedacted()) { dialog.close(); return; }
    if (details.kind === "stats") { statistics(event); return; }
    if (details.kind === "reactors") { renderReactors(details); return; }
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
  function showReactors(room,event,emoji = null) {
    if (room !== getRoom() || event.isRedacted() || !getClient()) return;
    open("reactors",room,event.getId());
    const view = details;
    view.filter = view.origin = emoji;
    view.load = async () => {
      const client = getClient();
      const current = () => client && client === getClient() && dialog.open && details === view &&
        room === getRoom() && !event.isRedacted();
      if (!current() || view.loading) return;
      view.loading = true;
      view.failed = false;
      renderReactors(view);
      try {
        view.next = await loadReactionPage(client,room,event,view.next,current);
      } catch {
        view.failed = true;
      } finally {
        view.loading = false;
        if (current()) refresh(false);
      }
    };
    view.load();
    body.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  function renderReactors(view) {
    const {room,id} = view;
    const self = getClient().getUserId();
    const reactions = reactionsFor(room,id);
    if (!reactions.has(view.filter)) view.filter = null;
    const people = reactionPeople(room,reactions,self,view.filter);
    const counts = [...reactions].map(([emoji,senders]) => [emoji,senders.size]);
    const own = reactions.get(view.filter)?.get(self);
    const allowToggle = Boolean(own || canReact(room,self));
    const signature = JSON.stringify([people,counts,view.filter,view.loading,view.failed,view.next,allowToggle,own?.status]);
    if (signature === view.signature) return;
    view.signature = signature;
    const scroll = body.querySelector(".reactor-list")?.scrollTop || 0;
    const focused = body.contains(document.activeElement);
    const filters = node("div","reaction-filters","");
    filters.setAttribute("role","group");
    filters.setAttribute("aria-label","Nach Emoji filtern");
    function filter(emoji,count) {
      const label = (emoji ?? "Alle")+" "+count;
      const item = button("",label,label,() => {
        if (view.filter === emoji) return;
        view.filter = emoji;
        renderReactors(view);
        body.querySelector(".reactor-list")?.scrollTo(0,0);
      });
      item.setAttribute("aria-pressed",String(view.filter === emoji));
      filters.append(markExtra(item,emoji));
    }
    filter(null,counts.reduce((sum,[,count]) => sum+count,0));
    for (const [emoji,count] of counts) filter(emoji,count);
    const list = node("ul","reactor-list","");
    list.setAttribute("aria-label","Personen und Reaktionen");
    for (const person of people) {
      const row = node("li","","");
      const who = node("div","","");
      who.append(node("strong","",person.name));
      if (person.name !== person.id) who.append(node("small","",person.id));
      const icons = node("span","reactor-emojis","");
      for (const emoji of person.emojis) {
        if (icons.childElementCount) icons.append(" ");
        icons.append(markExtra(node("span","",emoji),emoji));
      }
      row.append(who,icons);
      list.append(row);
    }
    body.replaceChildren(filters,list);
    list.scrollTop = scroll;
    if (!people.length && !view.loading && !view.failed) body.append(node("p","","Noch keine Reaktionen."));
    if (view.loading || view.failed) {
      body.append(node("small","reaction-hint",view.loading ? "Reaktionen werden geladen …" :
        "Weitere Reaktionen konnten nicht geladen werden. Die Liste kann unvollständig sein."));
    }
    if (!view.loading && (view.failed || view.next)) {
      const label = view.failed ? "Erneut versuchen" : "Weitere laden";
      body.append(button("reaction-load",label,label,view.load));
    }
    if (view.filter && allowToggle) {
      const emoji = view.filter;
      const label = own ? emoji+" entfernen" : "Mit "+emoji+" reagieren";
      const action = button("reaction-toggle",label,label,() => toggle(room,id,emoji,view));
      action.disabled = view.loading || Boolean(own?.status);
      body.append(markExtra(action,emoji));
    }
    const selected = filters.querySelector('[aria-pressed="true"]');
    if (focused) selected.focus({preventScroll:true});
    selected.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function statistics(single = null) {
    const {room,members,receiptsFor,timeline} = context;
    const self = getClient().getUserId();
    const events = single ? [single] : timeline.filter(event => event.getSender() === self && !event.status &&
      event.getType() === "m.room.message" && !event.isRedacted() && !event.isRelation("m.replace"));
    const reactionTotals = new Map();
    const reactors = new Set();
    let reactions = 0, confirmed = 0, readers = [];
    for (const event of events) {
      readers = readersFor(room,event,members,receiptsFor(event));
      if (readers.length) confirmed++;
      for (const [emoji,senders] of reactionsFor(room,event.getId())) {
        for (const [sender,reaction] of senders) {
          if (reaction.status || sender === self) continue;
          reactions++;
          reactors.add(sender);
          reactionTotals.set(emoji,(reactionTotals.get(emoji) || 0)+1);
        }
      }
    }
    const totals = node("div","stat-totals","");
    function metric(value,label) {
      const card = node("div","","");
      card.append(node("strong","",String(value)),node("small","",label));
      totals.append(card);
    }
    if (single) {
      const recipients = members.filter(member => member.userId !== self).length;
      metric(readers.length+" / "+recipients,"Lesebestätigungen");
      metric(recipients ? Math.round(readers.length*100/recipients)+" %" : "–","Bestätigt");
    } else {
      metric(events.length,"Eigene Nachrichten");
      metric(confirmed,"Mit Lesebestätigung");
    }
    metric(reactions,"Erhaltene Reaktionen");
    metric(reactors.size,"Reagierende Personen");
    const breakdown = node("div","stat-reactions","");
    for (const [emoji,count] of [...reactionTotals].sort((a,b) => b[1]-a[1])) {
      breakdown.append(markExtra(node("span","",emoji+" × "+count),emoji));
    }
    const hint = node("p","stat-hint",single ?
      "Basis sind sichtbare Lesebestätigungen aktuell beigetretener Personen. Mehrfache Aufrufe sind nicht messbar." :
      "Nur geladene eigene Nachrichten in dieser Ansicht. Private Lesebestätigungen und eigene Reaktionen zählen nicht.");
    body.replaceChildren(totals,breakdown,hint);
    if (single && readers.length) {
      const list = node("ul","reader-list","");
      for (const member of readers) list.append(node("li","",member.name || member.userId));
      body.append(node("strong","","Gelesen von"),list);
    }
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
      if (own) {
        await client.redactEvent(room.roomId,own.getId());
        await removeLoadedReaction(room,own.getId());
      } else await client.sendEvent(room.roomId,"m.reaction",{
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
    const reactions = reactionsFor(room,id);
    const tabs = node("div","reaction-categories","");
    const standard = button("","Auswahl","Schnellauswahl",() => display(false));
    const extras = button("","✦ Extras","Zusätzliche Reaktionen",() => display(true));
    tabs.append(standard,extras);
    const legend = node("small","extra-legend","✦ Extra · Fehlt in der ByCS-Auswahl. Die Anzeige hängt vom Gerät ab.");
    function display(onlyExtras) {
      standard.setAttribute("aria-pressed",String(!onlyExtras));
      extras.setAttribute("aria-pressed",String(onlyExtras));
      const items = document.createDocumentFragment();
      for (const emoji of onlyExtras ? Object.keys(extraReactions) : emojis) {
        const label = extraReactions[emoji] || emoji;
        const item = button("",emoji,label,() => toggle(room,id,emoji,picker));
        item.setAttribute("aria-pressed",String(Boolean(reactions.get(emoji)?.has(getClient().getUserId()))));
        items.append(markExtra(item,emoji));
      }
      choices.replaceChildren(items);
      choices.scrollTop = 0;
    }
    display(false);
    const custom = node("form","custom-reaction","");
    const input = node("input","","");
    input.autocomplete = "off";
    input.maxLength = 32;
    input.placeholder = "Eigenes Emoji";
    input.setAttribute("aria-label","Eigenes Emoji");
    const submit = node("button","","Reagieren");
    submit.type = "submit";
    const feedback = node("small","extra-feedback","");
    feedback.setAttribute("role","status");
    input.oninput = () => {
      const extra = isExtraReaction(input.value.trim());
      submit.classList.toggle("extra-reaction",extra);
      feedback.textContent = extra ? "✦ Extra-Reaktion" : "";
      note.hidden = true;
    };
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
    body.append(tabs,legend,choices,custom,feedback);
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
      for (const emoji of emojis.slice(0,6)) strip.append(markExtra(button("",emoji,emoji,() => toggle(room,id,emoji,current)),emoji));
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
    if (ready) option("☺","Reaktionen anzeigen",() => showReactors(room,event));
    const count = threadReplyCount(room,event);
    if (!event.status && !actions.inThread() && (count || ready && actions.canWrite())) {
      option("☷",count ? "Thread öffnen" : "Im Thread antworten",() => { dialog.close(); actions.thread(event); });
    }
    if (!event.isDecryptionFailure()) option("⧉","Text kopieren",async () => {
      try { await navigator.clipboard.writeText(text); note.textContent = "Text kopiert."; }
      catch { note.textContent = "Kopieren ist hier gerade nicht verfügbar."; }
      note.hidden = false;
    });
    if (!event.status && event.getSender() === getClient().getUserId()) {
      option("▥","Nachrichtenstatistik",() => { open("stats",room,id); statistics(event); });
    }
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
    meta.append(button("message-more","⋯","Nachrichtenoptionen",show,
      "Öffne das Nachrichtenmenü, um Reaktionen anzusehen oder den Text zu kopieren."));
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
      },"Sieh nach, wer diese Nachricht als gelesen bestätigt hat."));
    if (event.isDecryptionFailure()) return;
    const userId = getClient().getUserId();
    const chips = node("div","message-reactions","");
    for (const [emoji,senders] of reactionsFor(room,id)) {
      const own = senders.has(userId);
      const label = `${emoji} · ${[...senders.keys()].map(id => room.getMember(id)?.name || id).join(", ")}`;
      const chip = button("reaction-chip",`${emoji} ${senders.size}`,label,() => showReactors(room,event,emoji));
      chip.dataset.emoji = emoji;
      chip.setAttribute("aria-haspopup","dialog");
      chip.setAttribute("aria-label","Reaktionen anzeigen · "+label);
      chip.setAttribute("aria-pressed",String(own));
      chips.append(markExtra(chip,emoji));
    }
    if (chips.childElementCount) bubble.append(chips);
  }
  return {append,updateReaders};
}
