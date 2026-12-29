import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "matrix-js-sdk";
import { contacts, directChats, existingDirectChat, matchingPeople, roomOptions } from "./chat-creation.mjs";

const self = "@me:test", alex = "@alex:test", other = "@alex2:test";
const member = userId => ({userId,name:"Alex"});
const visible = room => !room.locked;

test("Only suggest peers from accessible chats or the directory, keyed by ID",() => {
  const rooms = [
    {roomId:"!open",getJoinedMembers:()=>[self,alex,alex].map(member)},
    {roomId:"!hidden",getJoinedMembers:()=>[member("@hidden:test")]},
    {roomId:"!pin",locked:true,getJoinedMembers:()=>[member("@locked:test")]}
  ];
  const known = contacts({getUserId:()=>self,getRooms:()=>rooms},visible,new Set(["!hidden"]));
  assert.deepEqual([...known.keys()],[alex]);
  const results = [alex,other,self,"@alex:elsewhere"].map(user_id => ({user_id,display_name:"Alex"}));
  assert.equal(matchingPeople(known,results,self,"Alex",new Map()).length,2);
  assert.deepEqual(matchingPeople(known,results,self,"Alex",new Map([[alex,"Alex"]])),[[other,"Alex"]]);
  assert.deepEqual(matchingPeople(known,[],self,"@ALEX",new Map()),[[alex,"Alex"]]);
});

test("Reject empty, self, outside-server and unnamed group invitations",() => {
  for (const ids of [[],[self],["wrong"],["@alex:test.example"],[alex,other]]) {
    assert.throws(()=>roomOptions(self,ids,"  "),RangeError);
  }
});

test("SDK requests private encrypted rooms with the selected invitees only",async t => {
  const requests = [];
  const client = createClient({baseUrl:"https://matrix.example.invalid",userId:self,accessToken:"offline",
    fetchFn:async (url,options) => {
      requests.push([new URL(url).pathname,JSON.parse(options.body)]);
      return Response.json({room_id:"!room:test"});
    }});
  t.after(()=>client.stopClient());
  await client.searchUserDirectory({term:"Alex",limit:20});
  await client.createRoom(roomOptions(self,[alex,alex],"Old group"));
  await client.createRoom(roomOptions(self,[alex,other],"  Lerngruppe  "));
  assert.deepEqual(requests[0],["/_matrix/client/v3/user_directory/search",{search_term:"Alex",limit:20}]);
  for (const [path,opts] of requests.slice(1)) {
    assert.equal(path,"/_matrix/client/v3/createRoom");
    assert.equal(opts.visibility,"private");
    assert.equal(opts.initial_state.find(e=>e.type==="m.room.encryption").content.algorithm,"m.megolm.v1.aes-sha2");
    assert.equal(opts.initial_state.find(e=>e.type==="m.room.history_visibility").content.history_visibility,"invited");
  }
  const direct = requests[1][1], group = requests[2][1];
  assert.deepEqual(direct.invite,[alex]);
  assert.equal(direct.is_direct,true);
  assert.equal(direct.name,undefined);
  assert.deepEqual(group.invite,[alex,other]);
  assert.equal(group.name,"Lerngruppe");
  assert.equal(group.preset,"private_chat");
  assert.equal(group.is_direct,false);
});

test("Merge direct rooms without mutating account data or reusing an unsafe room",() => {
  const data = {[alex]:["!left","!group","!plain","!pin","!missing"],[other]:["!another"]};
  const client = {
    getAccountData:()=>({getContent:()=>data}),
    getRoom:id => id === "!missing" ? null : {
      roomId:id,locked:id==="!pin",getInvitedAndJoinedMemberCount:()=>id==="!group" ? 3 : 2,
      getMember:()=>({membership:id==="!left" ? "leave" : "invite"}),
      currentState:{getStateEvents:()=>id==="!plain" ? null : {getContent:()=>({algorithm:"m.megolm.v1.aes-sha2"})}}
    }
  };
  assert.equal(existingDirectChat(client,data[alex],alex,visible),undefined);
  const merged = directChats(client,new Map([["!new",alex],["!another",other]]));
  assert.deepEqual(merged[other],["!another"]);
  assert.equal(data[alex].includes("!new"),false);
  assert.equal(existingDirectChat(client,merged[alex],alex,visible).roomId,"!new");
});
