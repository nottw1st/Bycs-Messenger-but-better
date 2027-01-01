import { installAccountSettings } from "./account-settings.js";
import { avatar, clearAvatars, roomAvatar, setAvatarArchive } from "./avatars.js";
import { createTypingAlerts } from "./typing-alerts.mjs";
import { installDelivery } from "./delivery.js";
import { installPasswordChat } from "./password-chat.js";
import { showUpdates } from "./whats-new.js";
import "./button-hints.js";
import { installChatOrder } from "./chat-order.mjs";
import { installNewChat } from "./new-chat.js";
import { attachComposer } from "./mention-picker.js";
import { installSendKey } from "./send-key.mjs";
import { messageContent, mentionsUser } from "./rich-messages.mjs";
import { createMessageRecovery } from "./message-recovery.js";
import { createMessageActions, reactionSummary } from "./message-actions.js";
import { captureChatScroll, createChatHistory, restoreChatScroll } from "./chat-history.js";
import { installHistoryCache } from "./history-cache.mjs";
import { createDeletedMessages } from "./deleted-messages.mjs";
import { createLocalArchive } from "./local-archive.mjs";
import { appendMessageText, isMainMessage, memberName, messageText, plainDisplayText, threadReplyCount } from "./message-content.js";
import { createClient, ClientEvent, EventStatus, RoomEvent, RoomMemberEvent, RoomStateEvent, MatrixEventEvent, SyncState, ThreadEvent } from "matrix-js-sdk";
import { VerificationPhase } from "matrix-js-sdk/lib/crypto-api/verification.js";
import { createWordVerification, requestDeviceConfirmation, verificationHint, wordVerificationHint } from "./device-verification.mjs";

const server = "https://matrix.messenger.bycs.de";
const sasMethod = "m.sas.v1";
const scanMethod = "m.qr_code.scan.v1";
const $ = id => document.getElementById(id);
const status = message => {
  $("status").textContent = message;
  if (!$("login-prompt").hidden) $("login-note").textContent = message;
  if (!$("connection-prompt").hidden) $("connection-note").textContent = message;
};
function showConnection(title,message,verify = false) {
  $("connection-title").textContent = title;
  $("verify").hidden = !verify;
  $("retry-connection").hidden = true;
  $("connection-prompt").hidden = false;
  status(message);
}
const sessionKey = "custom-bycs.session";
const siteDirectory = new URL(".",location.href).pathname;
const rememberedSessionKey = sessionKey + siteDirectory;
const previousRememberedSessionKey = location.hostname === "nottw1st.github.io" &&
  siteDirectory === "/Bycs-Messenger-but-better/" ? sessionKey + "/Bycs-Messanger-but-better/" : null;
const rememberChoiceKey = "custom-bycs.remember";
let client;
let active;
let threadId = null, threadBrowser = false;
let mainScroll = null;
let renderedConversation;
let trusted = false;
let historyCache, startupTimer, liveReady = false;
const wordVerification = createWordVerification();
const recovery = createMessageRecovery(() => trusted ? client : null,render,wordVerification.getKey);
$("recover-chat").onclick = recovery.open;
let sending = false;
let receiptInFlight = false;
const sentReceipts = new Map();
let typingRoom, typingTimer, lastTyping = 0;
let typingRequest = Promise.resolve();
let releaseDeviceLock;
const drafts = new Map();
const replies = new Map();
const threadDirectory = new Map();
let archive;
const archiveError = () => status("Gerätespeicher nicht verfügbar. Prüfe den freien Browserspeicher.");
const cacheAllowed = room => trusted && visibleRoom(room) &&
  room.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm === "m.megolm.v1.aes-sha2";
const deletedMessages = createDeletedMessages(room => trusted && visibleRoom(room),
  (event,room) => plainDisplayText(messageText(event),room),{
    archive:() => archive,allowed:cacheAllowed,refresh:() => queueRender(),report:archiveError,reactions:reactionSummary
  });
function scanArchive() {
  if (!trusted || !archive?.enabled()) return;
  for (const room of client.getRooms()) deletedMessages.scan(room);
}
function archiveEvent(event,room) {
  if (!archive?.enabled() || !trusted) return;
  if (!room?.roomId) room = client.getRoom(event.getRoomId());
  if (!cacheAllowed(room)) return;
  if (event.getType() === "m.reaction") {
    const target = event.getRelation()?.event_id;
    if (target) queueMicrotask(() => deletedMessages.remember(room,room.findEventById(target),true));
  } else deletedMessages.remember(room,event);
}
// The HTTP acknowledgement can precede the membership change in /sync.
const leftBeforeSync = new WeakSet();
const callback = new URL(location.pathname, location.origin);
const params = new URLSearchParams(location.search);
if (location.search) history.replaceState(null, "", callback.pathname);

function node(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function action(button, handler) {
  button.onclick = async () => {
    button.disabled = true;
    try { await handler(); }
    catch (err) { status("Vorgang fehlgeschlagen: " + (err.errcode || err.name || "Verbindung prüfen")); }
    finally { button.disabled = false; }
  };
}
function readSession(value) {
  try {
    const auth = JSON.parse(value);
    if (auth?.userId && auth.deviceId && auth.accessToken) return auth;
  } catch {}
  return null;
}
function readRememberedSession() {
  try {
    const saved = readSession(localStorage.getItem(rememberedSessionKey));
    if (saved || !previousRememberedSessionKey) return saved;
    return readSession(localStorage.getItem(previousRememberedSessionKey));
  }
  catch { return null; }
}
function saveSession(auth,remember) {
  sessionStorage.setItem(sessionKey,JSON.stringify(auth));
  sessionStorage.setItem(rememberChoiceKey,String(remember));
  try {
    if (remember) localStorage.setItem(rememberedSessionKey,JSON.stringify(auth));
    else localStorage.removeItem(rememberedSessionKey);
    if (previousRememberedSessionKey) localStorage.removeItem(previousRememberedSessionKey);
    return true;
  } catch { return !remember; }
}
function forgetSession() {
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(rememberChoiceKey);
  try {
    localStorage.removeItem(rememberedSessionKey);
    if (previousRememberedSessionKey) localStorage.removeItem(previousRememberedSessionKey);
  } catch {}
}
function lockDevice(deviceId,wait = false) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve,reject) => {
    navigator.locks.request("custom-bycs-device:"+deviceId,wait ? {} : {ifAvailable:true},lock => {
      if (!lock) return resolve(false);
      return new Promise(release => {releaseDeviceLock = release; resolve(true);});
    }).catch(reject);
  });
}
function stopSession() {
  closeWords();
  deletedMessages.clear();
  clearTimeout(startupTimer);
  liveReady = false;
  passwordChat.close();
  clearAvatars();
  typingAlerts.clear();
  delivery.clear();
  stopTyping();
  try { client?.stopClient(); }
  finally {
    releaseDeviceLock?.();
    releaseDeviceLock = undefined;
  }
}
window.addEventListener("pagehide",event => {
  if (event.persisted) stopSession();
});
window.addEventListener("pageshow",event => {
  if (event.persisted) location.reload();
});
action($("login"), async () => {
  const guest = createClient({baseUrl:server});
  const {flows} = await guest.loginFlows();
  if (!flows.some(f => f.type === "m.login.sso")) throw new Error("SSO");
  const nonce = crypto.randomUUID();
  sessionStorage.setItem("custom-bycs.login", nonce);
  sessionStorage.setItem(rememberChoiceKey,String($("remember-login").checked));
  callback.searchParams.set("state", nonce);
  location.assign(guest.getSsoLoginUrl(callback.href));
});
action($("logout"), async () => {
  if (!delivery.confirmLogout()) return;
  passwordChat.close();
  clearAvatars();
  typingAlerts.clear();
  delivery.clear();
  await client.logout(true);
  deletedMessages.clear();
  liveReady = trusted = false;
  clearTimeout(startupTimer);
  forgetSession();
  try {
    await Promise.all([historyCache?.clear(),archive?.clear().catch(archiveError)]);
    await client.clearStores({cryptoDatabasePrefix:"custom-bycs-" + client.getDeviceId()});
  } finally { location.replace(callback.href); }
});
function visibleRoom(room) {
  return room && !leftBeforeSync.has(room) && room.getMyMembership() === "join" && !room.isSpaceRoom() &&
    !room.currentState.getStateEvents("m.room.hashed_pin","")?.getContent().pin;
}
function writableRoom(room) {
  return trusted && visibleRoom(room) &&
    room.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm === "m.megolm.v1.aes-sha2" &&
    room.currentState.maySendEvent("m.room.encrypted",client.getUserId());
}
function canWrite() {
  return !threadBrowser && !passwordChat.writing() && writableRoom(active);
}
function draftKey(room = active, root = threadId) {
  return JSON.stringify([room?.roomId,root]);
}
function saveDraft() {
  if (active && !threadBrowser) drafts.set(draftKey(),$("draft").value);
  stopTyping();
}
function restoreDraft() {
  closeMentions();
  $("draft").value = threadBrowser ? "" : drafts.get(draftKey()) || "";
}
function setRoom(room) {
  saveDraft();
  for (const event of [ThreadEvent.Update,ThreadEvent.New,ThreadEvent.Delete]) {
    active?.off(event,queueRender);
    room?.on(event,queueRender);
  }
  active = room;
  threadId = null;
  threadBrowser = false;
  mainScroll = null;
  restoreDraft();
}
let renderScheduled = false, updateConversation = false;
function queueRender(event) {
  if (!trusted) return;
  const roomId = event?.getRoomId?.();
  if (!roomId || roomId === active?.roomId) updateConversation = true;
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    const listOnly = !updateConversation;
    renderScheduled = updateConversation = false;
    render(true,listOnly);
  });
}
function openThread(event) {
  if (!threadId && !threadBrowser) mainScroll = $("thread").scrollTop;
  saveDraft();
  threadBrowser = false;
  threadId = event.getId();
  if (!active.getThread(threadId)) active.createThread(threadId,event,[],false);
  client.decryptEventIfNeeded(event).catch(() => {});
  restoreDraft();
  render();
  $("thread").scrollTop = $("thread").scrollHeight;
}
function openThreadList() {
  if (!threadId && !threadBrowser) mainScroll = $("thread").scrollTop;
  saveDraft();
  threadId = null;
  threadBrowser = true;
  restoreDraft();
  const room = active;
  if (!threadDirectory.has(room)) {
    threadDirectory.set(room,"loading");
    room.fetchRoomThreads().then(() => threadDirectory.set(room,"ready"),() => {
      threadDirectory.set(room,"error");
    }).finally(queueRender);
  }
  render();
  $("thread").scrollTop = 0;
}
function showMainChat() {
  saveDraft();
  threadId = null;
  threadBrowser = false;
  restoreDraft();
  render(false);
  $("thread").scrollTop = mainScroll ?? $("thread").scrollHeight;
  markRead();
}
function showReply(event) {
  replies.set(draftKey(),event);
  renderReply();
  $("draft").focus({preventScroll:true});
}
function renderReply() {
  const event = active && !threadBrowser && !passwordChat.writing() && replies.get(draftKey());
  $("reply-preview").hidden = !event;
  if (!event) return;
  $("reply-name").textContent = "Antwort an " + memberName(active,event.getSender());
  $("reply-text").textContent = plainDisplayText(messageText(event),active);
}
$("cancel-reply").onclick = () => { replies.delete(draftKey()); renderReply(); $("draft").focus({preventScroll:true}); };
$("open-threads").onclick = openThreadList;
function renderThreadList(pane) {
  const roots = new Map();
  for (const thread of active.getThreads()) if (thread.rootEvent) roots.set(thread.id,thread.rootEvent);
  for (const event of active.getLiveTimeline().getEvents()) {
    if (threadReplyCount(active,event)) roots.set(event.getId(),event);
  }
  const sorted = [...roots.values()].filter(event => threadReplyCount(active,event) > 0).sort((a,b) => {
    const time = event => active.getThread(event.getId())?.replyToEvent?.getTs() || event.getTs();
    return time(b) - time(a);
  });
  for (const event of sorted) {
    const row = node("button","thread-list-row","");
    const count = threadReplyCount(active,event);
    row.append(node("strong","",memberName(active,event.getSender())),
      node("span","",plainDisplayText(messageText(event),active)),
      node("small","",count === 1 ? "1 Antwort" : count + " Antworten"));
    row.onclick = () => openThread(event);
    pane.append(row);
  }
  const state = threadDirectory.get(active);
  if (state === "loading") pane.append(node("p","thread-notice","Threads werden geladen …"));
  else if (state === "error") {
    const retry = node("button","thread-list-row","Threads erneut laden");
    retry.onclick = () => { threadDirectory.delete(active); openThreadList(); };
    pane.append(retry);
  } else if (!sorted.length) pane.append(node("p","thread-notice","In diesem Chat gibt es noch keine Threads."));
}
function sendTyping(room, typing) {
  const session = client;
  typingRequest = typingRequest.then(() => {
    if (typing && (document.documentElement.dataset.typing === "off" || typingRoom !== room)) return;
    return session.sendTyping(room.roomId,typing,15000);
  }).catch(() => {});
}
function stopTyping() {
  clearTimeout(typingTimer);
  if (typingRoom) sendTyping(typingRoom,false);
  typingRoom = null;
  lastTyping = 0;
}
const typingAlerts = createTypingAlerts(() => trusted ? client : null,visibleRoom);
const passwordChat = installPasswordChat({
  getClient:() => trusted ? client : null,
  getRoom:() => trusted && !threadBrowser && !threadId && visibleRoom(active) ? active : null,
  writableRoom,refreshTimeline:() => render(false)
});
const closeMentions = attachComposer($("draft"),() => canWrite() ? active : null,() => client.getUserId(),$("spoiler"));
installSendKey($("draft"),() => $("send").click());
let narrowComposer = false;
function updatePlaceholders() {
  $("draft").placeholder = threadId ? (narrowComposer ? "Antwort …" : "Im Thread antworten …") :
    (narrowComposer ? "Nachricht …" : "Nachricht schreiben …");
  $("password-draft").placeholder = narrowComposer ? "Geschützt …" : "Geschützten Text schreiben …";
}
new ResizeObserver(([entry]) => {
  const narrow = entry.contentRect.width < 465;
  if (narrow !== narrowComposer) {
    narrowComposer = narrow;
    updatePlaceholders();
  }
}).observe($("composer"));

// Both software keyboards and the iPad accessory bar can shrink and pan the visual viewport.
// Keep native pinch zoom and preserve the reader's position in older messages.
const viewport = window.visualViewport;
if (viewport) {
  const main = document.querySelector("main");
  const pane = $("thread");
  let scheduled = false;
  function fitConversation() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const follow = pane.clientHeight && pane.scrollHeight - pane.clientHeight - pane.scrollTop < 5;
      const normalScale = Math.abs(viewport.scale - 1) < .01;
      const offset = normalScale ? Math.max(0,viewport.offsetTop) : 0;
      const adjusted = normalScale && (viewport.height < innerHeight - 1 || offset > 0);
      main.style.setProperty("--view-height",adjusted ? viewport.height+"px" : "");
      main.style.setProperty("--view-top",offset ? offset+"px" : "");
      if (follow && document.body.classList.contains("open")) pane.scrollTop = pane.scrollHeight;
    });
  }
  viewport.addEventListener("resize",fitConversation);
  viewport.addEventListener("scroll",fitConversation);
  window.addEventListener("resize",fitConversation);
  $("composer").addEventListener("focusin",fitConversation);
  $("composer").addEventListener("focusout",fitConversation);
  fitConversation();
}
function renderTyping() {
  const indicator = $("typing");
  const names = active?.getJoinedMembers()
    .filter(member => member.typing && member.userId !== client.getUserId())
    .map(member => member.name || member.userId) || [];
  const text = names.length > 3
    ? `${names.slice(0,2).join(", ")} und ${names.length - 2} weitere schreiben …`
    : names.length ? `${new Intl.ListFormat("de").format(names)} ${names.length === 1 ? "schreibt" : "schreiben"} …` : "";
  if (indicator.textContent === text) return;
  const pane = $("thread");
  const follow = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 5;
  indicator.hidden = !text;
  indicator.textContent = text;
  if (follow) pane.scrollTop = pane.scrollHeight;
}
$("draft").addEventListener("input",() => {
  if (document.documentElement.dataset.typing === "off" || !canWrite() || !$("draft").value.trim()) { stopTyping(); return; }
  const now = performance.now();
  if (typingRoom !== active || now - lastTyping >= 4000) {
    typingRoom = active;
    lastTyping = now;
    sendTyping(active,true);
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping,5000);
});
$("draft").addEventListener("blur",stopTyping);
document.addEventListener("visibilitychange",() => { if (document.hidden) stopTyping(); });
function initials(name) {
  return name.trim().split(/\s+/).slice(0,2).map(word => [...word][0]).join("").toUpperCase();
}
document.querySelector(".chat-filters").onchange = render;
$("search").oninput = render;
const decorateVip = window.createVipPreferences(
  () => trusted ? client.getUserId() : null,
  () => client.getRooms().filter(visibleRoom).flatMap(room => room.getJoinedMembers()
    .filter(member => member.userId !== client.getUserId()).map(member => [member.userId,member.name || member.userId])),
  render);
const messageActions = createMessageActions(node,() => trusted ? client : null,() => active,render,status,{
  reply:showReply, thread:openThread, canWrite, inThread:() => Boolean(threadId)
});
const chatHistory = createChatHistory($("thread"),() => {
  if (!trusted || !active || threadBrowser) return null;
  const thread = active.getThread(threadId);
  const timeline = threadId ? thread?.initialEventsFetched && thread.liveTimeline : active.getLiveTimeline();
  return timeline ? {client,timeline} : null;
},queueRender,node);
const prepareChatList = installChatOrder($("rooms"),queueRender);
function openRoom(room) {
  if (!trusted || !visibleRoom(room)) return;
  if (active !== room) {
    setRoom(room);
    room.decryptAllEvents?.().catch(() => {});
  }
  document.body.classList.add("open");
  if (threadId || threadBrowser) showMainChat();
  else {
    render();
    $("thread").scrollTop = $("thread").scrollHeight;
  }
  markRead();
}
const newChat = installNewChat({
  getClient:() => trusted ? client : null,visibleRoom,node,initials,
  openRoom(room) {
    $("search").value = "";
    const filter = window.getHiddenChats(client.getUserId()).has(room.roomId) ? "hidden" : "all";
    const rail = document.querySelector(".chat-filters");
    if (rail.dataset.filter !== filter) rail.querySelector('[value="'+filter+'"]').click();
    openRoom(room);
  }
});
const rows = new WeakMap();
function render(autoReceipt = true,listOnly = false) {
  newChat.refresh();
  if (!trusted) delivery.clear();
  typingAlerts.validate();
  const rooms = trusted ? client.getRooms().filter(visibleRoom) : [];
  let total = 0;
  const filter = document.querySelector(".chat-filters").dataset.filter;
  const query = $("search").value.trim().toLocaleLowerCase();
  const direct = new Set(Object.values(client?.getAccountData("m.direct")?.getContent() || {}).flat());
  for (const id of newChat.created.keys()) direct.add(id);
  const hiddenChats = trusted ? window.getHiddenChats(client.getUserId()) : new Set();
  const pinnedChats = trusted ? window.getPinnedChats(client.getUserId()) : new Set();
  rooms.sort((a,b) => b.getLastActiveTimestamp() - a.getLastActiveTimestamp());
  const rebuild = prepareChatList(rooms,trusted ? client.getUserId() : null);
  const list = $("rooms"), pinned = [], regular = [];
  for (const room of rooms) {

    const count = room.getUnreadNotificationCount();
    const hidden = hiddenChats.has(room.roomId);
    if (!hidden) total += count;
    if (!rebuild) continue;
    if (hidden !== (filter === "hidden")) continue;
    const types = document.documentElement.dataset.chats;
    if (filter !== "hidden" && (types === "direct" && !direct.has(room.roomId) || types === "groups" && direct.has(room.roomId))) continue;
    if (!room.name.toLocaleLowerCase().includes(query) || filter === "unread" && !count || filter === "group" && direct.has(room.roomId)) continue;
    const event = room.getLiveTimeline().getEvents().findLast(e => isMainMessage(e) && !e.isRedacted() &&
      ["m.room.encrypted","m.room.message"].includes(e.getType()));
    const preview = event ? plainDisplayText(messageText(event),room) :
      direct.has(room.roomId) ? "Direktnachricht" : "Gruppenchat";
    const picture = roomAvatar(room);
    const highlighted = count && room.getUnreadNotificationCount("highlight") > 0;
    const pin = pinnedChats.has(room.roomId);
    const target = pin ? pinned : regular;
    const old = rows.get(room);
    if (old?.row.isConnected && old.name === room.name && old.preview === preview && old.count === count &&
        old.highlighted === highlighted && old.picture === picture && old.pin === pin) {
      if (old.selected !== (room === active)) {
        old.selected = room === active;
        old.row.firstElementChild.setAttribute("aria-current",String(old.selected));
      }
      target.push(old.row);
      continue;
    }
    const btn = node("button","room","");
    const info = node("div","summary","");
    info.append(node("strong","",room.name),node("small","",preview));
    btn.append(avatar(node("span","avatar",initials(room.name)),client,picture),info);
    if (highlighted) {
      const badge = node("span","highlight-count","@");
      badge.title = "Hervorgehobene ungelesene Nachricht";
      btn.append(badge);
    }
    if (count) btn.append(node("span","count",count));
    btn.setAttribute("aria-current",String(room === active));
    btn.onclick = () => openRoom(room);
    const row = window.createChatRow(btn,client.getUserId(),room.roomId,render,requestLeave,pin);
    rows.set(room,{row,name:room.name,preview,count,highlighted,picture,pin,selected:room===active});
    target.push(row);
  }
  if (rebuild) {
    const next = new Set([...pinned,...regular]);
    for (const row of [...list.children]) if (!next.has(row)) row.remove();
    let before = list.firstElementChild;
    for (const row of next) {
      if (before === row) before = row.nextElementSibling;
      else list.insertBefore(row,before);
    }
    if (trusted && !next.size) list.append(node("small","","Keine passenden Chats"));
  }
  document.title = (total ? "(" + total + ") " : "") + "BycS Messenger";
  if (total && document.documentElement.dataset.badge !== "off") navigator.setAppBadge?.(total).catch(() => {});
  else navigator.clearAppBadge?.().catch(() => {});
  if (active && (!rooms.includes(active) || hiddenChats.has(active.roomId) !== (filter === "hidden"))) {
    setRoom(null);
    document.body.classList.remove("open");
    listOnly = false;
  }
  if (leaveDialog.open && (!trusted || !leavePending && !rooms.includes(leaveRoom))) leaveDialog.close();
  if (listOnly && trusted) return;
  if (typingRoom && (typingRoom !== active || !canWrite())) stopTyping();
  const thread = active?.getThread(threadId);
  const roomTitle = active?.name || "Chat auswählen";
  $("name").textContent = threadBrowser ? "Threads" : threadId ? "Thread" : roomTitle;
  $("chat-subtitle").hidden = !threadBrowser && !threadId;
  $("chat-subtitle").textContent = roomTitle;
  $("chat").toggleAttribute("data-thread-mode", threadBrowser || Boolean(threadId));
  $("back").setAttribute("aria-label",threadBrowser || threadId ? "Zurück zum Chat" : "Zur Chatliste");
  $("open-threads").hidden = !active || threadBrowser || Boolean(threadId);
  $("chat-stats").hidden = !active || threadBrowser;
  $("icon").hidden = !active;
  $("icon").textContent = active ? initials(active.name) : "";
  avatar($("icon"),trusted ? client : null,roomAvatar(active));
  const pane = $("thread");
  const view = JSON.stringify([active?.roomId,threadId,threadBrowser]);
  const scroll = view === renderedConversation ? captureChatScroll(pane) : null;
  renderedConversation = view;
  passwordChat.refresh();
  $("draft").disabled = !canWrite();
  $("spoiler").disabled = $("draft").disabled;
  if ($("draft").disabled) closeMentions();
  refreshComposer();
  $("composer").parentElement.hidden = threadBrowser;
  updatePlaceholders();
  renderReply();
  renderTyping();
  const root = threadId && (thread?.rootEvent || active.findEventById(threadId));
  const timeline = threadId ? [root,...deletedMessages.threadReplies(active,threadId,thread?.events || [])
    .filter(event => event.getId() !== threadId)].filter(Boolean) :
    (active?.getLiveTimeline().getEvents() || []).filter(e => isMainMessage(e) && !deletedMessages.get(active,e)?.thread);
  $("recover-chat").hidden = !timeline.some(event => event.isDecryptionFailure());
  pane.replaceChildren();
  const members = active?.getJoinedMembers() || [];
  const mainReceipts = members.map(member => active.getEventReadUpTo(member.userId,true));
  const threadReceipts = thread && members.map(member => thread.getEventReadUpTo(member.userId,true));
  const receiptsFor = event => event.getId() === threadId || !threadReceipts ? mainReceipts : threadReceipts;
  messageActions.updateReaders(active,members,receiptsFor,timeline);
  if (!active) return;
  if (threadBrowser) {
    renderThreadList(pane);
    pane.scrollTop = scroll?.top || 0;
    return;
  }
  chatHistory.appendStatus();
  const visible = threadId ? timeline : chatHistory.visible(active.getLiveTimeline(),timeline,scroll);
  for (const event of visible) {
    const protectedBubble = !threadId && passwordChat.inlineBubble(event);
    if (protectedBubble) {
      pane.append(protectedBubble);
      continue;
    }
    const removed = event.isRedacted();
    const saved = deletedMessages.get(active,event);
    if (saved?.skip || event !== root && !["m.room.message","m.room.encrypted"].includes(event.getType())) continue;
    const id = event.getSender();
    const own = id === client.getUserId();
    const member = active.getMember(id);
    const bubble = node("article",own ? "bubble own" : "bubble","");
    if (event === root) bubble.classList.add("thread-root");
    bubble.dataset.eventId = event.getId();
    const row = node("div","row",own ? "Du" : member?.name || id);
    const picture = member?.getMxcAvatarUrl?.();
    if (picture) row.prepend(avatar(node("span","avatar sender-avatar",initials(member.name || id)),client,picture));
    if (member?.powerLevel >= 100) row.append(node("span","role","Chat-Admin"));
    if (!own) decorateVip(row,id);
    if (!own && !removed && mentionsUser(event,client.getUserId())) {
      bubble.classList.add("mentioned-me");
      row.append(node("span","mention-flag","@ Du"));
    }
    const text = node("p","body","");
    if (removed) {
      bubble.classList.add("deleted-message");
      text.textContent = saved?.text || "";
    } else appendMessageText(text,event,active,client.getUserId());
    const time = new Date(event.getTs() ?? saved?.time);
    const meta = node("div","meta",Number.isFinite(time.getTime()) ?
      time.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}) : "");
    bubble.append(row);
    if (!removed && event.replyEventId && !event.getWireContent()["m.relates_to"]?.is_falling_back) {
      const target = active.findEventById(event.replyEventId);
      if (target) {
        const quote = node("blockquote","reply-quote","");
        quote.append(node("strong","",memberName(active,target.getSender())),node("span","",plainDisplayText(messageText(target),active)));
        bubble.append(quote);
      }
    }
    if (removed) meta.prepend(node("span","deleted-label","Nachricht gelöscht"));
    if (!removed || saved?.text) bubble.append(text);
    if (removed && saved?.reactions) bubble.append(node("small","saved-reactions","Frühere Reaktionen · "+saved.reactions));
    bubble.append(meta);
    if (!removed) messageActions.append(active,event,members,receiptsFor(event),bubble,meta);
    const count = threadId ? 0 : threadReplyCount(active,event);
    if (count) {
      const button = node("button","thread-link",count === 1 ? "1 Antwort im Thread" : count + " Antworten im Thread");
      button.onclick = () => openThread(event);
      bubble.append(button);
    }
    pane.append(bubble);
  }
  if (threadId && thread && !thread.initialEventsFetched) pane.append(node("p","thread-notice","Antworten werden geladen …"));
  restoreChatScroll(pane,scroll);
  chatHistory.schedule();
  if (autoReceipt) markRead();
}
async function markRead() {
  if (document.documentElement.dataset.receipt === "off") return;
  const pane = $("thread");
  if (!active || !trusted || threadBrowser || receiptInFlight || $("settings")?.open || $("new-chat-dialog").open || leaveDialog.open || $("password-chat").open || $("updates").open || document.hidden || !pane.clientHeight ||
      pane.scrollHeight - pane.scrollTop - pane.clientHeight > 3) return;
  const room = active;
  const userId = client.getUserId();
  const event = [...pane.children].filter(bubble => bubble.dataset.eventId && bubble.dataset.eventId !== threadId &&
    !bubble.classList.contains("password-message"))
    .map(bubble => room.findEventById(bubble.dataset.eventId)).findLast(message => {
    return message && !message.isRedacted() && !message.status && message.getSender() !== userId;
  });
  if (!event) return;
  const eventId = event.getId();
  const type = document.documentElement.dataset.receipt === "private" ? "m.read.private" : "m.read";
  const key = JSON.stringify([room.roomId,threadId,type]);
  const context = room.getThread(threadId) || room;
  const markers = [context.getReadReceiptForUserId(userId,true,type)?.eventId,sentReceipts.get(key)];
  if (markers.some(id => id && (room.compareEventOrdering(id,eventId) ?? -1) >= 0)) return;
  receiptInFlight = true;
  try {
    await client.sendReadReceipt(event,type);
    sentReceipts.set(key,eventId);
    requestAnimationFrame(markRead);
  }
  catch { status("Lesestatus konnte noch nicht synchronisiert werden."); }
  finally { receiptInFlight = false; }
}
$("thread").onscroll = () => { markRead(); chatHistory.schedule(); };
$("updates").addEventListener("close",markRead);
document.addEventListener("visibilitychange",() => {
  if (!document.hidden) { markRead(); chatHistory.schedule(); }
});
window.addEventListener("online",() => chatHistory.resume());
$("back").onclick = () => {
  if (threadId || threadBrowser) { showMainChat(); return; }
  passwordChat.close();
  setRoom(null);
  document.body.classList.remove("open");
  render(false);
};
function currentMessage() {
  const key = draftKey();
  return {roomId:active.roomId, name:active.name, root:threadId, key, reply:replies.get(key), text:$("draft").value};
}
function refreshComposer() {
  $("delivery-options").disabled = !canWrite() || sending;
  $("send").disabled = passwordChat.writing() ? $("password-send").disabled :
    $("delivery-options").disabled || delivery.sending(draftKey());
}
async function sendMessage({roomId,root,reply,text}) {
  const session = client;
  const room = session.getRoom(roomId);
  if (!writableRoom(room) || !text.trim() || reply?.isRedacted()) throw new Error("Chat oder Antwort nicht verfügbar");
  try {
    const content = messageContent(text,room,session.getUserId(),reply && {
      id:reply.getId(),sender:reply.getSender(),quote:messageText(reply)
    });
    await session.sendEvent(room.roomId,root,"m.room.message",content);
  } catch (error) {
    if (error?.event?.status === EventStatus.NOT_SENT) session.cancelPendingEvent(error.event);
    throw error;
  }
}
function clearDraft({key,text,reply}) {
  if (!threadBrowser && key === draftKey() && $("draft").value === text) {
    closeMentions();
    $("draft").value = "";
  }
  if (drafts.get(key) === text) drafts.delete(key);
  if (replies.get(key) === reply) replies.delete(key);
  renderReply();
}
const delivery = installDelivery({
  getClient:() => trusted ? client : null, writableRoom, sendMessage, clearDraft, refreshComposer,
  getMessage:() => canWrite() && !sending ? currentMessage() : null
});
const leaveDialog = $("leave-chat-dialog");
let leaveRoom, leavePending = false;
function requestLeave(id) {
  const room = trusted && client.getRoom(id);
  if (!visibleRoom(room) || leavePending || leaveDialog.open) return;
  leaveRoom = room;
  $("leave-name").textContent = room.name;
  $("leave-id").hidden = !client.getRooms().some(other => other !== room && visibleRoom(other) && other.name === room.name);
  $("leave-id").textContent = room.roomId;
  $("leave-scheduled").hidden = !delivery.hasScheduled(id);
  $("leave-status").textContent = "";
  leaveDialog.showModal();
}
$("leave-cancel").onclick = () => leaveDialog.close();
leaveDialog.oncancel = event => { if (leavePending) event.preventDefault(); };
leaveDialog.onclose = () => {
  if (leaveDialog.open) return;
  leaveRoom = null;
  $("leave-name").textContent = $("leave-id").textContent = $("leave-status").textContent = "";
};
$("leave-confirm").onclick = async () => {
  if (!leaveDialog.open || leavePending) return;
  const room = leaveRoom;
  if (!trusted || !visibleRoom(room) || client.getRoom(room.roomId) !== room) return leaveDialog.close();
  const session = client;
  leavePending = $("leave-cancel").disabled = $("leave-confirm").disabled = true;
  $("leave-status").textContent = "Chat wird verlassen …";
  const finish = delivery.pauseRoom(room.roomId);
  let left = false;
  try {
    await session.leave(room.roomId);
    left = true;
  } catch (error) {
    left = room.getMyMembership() !== "join";
    if (!left && leaveDialog.open) {
      $("leave-status").textContent = error.errcode === "M_FORBIDDEN" || error.httpStatus === 403 ?
        "ByCS hat den Austritt abgelehnt. Du bist weiterhin Mitglied." :
        "Der Austritt wurde nicht bestätigt. Prüfe deine Verbindung und versuche es erneut.";
    }
  } finally {
    finish(left);
    leavePending = $("leave-cancel").disabled = $("leave-confirm").disabled = false;
  }
  if (!left || client !== session) return;
  historyCache?.invalidate(room);
  deletedMessages.forget(room);
  archive?.forget(room.roomId).catch(archiveError);
  if (room.getMyMembership() === "join") leftBeforeSync.add(room);
  leaveDialog.close();
  render(false);
};
$("composer").onsubmit = async e => {
  e.preventDefault();
  if (passwordChat.writing()) return passwordChat.send();
  if (!canWrite() || sending || delivery.sending(draftKey()) || !$("draft").value.trim()) return;
  const message = currentMessage();
  stopTyping();
  sending = true;
  render();
  try {
    await sendMessage(message);
    clearDraft(message);
  } catch { status("Senden fehlgeschlagen. Dein Entwurf bleibt erhalten."); }
  finally { sending = false; render(); }
};
async function checkDevice() {
  const trust = await client.getCrypto().getDeviceVerificationStatus(client.getUserId(),client.getDeviceId());
  if (!liveReady) return;
  clearTimeout(startupTimer);
  const wasTrusted = trusted;
  trusted = trust?.crossSigningVerified === true;
  if (trusted) {
    closeWords();
    $("connection-prompt").hidden = true;
    status("Verbunden");
    showUpdates();
    if (!wasTrusted) scanArchive();
  } else if ($("connection-prompt").hidden || $("verify").hidden) {
    showConnection("Gerät bestätigen","Du bist angemeldet. Wie möchtest du dieses Gerät bestätigen?",true);
    $("verify-emoji").focus({preventScroll:true});
  }
  render();
}
let wordAttempt;
function closeWords() {
  wordAttempt?.abort();
  wordAttempt = null;
  $("word-key").value = "";
  $("word-status").textContent = "";
  if ($("word-dialog").open) $("word-dialog").close();
}
$("verify-words").onclick = () => {
  if (!liveReady || trusted || wordAttempt) return;
  $("word-key").disabled = $("word-submit").disabled = false;
  $("word-dialog").showModal();
  $("word-key").focus();
};
$("word-back").onclick = closeWords;
$("word-dialog").oncancel = event => { event.preventDefault(); closeWords(); };
window.addEventListener("pagehide",closeWords);
$("word-form").onsubmit = async event => {
  event.preventDefault();
  if (!liveReady || trusted || wordAttempt || !$("word-dialog").open) return;
  const attempt = wordAttempt = new AbortController();
  const field = $("word-key"), note = $("word-status");
  field.disabled = $("word-submit").disabled = true;
  note.textContent = "Schlüssel wird geprüft …";
  try {
    const result = wordVerification.verify(client,field.value,attempt.signal);
    field.value = "";
    await result;
    if (attempt !== wordAttempt) return;
    await checkDevice();
    if (!trusted) note.textContent = "Gerätebestätigung steht noch aus. Warte kurz oder wähle eine andere Methode.";
  } catch (error) {
    if (attempt === wordAttempt) note.textContent = wordVerificationHint(error);
  } finally {
    if (attempt === wordAttempt) {
      wordAttempt = null;
      field.disabled = $("word-submit").disabled = false;
      field.focus();
    }
  }
};

async function confirmWithDevice(method) {
  if (!liveReady || trusted || $("verify-emoji").disabled) return;
  const buttons = $("verify").querySelectorAll("button");
  for (const button of buttons) button.disabled = true;
  status("Geräte und Schlüssel werden geprüft …");
  let request;
  try {
    request = await requestDeviceConfirmation(client);
    if (request && (!liveReady || trusted)) {
      await request.cancel();
      return;
    }
    if (request) await compareDevices(request,method);
    await checkDevice();
    if (!trusted) status("Bestätigung ausstehend. Schließe die Verifizierung auf dem anderen Gerät ab.");
  } catch (error) {
    if (!trusted && !$("verify").hidden && !$("connection-prompt").hidden) {
      status(verificationHint(error,error?.verificationCode || request?.cancellationCode,Boolean(request)));
    }
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}
$("verify-emoji").onclick = () => confirmWithDevice(sasMethod);
$("verify-qr").onclick = () => confirmWithDevice(scanMethod);
async function compareDevices(request,method) {
  const dialog = $("compare");
  const qr = $("verification-qr");
  const note = $("verification-note");
  const fallback = $("verify-with-emoji");
  const yes = $("yes");
  const no = $("no");
  const symbols = $("symbols");
  $("verification-title").textContent = method === sasMethod ? "Emojis vergleichen" : "QR-Code scannen";
  note.textContent = "Nimm die Anfrage im offiziellen ByCS-Messenger auf deinem bereits verifizierten Gerät an.";
  symbols.textContent = "";
  qr.hidden = fallback.hidden = yes.hidden = symbols.hidden = true;
  no.textContent = "Abbrechen";
  dialog.showModal();
  let changed, closed = false;
  fallback.disabled = false;
  await new Promise((resolve,reject) => {
    let prepared = false;
    let verifying = false;
    function cancel(event) {
      event?.preventDefault();
      reject(Object.assign(new Error("Abgebrochen"),{verificationCode:"m.user"}));
    }
    no.onclick = cancel;
    dialog.oncancel = cancel;

    async function verify(verifier) {
      if (verifying || closed) return;
      verifying = true;
      qr.hidden = fallback.hidden = true;
      note.textContent = "Verifizierung läuft …";
      function confirm(label,message,callback) {
        note.textContent = message;
        yes.textContent = label;
        yes.hidden = false;
        yes.onclick = () => {
          yes.hidden = true;
          note.textContent = "Verifizierung läuft …";
          Promise.resolve().then(callback).catch(reject);
        };
      }
      function compareEmoji(sas) {
        $("verification-title").textContent = "Emojis vergleichen";
        symbols.textContent = sas.sas.emoji?.map(pair => pair[0]).join(" ") || sas.sas.decimal.join(" · ");
        symbols.hidden = false;
        no.textContent = "Stimmt nicht überein";
        no.onclick = () => sas.mismatch();
        confirm("Stimmt überein","Vergleiche die Reihenfolge auf beiden Geräten.",() => sas.confirm());
      }
      function confirmScan(callbacks) {
        confirm("Scan bestätigen","Bestätige, dass du den Code mit deinem anderen Gerät gescannt hast.",() => callbacks.confirm());
      }
      verifier.on("show_sas",compareEmoji);
      verifier.on("show_reciprocate_qr",confirmScan);
      const sas = verifier.getShowSasCallbacks();
      const scan = verifier.getReciprocateQrCodeCallbacks();
      if (sas) compareEmoji(sas);
      else if (scan) confirmScan(scan);
      try { await verifier.verify(); resolve(); }
      finally {
        verifier.off("show_sas",compareEmoji);
        verifier.off("show_reciprocate_qr",confirmScan);
      }
    }

    const startEmoji = async () => {
      fallback.disabled = true;
      fallback.hidden = qr.hidden = true;
      note.textContent = "Vergleich wird gestartet …";
      try { await verify(await request.startVerification(sasMethod)); }
      catch (error) { reject(error); }
      finally { fallback.disabled = false; }
    };
    fallback.onclick = startEmoji;
    changed = async () => {
      if (request.phase === VerificationPhase.Cancelled) {
        reject(Object.assign(new Error("Abgebrochen"),{verificationCode:request.cancellationCode}));
        return;
      }
      if (request.phase === VerificationPhase.Done) { resolve(); return; }
      try {
        if (request.phase === VerificationPhase.Started && request.verifier) {
          await verify(request.verifier);
          return;
        }
        if (request.phase !== VerificationPhase.Ready || prepared) return;
        prepared = true;
        // The Rust SDK advertises peer capabilities through this method.
        // Its VerificationRequest.methods getter throws at runtime.
        const supportsSas = request.otherPartySupportsMethod(sasMethod);
        if (method === sasMethod && supportsSas) {
          await startEmoji();
          return;
        }
        if (method === sasMethod) {
          note.textContent = "Dieses Gerät unterstützt keinen Emoji-Vergleich. Wähle eine andere Methode.";
          no.textContent = "Andere Methode";
          return;
        }
        if (request.otherPartySupportsMethod(scanMethod)) {
          const bytes = await request.generateQRCode().catch(() => undefined);
          if (!closed && bytes && request.phase === VerificationPhase.Ready) {
            const {default:encoder} = await import("qrcode");
            if (closed || request.phase !== VerificationPhase.Ready) return;
            await encoder.toCanvas(qr,[{data:Uint8Array.from(bytes),mode:"byte"}],{
              width:240, margin:4, errorCorrectionLevel:"M"
            });
            if (closed || request.phase !== VerificationPhase.Ready) return;
            qr.hidden = false;
            fallback.hidden = !supportsSas;
            note.textContent = "Scanne diesen QR-Code mit dem bereits verifizierten ByCS-Gerät.";
            return;
          }
        }
        if (closed || request.phase !== VerificationPhase.Ready) return;
        if (supportsSas) {
          fallback.hidden = false;
          note.textContent = "Für diese Sitzung ist kein QR-Code verfügbar. Vergleiche stattdessen Emojis.";
        } else {
          note.textContent = "Mit diesem Gerät ist hier keine gemeinsame Verifizierungsmethode verfügbar.";
        }
      } catch (e) { reject(e); }
    };
    request.on("change",changed);
    changed();
  }).finally(() => {
    closed = true;
    request.off("change",changed);
    yes.onclick = no.onclick = fallback.onclick = dialog.oncancel = null;
    symbols.textContent = "";
    dialog.close();
    qr.getContext("2d")?.clearRect(0,0,qr.width,qr.height);
    if (request.pending && request.phase !== VerificationPhase.Cancelled) request.cancel().catch(() => {});
  });
}
async function start() {
  let auth = readSession(sessionStorage.getItem(sessionKey)) || readRememberedSession();
  const remember = sessionStorage.getItem(rememberChoiceKey) !== "false";
  if (params.has("loginToken")) {
    showConnection("Chats werden geladen","Die ByCS-Anmeldung wird abgeschlossen …");
    const nonce = sessionStorage.getItem("custom-bycs.login");
    sessionStorage.removeItem("custom-bycs.login");
    if (!nonce || params.get("state") !== nonce) throw new Error("Anmeldung erneut starten.");
    const reply = await createClient({baseUrl:server}).loginWithToken(params.get("loginToken"));
    auth = {userId:reply.user_id,deviceId:reply.device_id,accessToken:reply.access_token};
  }
  if (!auth) {
    $("login-prompt").hidden = false;
    status("Melde dich mit deinem Schulkonto an, um deine Chats zu öffnen.");
    showUpdates();
    return;
  }
  const saved = saveSession(auth,remember);
  if (!await lockDevice(auth.deviceId)) {
    showConnection("Sitzung in einem anderen Tab geöffnet","Schließe den anderen Tab. Dieser Tab verbindet sich anschließend automatisch.");
    await lockDevice(auth.deviceId,true);
  }
  client = createClient({baseUrl:server,...auth,cryptoCallbacks:recovery.cryptoCallbacks,timelineSupport:true,
    verificationMethods:[sasMethod,"m.qr_code.show.v1","m.reciprocate.v1"]});
  $("logout").hidden = false;
  showConnection("Chats werden geladen","Die verschlüsselte ByCS-Sitzung wird geöffnet …");
  $("retry-connection").onclick = () => {
    if (liveReady && client.retryImmediately()) showConnection("Verbindung wird aufgebaut","Die gespeicherte ByCS-Sitzung wird erneut verbunden …");
    else location.reload();
  };
  startupTimer = setTimeout(() => {
    if (trusted || $("connection-prompt").hidden || !$("verify").hidden) return;
    status("Das Laden dauert länger. Prüfe deine Verbindung oder versuche es erneut.");
    $("retry-connection").hidden = false;
  },15000);
  const cache = remember && saved ? installHistoryCache(client,siteDirectory,cacheAllowed).catch(() => undefined) : null;
  if (remember && saved) {
    archive = createLocalArchive(siteDirectory,client,archiveError);
    setAvatarArchive(client,archive);
    archive.ready.then(scanArchive);
    for (const type of [RoomEvent.Timeline,RoomEvent.LocalEchoUpdated,MatrixEventEvent.Decrypted,MatrixEventEvent.Replaced])
      client.on(type,archiveEvent);
  }
  await client.initRustCrypto({cryptoDatabasePrefix:"custom-bycs-" + auth.deviceId});
  historyCache = await cache;
  status("Chatliste wird mit ByCS abgeglichen …");
  client.on(ClientEvent.Sync,(state,previous,data) => {
    // Cached membership alone must never unlock the UI.
    if (data?.fromCache) return;
    if (state === SyncState.Error && data?.error?.errcode === "M_UNKNOWN_TOKEN") {
      stopSession();
      trusted = false;
      historyCache?.clear().catch(() => {});
      archive?.clear().catch(archiveError);
      client.store?.deleteAllData().catch(() => {});
      forgetSession();
      $("logout").hidden = true;
      $("connection-prompt").hidden = true;
      $("login-prompt").hidden = false;
      status("ByCS hat diese Sitzung beendet. Melde dich erneut an.");
      render();
      return;
    }
    if (state === SyncState.Prepared ||
        state === SyncState.Syncing && (!liveReady || [SyncState.Error,SyncState.Reconnecting,SyncState.Catchup].includes(previous))) {
      liveReady = true;
      checkDevice().then(() => {
        if (trusted) chatHistory.resume();
        if (!saved) status("Diese Sitzung bleibt nur in diesem Tab erhalten. Der Browser hat das Speichern abgelehnt.");
      }).catch(() => {
        showConnection("Geräteprüfung fehlgeschlagen","Verbinde dich erneut, um die Chatliste zu öffnen.");
        $("retry-connection").hidden = false;
      });
    }
    if (state === SyncState.Error && state !== previous) {
      showConnection("Verbindung unterbrochen","ByCS verbindet sich automatisch erneut.");
      $("retry-connection").hidden = false;
    }
    if (state !== previous) queueRender();
  });
  function trustChanged() {
    if (!liveReady) return;
    checkDevice().catch(() => { trusted = false; render(); });
  }
  client.on("crypto.devicesUpdated",users => { if (users.includes(auth.userId)) trustChanged(); });
  client.on("userTrustStatusChanged",id => { if (id === auth.userId) trustChanged(); });
  client.on(RoomEvent.MyMembership,room => {
    if (room.getMyMembership() !== "join") {
      deletedMessages.forget(room);
      archive?.forget(room.roomId).catch(archiveError);
    }
    leftBeforeSync.delete(room);
    queueRender();
  });
  for (const event of [RoomEvent.Timeline,RoomEvent.TimelineReset,RoomEvent.Receipt,RoomEvent.Redaction,
    RoomEvent.RedactionCancelled,RoomEvent.LocalEchoUpdated,RoomEvent.Name,
    RoomStateEvent.Events,ClientEvent.AccountData,MatrixEventEvent.Decrypted]) {
    client.on(event,queueRender);
  }
  client.on(ClientEvent.Room,room => {
    deletedMessages.watch(room);
    room.on(RoomEvent.UnreadNotifications,queueRender);
    queueRender();
  });
  client.on(RoomMemberEvent.Typing,(_event,member) => {
    if (member.roomId === active?.roomId) renderTyping();
    typingAlerts.update(member);
  });
  await client.startClient({initialSyncLimit:1,threadSupport:true});
}
window.addEventListener("bycs-preferences",() => {
  if (document.documentElement.dataset.typing === "off") stopTyping();
  if (trusted) render();
});
start().catch(() => {
  stopSession();
  $("connection-prompt").hidden = true;
  $("login-prompt").hidden = false;
  status("Verbindung fehlgeschlagen. Prüfe den Webzugang und lade die Seite erneut.");
});

installAccountSettings(() => trusted ? client : null,recovery.open,typingAlerts,() => archive,() => {
  if (!archive.enabled()) deletedMessages.clear();
  clearAvatars();
  for (const room of client.getRooms()) rows.delete(room);
  scanArchive();
  render(false);
});
