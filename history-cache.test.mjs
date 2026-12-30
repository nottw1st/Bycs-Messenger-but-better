import { test } from "node:test";
import assert from "node:assert/strict";
import { attachPageCache, cacheablePage } from "./history-cache.mjs";

const id = "!room:test";
const event = {event_id:"$1",room_id:id,type:"m.room.encrypted",content:{ciphertext:"wire"}};
const page = {chunk:[event],start:"first",end:"older"};

test("History pages accept encrypted events and room state, never message bodies or other rooms",() => {
  const member = {type:"m.room.member",state_key:"@test:test",event_id:"$member"};
  assert.ok(cacheablePage({chunk:[event,member]},id));
  assert.ok(!cacheablePage(page,"!other:test"));
  for (const bad of [null,{}, {type:"m.room.message",event_id:"$2"}, {...event,content:{body:"text",ciphertext:"wire"}}]) {
    assert.ok(!cacheablePage({chunk:[event,bad]},id));
  }
});

function fixture() {
  const records = new Map(), calls = [];
  let allowed = true;
  const db = {
    transaction() {
      const tx = {objectStore:() => ({
        get:key => ({result:structuredClone(records.get(JSON.stringify(key)))}),
        put:(value,key) => { records.set(JSON.stringify(key),structuredClone(value)); return {}; }
      })};
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
    close() {}
  };
  const client = {
    on() {},
    getRoom:() => ({getLiveTimeline:()=>({getPaginationToken:()=>"first"})}),
    async createMessagesRequest(...args) { calls.push(args); return structuredClone(page); }
  };
  const cache = attachPageCache(client,db,()=>allowed);
  return {calls,cache,records,deny:()=>{allowed=false;},request:client.createMessagesRequest};
}

test("Reuse an exact backward page without retaining subsequent SDK changes",async () => {
  const {request,calls,records} = fixture();
  const result = await request(id,"first",40,"b");
  result.chunk[0].content.body = "decrypted";
  assert.deepEqual((await request(id,"first",40,"b")).chunk,page.chunk);
  assert.equal(calls.length,1);
  assert.equal(records.size,1);
});

test("Other positions, filters, directions, sizes, lost access and logout bypass stored pages",async () => {
  const {request,calls,cache,deny} = fixture();
  await request(id,"first",40,"b");
  await request(id,"other",40,"b");
  await request(id,"first",40,"b",{});
  await request(id,"first",40,"f");
  await request(id,"first",5,"b");
  deny();
  await request(id,"first",40,"b");
  cache.close();
  await request(id,"first",40,"b");
  assert.equal(calls.length,7);
});
