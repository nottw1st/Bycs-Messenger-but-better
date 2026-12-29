function eligible(id,self) {
  return typeof id === "string" && id !== self && /^@[^@:\s]+:[^\s]+$/.test(id) &&
    id.slice(id.indexOf(":")) === self.slice(self.indexOf(":"));
}

export function contacts(client,visibleRoom,hidden) {
  const people = new Map();
  for (const room of client.getRooms()) {
    if (!visibleRoom(room) || hidden.has(room.roomId)) continue;
    for (const member of room.getJoinedMembers()) {
      if (eligible(member.userId,client.getUserId())) {
        people.set(member.userId,member.name || member.userId);
      }
    }
  }
  return people;
}

export function matchingPeople(known,results,self,term,selected) {
  const people = new Map();
  const query = term.trim().toLocaleLowerCase("de");
  for (const [id,name] of known) {
    if (name.toLocaleLowerCase("de").includes(query) || id.toLowerCase().includes(query)) people.set(id,name);
  }
  for (const {user_id:id,display_name:name} of results) {
    if (eligible(id,self)) people.set(id,typeof name === "string" && name.trim() || known.get(id) || id);
  }
  for (const id of selected.keys()) people.delete(id);
  return [...people].sort((a,b) => a[1].localeCompare(b[1],"de") || a[0].localeCompare(b[0]));
}

export function roomOptions(self,people,name) {
  const invite = [...new Set(people)];
  const direct = invite.length === 1;
  if (!invite.length || invite.some(id => !eligible(id,self))) throw new RangeError("Ungültige Person");
  if (!direct && !name.trim()) throw new RangeError("Gruppenname fehlt");
  return {
    visibility:"private",
    preset:direct ? "trusted_private_chat" : "private_chat",
    is_direct:direct,
    invite,
    ...(!direct && {name:name.trim()}),
    initial_state:[
      {type:"m.room.encryption",state_key:"",content:{algorithm:"m.megolm.v1.aes-sha2"}},
      {type:"m.room.history_visibility",state_key:"",content:{history_visibility:"invited"}}
    ]
  };
}

// Keep a newly created DM findable even before the account-data sync arrives.
export function directChats(client,created) {
  const direct = {...client.getAccountData("m.direct")?.getContent()};
  for (const [roomId,userId] of created) {
    const ids = direct[userId] || [];
    if (!ids.includes(roomId)) direct[userId] = [...ids,roomId];
  }
  return direct;
}

export function existingDirectChat(client,ids,peer,visibleRoom) {
  // An old m.direct entry can now refer to a group or to a room someone left.
  return (ids || []).map(id => client.getRoom(id)).filter(room =>
    room && visibleRoom(room) && room.getInvitedAndJoinedMemberCount() === 2 &&
    ["join","invite"].includes(room.getMember(peer)?.membership) &&
    room.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm === "m.megolm.v1.aes-sha2"
  ).sort((a,b) => b.getLastActiveTimestamp()-a.getLastActiveTimestamp())[0];
}
