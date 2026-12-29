// This content travels inside a normal encrypted Matrix room event. Only the
// password chat understands the application event, never the main composer.
export const passwordEvent = "io.github.nottw1st.bycs.password_message";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8",{fatal:true});
const version = 1;
const randomBytes = size => crypto.getRandomValues(new Uint8Array(size));
const encode = data => btoa(String.fromCharCode(...new Uint8Array(data)));

function decode(value,min,max = min) {
  if (typeof value !== "string" || value.length > Math.ceil(max/3)*4) throw new Error("Invalid field");
  const bytes = Uint8Array.from(atob(value),char => char.charCodeAt(0));
  if (bytes.length < min || bytes.length > max || encode(bytes) !== value) throw new Error("Invalid encoding");
  return bytes;
}

export function generatePhrase() {
  return encode(randomBytes(18)).replaceAll("+","-").replaceAll("/","_");
}

export async function createPasswordSession(roomId,phrase) {
  if (!roomId || typeof roomId !== "string") throw new Error("Missing room");
  const password = phrase.normalize("NFC");
  if (password.length > 256 || [...password.trim()].length < 16) {
    throw new RangeError("Nimm ein eigenes Passwort mit mindestens 16 Zeichen.");
  }
  const bytes = encoder.encode(password);
  let base;
  try {
    base = await crypto.subtle.importKey("raw",bytes,"PBKDF2",false,["deriveKey"]);
  } finally { bytes.fill(0); }

  // Each writer starts a new key on opening. Reuse that key with a fresh IV
  // per message. Bound the cache and never accept KDF parameters from the room.
  const outgoingSalt = encode(randomBytes(16));
  const keys = new Map();
  function key(salt) {
    if (!base) throw new Error("Locked");
    if (!keys.has(salt)) {
      const params = {name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:decode(salt,16)};
      if (keys.size >= 32) keys.delete(keys.keys().next().value);
      keys.set(salt,crypto.subtle.deriveKey(params,base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]));
    }
    return keys.get(salt);
  }
  function params(sender,iv) {
    if (typeof sender !== "string" || !sender) throw new Error("Missing sender");
    const additionalData = encoder.encode(JSON.stringify([passwordEvent,version,roomId,sender]));
    return {name:"AES-GCM",iv,additionalData,tagLength:128};
  }
  return {
    async seal(sender,text) {
      if (typeof text !== "string" || !text.trim() || text.length > 4000) throw new RangeError("Invalid text");
      const iv = randomBytes(12);
      const data = await crypto.subtle.encrypt(params(sender,iv),await key(outgoingSalt),encoder.encode(text));
      if (!base) throw new Error("Locked");
      return {v:version,salt:outgoingSalt,iv:encode(iv),ciphertext:encode(data)};
    },
    async read(sender,content) {
      if (content?.v !== version) throw new Error("Unknown version");
      const iv = decode(content.iv,12);
      const data = decode(content.ciphertext,17,4000*3+16);
      const clear = await crypto.subtle.decrypt(params(sender,iv),await key(content.salt),data);
      try {
        if (!base) throw new Error("Locked");
        const text = decoder.decode(clear);
        if (text.length > 4000 || !text.trim()) throw new Error("Invalid text");
        return text;
      } finally { new Uint8Array(clear).fill(0); }
    },
    lock() {
      base = null;
      keys.clear();
    }
  };
}
