import test from "node:test";
import assert from "node:assert/strict";
import { moveChat, orderedIds } from "./chat-order.mjs";

test("A move in a filtered list only reorders its own visible slots",() => {
  const all = ["pin","a","hidden","b","other","c"];
  assert.deepEqual(moveChat(all,["a","b","c"],0,2),["pin","b","hidden","c","other","a"]);
  assert.deepEqual(moveChat(all,["a","b","c"],2,0),["pin","c","hidden","a","other","b"]);
  assert.deepEqual(moveChat(all,["a"],0,0),all);
});

test("Manual order survives activity changes, with new chats first",() => {
  const latest = ["a","new","c","b"];
  assert.deepEqual(orderedIds(latest,["b","left","a","c","a"]),["new","b","a","c"]);
  assert.deepEqual(orderedIds(latest,null),latest);
  assert.deepEqual(orderedIds(latest,"bad data"),latest);
});
