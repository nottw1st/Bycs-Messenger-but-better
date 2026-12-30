// Fetch the original through the user's homeserver. A server-generated
// thumbnail may contain only the first frame of an animated avatar.
export const avatarTypes = ["image/png","image/jpeg","image/webp","image/gif"];
const cache = new Map();
const targets = new WeakMap();
const archives = new WeakMap();
export function setAvatarArchive(client,archive) { archives.set(client,archive); }
const waiting = new Set();
let cleanupQueued = false;
export const maxAvatarBytes = 10*1024*1024;
let session;
let controller = new AbortController();
let bytes = 0;

export function clearAvatars() {
  observer.disconnect();
  waiting.clear();
  controller.abort();
  controller = new AbortController();
  for (const item of cache.values()) if (item.url) URL.revokeObjectURL(item.url);
  cache.clear();
  bytes = 0;
  session = null;
}

async function download(client,mxc,signal) {
  const url = client.mxcUrlToHttp(mxc,undefined,undefined,undefined,false,false,true);
  if (!url || new URL(url).origin !== new URL(client.getHomeserverUrl()).origin) return;
  const response = await fetch(url,{
    headers:{Authorization:"Bearer "+client.getAccessToken()},redirect:"error",credentials:"omit",signal
  });
  if (!response.ok || Number(response.headers.get("content-length")) > maxAvatarBytes) {
    await response.body?.cancel();
    return;
  }
  const reader = response.body.getReader();
  let length = 0;
  const chunks = [];
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxAvatarBytes) { await reader.cancel(); return; }
    chunks.push(value);
  }
  return imageBlob(new Blob(chunks));
}

// Validate cached media the same way as newly fetched bytes.
async function imageBlob(blob) {
  if (blob.size > maxAvatarBytes) return;
  const head = String.fromCharCode(...new Uint8Array(await blob.slice(0,12).arrayBuffer()));
  const type = head.startsWith("GIF87a") || head.startsWith("GIF89a") ? "image/gif" :
    head.startsWith("\x89PNG\r\n\x1a\n") ? "image/png" :
    head.startsWith("RIFF") && head.slice(8,12) === "WEBP" ? "image/webp" :
    head.startsWith("\xff\xd8") ? "image/jpeg" : null;
  if (type) return blob.slice(0,blob.size,type);
}

async function cachedAvatar(client,mxc,signal) {
  const archive = archives.get(client);
  if (archive) await archive.ready;
  if (signal.aborted) return;
  if (!archive?.enabled()) return download(client,mxc,signal);
  try {
    const bytes = await archive.avatar(mxc);
    if (bytes) {
      const cached = await imageBlob(new Blob([bytes]));
      if (cached) return cached;
    }
  } catch { /* Retry through the authenticated media endpoint. */ }
  if (signal.aborted) return;
  const blob = await download(client,mxc,signal);
  if (blob && !signal.aborted) {
    const bytes = await blob.arrayBuffer();
    if (!signal.aborted) archive.saveAvatar(mxc,bytes);
  }
  return blob;
}

async function show(target) {
  const mxc = targets.get(target);
  if (!session || !target.isConnected || !mxc) return;
  let entry = cache.get(mxc);
  if (!entry || entry.retryAt <= Date.now()) {
    entry = {};
    cache.set(mxc,entry);
    entry.ready = cachedAvatar(session,mxc,controller.signal).then(blob => {
      if (!blob || cache.get(mxc) !== entry) return;
      entry.url = URL.createObjectURL(blob);
      entry.size = blob.size;
      bytes += blob.size;
    }).catch(() => { /* Keep initials when media is unavailable. */ }).finally(() => {
      if (cache.get(mxc) !== entry) return;
      if (!entry.url) entry.retryAt = Date.now()+60000;
      for (const [id,old] of cache) {
        if (cache.size <= 100 && bytes <= 32*1024*1024) break;
        if (old === entry || (!old.url && !old.retryAt)) continue;
        if (old.url) URL.revokeObjectURL(old.url);
        bytes -= old.size || 0;
        cache.delete(id);
      }
    });
  }
  await entry.ready;
  if (!entry.url || !target.isConnected || targets.get(target) !== mxc) return;
  const image = new Image();
  image.alt = "";
  image.onload = () => {
    if (target.isConnected && targets.get(target) === mxc && cache.get(mxc) === entry) target.replaceChildren(image);
  };
  image.src = entry.url;
}

const observer = new IntersectionObserver(entries => {
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting && target.isConnected) continue;
    observer.unobserve(target);
    waiting.delete(target);
    if (isIntersecting) show(target);
  }
});

// Sync replaces the old room rows and bubbles, even those outside the viewport.
function cleanup() {
  cleanupQueued = false;
  for (const target of waiting) {
    if (target.isConnected) continue;
    observer.unobserve(target);
    waiting.delete(target);
  }
}

export function avatar(target,client,mxc) {
  if (client !== session) { clearAvatars(); session = client; }
  targets.delete(target);
  observer.unobserve(target);
  waiting.delete(target);
  if (client && typeof mxc === "string" && mxc.startsWith("mxc://")) {
    targets.set(target,mxc);
    waiting.add(target);
    observer.observe(target);
  }
  if (!cleanupQueued && waiting.size) {
    cleanupQueued = true;
    queueMicrotask(cleanup);
  }
  return target;
}

export function roomAvatar(room) {
  return room?.getMxcAvatarUrl?.() || room?.getAvatarFallbackMember?.()?.getMxcAvatarUrl?.();
}
