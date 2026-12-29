import test from "node:test";
import assert from "node:assert/strict";
import { createClient, MatrixEvent } from "matrix-js-sdk";
import { createPasswordSession, generatePhrase, passwordEvent } from "./password-messages.mjs";

const room = "!class:test", sender = "@test:test";
const text = "Grüße 👋\n@anna:example.org ||Übung|| <b>Text</b>";

test("Independent password sessions exchange text without a body, previews or pings",async () => {
  const phrase = generatePhrase();
  const writer = await createPasswordSession(room,phrase);
  const reader = await createPasswordSession(room,phrase);
  const first = await writer.seal(sender,text);
  const second = await writer.seal(sender,text);
  assert.deepEqual(Object.keys(first).sort(),["ciphertext","iv","salt","v"]);
  for (const value of [phrase,"Grüße","@anna","<b>"]) assert.equal(JSON.stringify(first).includes(value),false);
  assert.notEqual(first.iv,second.iv);
  assert.notEqual(first.ciphertext,second.ciphertext);
  assert.equal(await reader.read(sender,JSON.parse(JSON.stringify(first))),text);
  assert.equal(await reader.read(sender,second),text);
  const reply = await reader.seal("@anna:example.org","Morgen");
  assert.notEqual(first.salt,reply.salt);
  assert.equal(await writer.read("@anna:example.org",reply),"Morgen");
});

test("Wrong password, room, sender, and changes to a message fail closed",async () => {
  const phrase = generatePhrase();
  const writer = await createPasswordSession(room,phrase);
  const packet = await writer.seal(sender,text);
  const wrong = await createPasswordSession(room,generatePhrase());
  const otherRoom = await createPasswordSession("!else:test",phrase);
  await assert.rejects(wrong.read(sender,packet));
  await assert.rejects(otherRoom.read(sender,packet));
  await assert.rejects(writer.read("@else:test",packet));
  for (const field of ["iv","salt","ciphertext"]) {
    const bytes = Buffer.from(packet[field],"base64");
    bytes[0] ^= 1;
    await assert.rejects(writer.read(sender,{...packet,[field]:bytes.toString("base64")}));
  }
  await assert.rejects(writer.read(sender,null));
  await assert.rejects(writer.read(sender,{}));
  for (const invalid of [{v:2},{iv:""},{salt:42},{ciphertext:"x".repeat(20000)}]) {
    await assert.rejects(writer.read(sender,{...packet,...invalid}));
  }
});

test("Composed and decomposed Unicode passwords interoperate, including maximum length text",async () => {
  const phrase = "übung " + generatePhrase();
  const writer = await createPasswordSession(room,phrase.normalize("NFD"));
  const reader = await createPasswordSession(room,phrase);
  const long = "字".repeat(4000);
  assert.equal(await reader.read(sender,await writer.seal(sender,long)),long);
  await assert.rejects(writer.seal(sender,long+"a"));
  await assert.rejects(writer.seal(sender,"  "));
  await assert.rejects(createPasswordSession(room,"klein"));
  await assert.rejects(createPasswordSession(room," ".repeat(20)));
});

test("Closing also invalidates pending work and previously used keys",async () => {
  const phrase = generatePhrase();
  const writer = await createPasswordSession(room,phrase);
  const packet = await writer.seal(sender,text);
  const pending = writer.read(sender,packet);
  writer.lock();
  await assert.rejects(pending);
  await assert.rejects(writer.seal(sender,text));
  await assert.rejects(writer.read(sender,packet));
  const reader = await createPasswordSession(room,phrase);
  const sending = reader.seal(sender,text);
  reader.lock();
  await assert.rejects(sending);
});

test("Matrix SDK treats this custom room event as encryptable, without adding a chat body",async t => {
  const client = createClient({baseUrl:"https://matrix.example.invalid",userId:sender,
    fetchFn:async () => { throw new Error("Offline test"); }});
  t.after(() => client.stopClient());
  client.sendCompleteEvent = async payload => payload;
  const session = await createPasswordSession(room,generatePhrase());
  const content = await session.seal(sender,text);
  const {eventObject} = await client.sendEvent(room,null,passwordEvent,content);
  const event = new MatrixEvent({...eventObject,sender,room_id:room});
  assert.equal(await client.shouldEncryptEventForRoom(event,{hasEncryptionStateEvent:()=>true}),true);
  assert.equal(event.getContent().body,undefined);
  event.makeEncrypted("m.room.encrypted",{},"test","test");
  assert.equal(event.isEncrypted(),true);
  assert.equal(event.getType(),passwordEvent);
  assert.equal(await session.read(event.getSender(),event.getContent()),text);
});
