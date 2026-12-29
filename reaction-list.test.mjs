import test from "node:test";
import assert from "node:assert/strict";
import { createClient, EventStatus, MatrixEvent, Room, RoomEvent } from "matrix-js-sdk";
import { loadReactionPage, reactionPeople, reactionsFor, removeLoadedReaction } from "./reaction-list.mjs";

const self = "@me:test", alex = "@alex:test", other = "@alex2:test";
const roomId = "!class:test";
const target = new MatrixEvent({room_id:roomId,event_id:"$msg",type:"m.room.message",sender:alex,content:{body:"Hallo"}});
function reaction(event_id,sender,key,id="$msg") {
  return new MatrixEvent({room_id:roomId,event_id,sender,type:"m.reaction",
    content:{"m.relates_to":{rel_type:"m.annotation",event_id:id,key}}});
}

test("Groups by account, keeps multiple emojis and distinguishes identical names",() => {
  const failed = reaction("$f",other,"❌");
  failed.status = EventStatus.NOT_SENT;
  const removed = reaction("$r",self,"👀");
  removed.isRedacted = () => true;
  const events = [reaction("$1",alex,"👍"),reaction("$2",other,"👍"),reaction("$3",alex,"👍"),
    reaction("$4",self,"🎉"),reaction("$5",alex,"🎉"),failed,removed];
  const room = {getMember:()=>({name:"Alex"}),relations:{getChildEventsForEvent:()=>({getRelations:()=>events})}};
  const groups = reactionsFor(room,"$msg");
  assert.deepEqual(reactionPeople(room,groups,self),[
    {id:self,name:"Du",emojis:["🎉"]},
    {id:alex,name:"Alex",emojis:["👍","🎉"]},
    {id:other,name:"Alex",emojis:["👍"]}
  ]);
  assert.equal(reactionPeople(room,groups,self,"👍").length,2);
  assert.deepEqual(reactionPeople(room,groups,self,"❌"),[]);
});

test("Matrix SDK loads older reactions, ignores other messages and handles overlapping pages",async t => {
  const client = createClient({baseUrl:"https://matrix.example.invalid",userId:self,
    fetchFn:async () => { throw new Error("Offline test"); }});
  t.after(() => client.stopClient());
  const room = new Room(roomId,client,self);
  const first = reaction("$1",alex,"👍");
  const extra = reaction("$2",other,"🫶");
  const wrong = reaction("$3",other,"😎","$unrelated");
  client.fetchRoomEvent = async () => target.event;
  client.fetchRelations = async (rid,eid,type,kind,opts) => {
    assert.deepEqual([rid,eid,type,kind],[roomId,"$msg","m.annotation","m.reaction"]);
    return {chunk:(opts.from ? [first,extra] : [first,wrong]).map(e=>e.event),next_batch:"page2"};
  };
  const next = await loadReactionPage(client,room,target,undefined,()=>true);
  assert.equal(next,"page2");
  assert.equal(reactionsFor(room,"$unrelated").size,0);
  await loadReactionPage(client,room,target,next,()=>false);
  assert.equal(reactionsFor(room,"$msg").size,1);
  assert.equal(await loadReactionPage(client,room,target,next,()=>true),null);
  assert.equal(reactionsFor(room,"$msg").size,2);
  assert.equal(room.relations.getChildEventsForEvent("$msg","m.annotation","m.reaction").getRelations().length,2);
  assert.equal(reactionPeople(room,reactionsFor(room,"$msg"),self,"🫶")[0].name,other);
});

test("Removing older reactions updates the list even outside the room timeline",async t => {
  const client = createClient({baseUrl:"https://matrix.example.invalid",userId:self,
    fetchFn:async () => { throw new Error("Offline test"); }});
  t.after(() => client.stopClient());
  const room = new Room(roomId,client,self);
  client.relations = async () => ({events:[reaction("$a",alex,"👍"),reaction("$b",self,"👍")]});
  await loadReactionPage(client,room,target,undefined,()=>true);
  await loadReactionPage(client,room,target,undefined,()=>true);
  assert.equal(reactionsFor(room,"$msg").get("👍").size,2);
  const redaction = new MatrixEvent({room_id:roomId,event_id:"$del",type:"m.room.redaction",
    sender:alex,redacts:"$a",content:{}});
  room.emit(RoomEvent.Timeline,redaction,room,false,false,{});
  assert.deepEqual([...reactionsFor(room,"$msg").get("👍").keys()],[self]);
  await removeLoadedReaction(room,"$b");
  assert.equal(reactionsFor(room,"$msg").size,0);
});
