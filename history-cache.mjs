import { IndexedDBStore, RoomEvent } from "matrix-js-sdk";

// Keep pagination separate from the SDK sync snapshot. Only the exact server
// cursor for the same room and device may continue the current timeline.
export function cacheablePage(page,roomId) {
  return Array.isArray(page?.chunk) && page.chunk.length > 0 &&
    page.chunk.every(e => {
      if (!e?.event_id || e.room_id && e.room_id !== roomId || typeof e.type !== "string") return false;
      if (e.type === "m.room.message" || e.content?.body !== undefined) return false;
      if (e.type === "m.room.redaction" || e.type === "m.reaction") return true;
      if (typeof e.state_key === "string" && e.type.startsWith("m.room.")) return true;
      return e.type === "m.room.encrypted" && typeof e.content?.ciphertext === "string";
    });
}

function bounded(promise,ms) {
  let timer;
  const timeout = new Promise((_,reject) => { timer = setTimeout(() => reject(new Error("Storage timeout")),ms); });
  return Promise.race([promise,timeout]).finally(() => clearTimeout(timer));
}

function openPages(factory,name) {
  return new Promise((resolve,reject) => {
    const request = factory.open(name,1);
    request.onupgradeneeded = () => request.result.createObjectStore("pages");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function operation(db,mode,run) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("pages",mode);
    const request = run(tx.objectStore("pages"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export function attachPageCache(client,db,allowed) {
  const fetchPage = client.createMessagesRequest.bind(client);
  const versions = new Map();
  let closed = false;
  function invalidate(room) {
    if (closed || !room) return;
    const id = room.roomId;
    versions.set(id,(versions.get(id) || 0)+1);
    const range = IDBKeyRange.bound([id],[id,[]]);
    operation(db,"readwrite",store => store.delete(range)).catch(() => {});
  }
  client.on(RoomEvent.Timeline,(event,room,older) => {
    if (!older && event.getType() === "m.room.redaction") invalidate(room);
  });
  client.on(RoomEvent.Redaction,(_event,room) => invalidate(room));
  client.on(RoomEvent.TimelineReset,(room,set) => {
    if (room && set === room.getUnfilteredTimelineSet()) invalidate(room);
  });
  client.on(RoomEvent.MyMembership,room => {
    if (room.getMyMembership() !== "join") invalidate(room);
  });

  // Let the SDK map, decrypt and merge every event, including cache hits.
  client.createMessagesRequest = async (...args) => {
    const [id,from,limit,dir,filter] = args;
    const room = client.getRoom(id);
    const network = () => fetchPage(...args);
    if (closed || dir !== "b" || !from || filter || !allowed(room) ||
        room.getLiveTimeline().getPaginationToken("b") !== from) return network();
    const version = versions.get(id);
    const valid = () => !closed && versions.get(id) === version && allowed(room);
    const key = [id,from,limit ?? 30];
    try {
      const page = await bounded(operation(db,"readonly",store => store.get(key)),350);
      if (valid() && cacheablePage(page,id)) return page;
    } catch { /* Storage is optional. */ }
    const page = await network();
    if (valid() && cacheablePage(page,id)) {
      // Capture the original Matrix envelopes before the SDK processes them.
      const {chunk,start,end,state} = page;
      operation(db,"readwrite",store => store.put({chunk,start,end,state},key)).catch(() => {});
    }
    return page;
  };
  return {
    invalidate,
    close() { closed = true; db.close(); }
  };
}

export async function installHistoryCache(client,scope,allowed) {
  const memory = client.store;
  const factory = globalThis.indexedDB;
  if (!factory || !memory) return;
  const name = "bycs-history-v1-"+JSON.stringify([scope,client.getUserId(),client.getDeviceId()]);
  const sync = new IndexedDBStore({indexedDB:factory,dbName:name});
  client.store = sync;
  const pageName = name+"-pages";
  const opening = openPages(factory,pageName).catch(() => null);
  const starting = sync.startup();
  let pages;
  try {
    const [,db] = await bounded(Promise.all([starting,opening]),2500);
    if (db) pages = attachPageCache(client,db,allowed);
  } catch {
    client.store = memory;
    opening.then(db => db?.close());
    starting.then(() => sync.destroy()).catch(() => {});
  }
  return {
    invalidate(room) { pages?.invalidate(room); },
    async clear() {
      pages?.close();
      await bounded(new Promise((resolve,reject) => {
        const request = factory.deleteDatabase(pageName);
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
      }),1500).catch(() => {});
      if (client.store !== sync) sync.deleteAllData().catch(() => {});
    }
  };
}
