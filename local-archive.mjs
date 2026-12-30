const encoder = new TextEncoder();
const decoder = new TextDecoder();

function open(name) {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(name,1);
    request.onupgradeneeded = () => request.result.createObjectStore("items");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function transaction(db,mode,run) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("items",mode);
    const request = run(tx.objectStore("items"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

// Each record is bound to the session, room, event and sender. Only a
// non-extractable CryptoKey is structured-cloned into the browser database.
export async function sealRecord(key,context,data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const algorithm = {name:"AES-GCM",iv,additionalData:encoder.encode(JSON.stringify(context))};
  return {iv,ciphertext:await crypto.subtle.encrypt(algorithm,key,data)};
}

export function readRecord(key,context,record) {
  const algorithm = {name:"AES-GCM",iv:record.iv,additionalData:encoder.encode(JSON.stringify(context))};
  return crypto.subtle.decrypt(algorithm,key,record.ciphertext);
}

export function createLocalArchive(scope,client,report) {
  const name = "bycs-archive-v1-"+JSON.stringify([scope,client.getUserId(),client.getDeviceId()]);
  let db, key, closed = false, change = 0;
  const versions = new Map(), pending = new Map();
  const ready = (async () => {
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return;
    db = await open(name);
    const stored = await transaction(db,"readonly",store => store.get("key"));
    // A missing entry is the default for remembered sessions, including
    // existing 1.1.17 databases. Explicitly disabled sessions store false.
    if (closed || change) return;
    if (stored === undefined) await activate(change);
    else if (stored !== false) key = stored;
  })().catch(() => { db?.close(); db = null; });

  function enabled() { return Boolean(!closed && key); }
  async function activate(token) {
    const next = await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    if (closed || token !== change) return;
    // On first use, never replace a key another tab has just installed.
    await transaction(db,"readwrite",store => token === 0 ? store.add(next,"key") : store.put(next,"key"));
    if (!closed && token === change) key = next;
  }
  async function setEnabled(value) {
    const token = ++change;
    await ready;
    if (!db || closed || token !== change) throw new Error("Storage unavailable");
    if (value) {
      if (!key) await activate(token);
    } else {
      const previous = key;
      key = undefined;
      try {
        await transaction(db,"readwrite",store => {
          store.clear();
          return store.put(false,"key");
        });
      } catch (error) {
        if (!closed && token === change) key = previous;
        throw error;
      }
    }
  }
  function save(id,identity,data) {
    if (!enabled()) return;
    const current = key, version = versions.get(id[1]);
    const ref = JSON.stringify(id);
    // A slow write of an older edit must never overwrite a later edit.
    const task = sealRecord(current,[name,id,identity],data).then(record => {
      if (!closed && key === current && versions.get(id[1]) === version && pending.get(ref) === task)
        return transaction(db,"readwrite",store => store.put(record,id));
    }).catch(report).finally(() => {
      if (pending.get(ref) === task) pending.delete(ref);
    });
    pending.set(ref,task);
    return task;
  }
  async function load(id,identity) {
    if (!enabled()) return;
    const current = key, version = versions.get(id[1]);
    await pending.get(JSON.stringify(id));
    const record = await transaction(db,"readonly",store => store.get(id));
    if (!record) return;
    const bytes = await readRecord(current,[name,id,identity],record);
    if (key === current && !closed && versions.get(id[1]) === version) return bytes;
  }
  async function forget(roomId) {
    versions.set(roomId,(versions.get(roomId) || 0)+1);
    await ready;
    if (!db || closed) return;
    const range = IDBKeyRange.bound(["message",roomId],["message",roomId,[]]);
    await transaction(db,"readwrite",store => store.delete(range));
  }
  async function clear() {
    closed = true;
    key = undefined;
    await ready;
    try {
      if (db) await transaction(db,"readwrite",store => store.clear());
    } finally { db?.close(); }
  }
  return {
    ready,enabled,setEnabled,available:() => Boolean(db && !closed),clear,forget,
    saveMessage(roomId,id,sender,value) {
      return save(["message",roomId,id],sender,encoder.encode(JSON.stringify(value)));
    },
    async message(roomId,id,sender) {
      const bytes = await load(["message",roomId,id],sender);
      if (bytes) return JSON.parse(decoder.decode(bytes));
    },
    saveAvatar(mxc,bytes) { return save(["avatar",mxc],null,bytes); },
    avatar:mxc => load(["avatar",mxc],null)
  };
}
