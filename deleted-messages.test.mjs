import test from "node:test";
import assert from "node:assert/strict";
import { createClient, MatrixEvent, Room } from "matrix-js-sdk";
import { createDeletedMessages } from "./deleted-messages.mjs";
import { passwordEvent } from "./password-messages.mjs";
import { sealRecord, readRecord } from "./local-archive.mjs";

const userId = "@me:test", roomId = "!chat:test";
function setup(t) {
  const client = createClient({baseUrl:"https://example.invalid",userId});
  t.after(() => client.stopClient());
  const room = new Room(roomId,client,userId);
  client.store.storeRoom(room);
  const cache = createDeletedMessages(() => true,e => e.getContent().body);
  const event = (id,type = "m.room.message",content = {body:"Hallo"}) =>
    new MatrixEvent({room_id:roomId,event_id:id,sender:userId,type,content,origin_server_ts:20});
  const remove = e => e.makeRedacted(event("$delete","m.room.redaction",{}),room);
  return {room,cache,event,remove,client};
}

test("Initial messages survive SDK redaction in memory without modifying Matrix data",t => {
  const {room,cache,event,remove} = setup(t);
  const e = event("$initial");
  e.makeEncrypted("m.room.encrypted",{ciphertext:"opaque"},"","");
  room.getLiveTimeline().getEvents().push(e);
  cache.watch(room);
  assert.equal(cache.get(room,e),undefined);
  remove(e);
  assert.equal(e.getType(),"m.room.encrypted");
  assert.deepEqual(e.getContent(),{});
  assert.equal(cache.get(room,e).text,"Hallo");
  assert.equal(cache.get(room,event("$initial")),undefined);
  cache.forget(room);
  assert.equal(cache.get(room,e),undefined);
});

test("Live SDK events retain the last edit and clear on logout",t => {
  const {room,cache,event,remove,client} = setup(t);
  cache.watch(room);
  const e = client.getEventMapper()(event("$live").event);
  e.makeReplaced(event("$edit","m.room.message",{"m.new_content":{body:"Korrektur"}}));
  remove(e);
  assert.equal(cache.get(room,e).text,"Korrektur");
  cache.clear();
  assert.equal(cache.get(room,e),undefined);
});

test("Do not retain protected text, reactions, edit events or unavailable bodies",t => {
  const {room,cache,event,remove} = setup(t);
  const events = [event("$secret",passwordEvent),event("$reaction","m.reaction"),
    event("$edit","m.room.message",{body:"* edit","m.relates_to":{rel_type:"m.replace",event_id:"$1"}})];
  events[0].makeEncrypted("m.room.encrypted",{},"","");
  events[1].makeEncrypted("m.room.encrypted",{},"","");
  const missing = event("$missing","m.room.encrypted",{ciphertext:"opaque"});
  room.getLiveTimeline().getEvents().push(...events,missing);
  cache.watch(room);
  for (const e of events) {
    remove(e);
    assert.equal(cache.get(room,e).skip,true);
    assert.equal(cache.get(room,e).text,null);
  }
  remove(missing);
  assert.equal(cache.get(room,missing).text,null);
});

test("A moved thread reply stays in the correct thread once, in chronological order",t => {
  const {room,cache,event,remove} = setup(t);
  const e = event("$reply");
  const before = event("$before"),after = event("$after");
  before.event.origin_server_ts = 10;
  after.event.origin_server_ts = 30;
  room.getLiveTimeline().getEvents().push(e);
  e.setThreadId("$root");
  cache.watch(room);
  remove(e);
  assert.deepEqual(cache.threadReplies(room,"$root",[before,after]),[before,e,after]);
  assert.deepEqual(cache.threadReplies(room,"$root",[e]),[e]);
  assert.deepEqual(cache.threadReplies(room,"$other",[]),[]);
});

test("Device archive round trip binds a record to its session, room, event and sender",async () => {
  const key = await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const context = ["device",["message",roomId,"$id"],userId];
  const text = new TextEncoder().encode("Grüße 🫶");
  const record = await sealRecord(key,context,text);
  assert.deepEqual(new Uint8Array(await readRecord(key,context,record)),text);
  for (const other of [["other",context[1],userId],["device",["message","!other:test","$id"],userId],
    ["device",["message",roomId,"$other"],userId],["device",context[1],"@other:test"]]) {
    await assert.rejects(readRecord(key,other,record));
  }
});

test("Store displayed text once, update on edits and omit unverified and protected messages",t => {
  const {room,event} = setup(t);
  let allowed = false;
  const writes = [];
  const archive = {enabled:()=>true,saveMessage:(...args)=>writes.push(args)};
  const cache = createDeletedMessages(()=>allowed,()=>"Hallo [Spoiler]",{
    archive:()=>archive,allowed:()=>true,reactions:()=>"👍 × 2"
  });
  const e = event("$normal");
  const hidden = event("$hidden",passwordEvent);
  for (const item of [e,hidden]) item.makeEncrypted("m.room.encrypted",{},"","");
  room.getLiveTimeline().getEvents().push(e,hidden);
  cache.watch(room);
  assert.equal(writes.length,0);
  allowed = true;
  cache.scan(room);
  cache.scan(room);
  assert.deepEqual(writes,[[roomId,"$normal",userId,{
    text:"Hallo [Spoiler]",thread:undefined,skip:false,time:20,reactions:"👍 × 2"
  }]]);
  e.makeReplaced(event("$edit","m.room.message",{"m.new_content":{body:"Aktuell"}}));
  cache.remember(room,e);
  assert.equal(writes.length,2);
});

test("A delayed archive read cannot restore content after leaving the room",async t => {
  const {room,event,remove} = setup(t);
  const e = event("$saved");
  e.makeEncrypted("m.room.encrypted",{},"","");
  remove(e);
  let finish;
  const archive = {enabled:()=>true,message:()=>new Promise(resolve=>{finish=resolve;})};
  const cache = createDeletedMessages(()=>true,()=>"",{
    archive:()=>archive,allowed:()=>true,refresh:()=>assert.fail("Unexpected restore")
  });
  cache.remember(room,e);
  cache.forget(room);
  finish({text:"Hallo"});
  await Promise.resolve();
  assert.equal(cache.get(room,e),undefined);
});
