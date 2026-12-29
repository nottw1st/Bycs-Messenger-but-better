import { EventStatus, RoomEvent } from "matrix-js-sdk";

// The SDK looks up redaction targets in the timeline. Reactions fetched
// separately can exist only in the relations collection.
const outsideTimeline = new WeakMap();
export function removeLoadedReaction(room,id) {
  const index = outsideTimeline.get(room);
  const event = index?.get(id);
  if (!event) return;
  index.delete(id);
  const targetId = event.getRelation()?.event_id;
  return room.relations.getChildEventsForEvent(targetId,"m.annotation","m.reaction")?.removeEvent(event);
}

function trackLoadedReactions(room,events) {
  let index = outsideTimeline.get(room);
  for (const event of events) {
    const id = event.getId();
    if (room.findEventById(id) || index?.has(id)) continue;
    if (!index) {
      index = new Map();
      outsideTimeline.set(room,index);
      room.on(RoomEvent.Timeline,(update,_,toStart,removed) => {
        if (!removed && !update.status && update.isRedaction()) {
          void removeLoadedReaction(room,update.event.redacts);
        }
      });
    }
    index.set(id,event);
  }
}

export function reactionsFor(room,eventId) {
  const reactions = new Map();
  const relations = room.relations.getChildEventsForEvent(eventId,"m.annotation","m.reaction");
  for (const reaction of relations?.getRelations() || []) {
    const key = reaction.getRelation()?.key;
    const sender = reaction.getSender();
    if (typeof key !== "string" || !key || !sender || reaction.isRedacted() ||
        reaction.status === EventStatus.NOT_SENT || reaction.status === EventStatus.CANCELLED) continue;
    if (!reactions.has(key)) reactions.set(key,new Map());
    reactions.get(key).set(sender,reaction);
  }
  return reactions;
}

export function reactionPeople(room,reactions,self,filter = null) {
  const people = new Map();
  for (const [emoji,senders] of reactions) {
    if (filter !== null && emoji !== filter) continue;
    for (const id of senders.keys()) {
      if (!people.has(id)) {
        const name = id === self ? "Du" : room.getMember(id)?.name || id;
        people.set(id,{id,name,emojis:[]});
      }
      people.get(id).emojis.push(emoji);
    }
  }
  return [...people.values()].sort((a,b) =>
    Number(b.id === self)-Number(a.id === self) || a.name.localeCompare(b.name,"de") || a.id.localeCompare(b.id));
}

// Older messages may be in the timeline without their reactions. Only fetch
// the selected message, and use Matrix's event-ID deduplication for overlaps.
export async function loadReactionPage(client,room,target,from,isCurrent) {
  const id = target.getId();
  const {events,nextBatch} = await client.relations(room.roomId,id,"m.annotation","m.reaction",
    {dir:"b",limit:100,from});
  if (!isCurrent() || target.isRedacted()) return null;
  const matches = events.filter(event => {
    const relation = event.getRelation();
    return event.getRoomId() === room.roomId && event.getType() === "m.reaction" && event.getId() &&
      !event.isRedacted() && relation?.rel_type === "m.annotation" && relation.event_id === id;
  });
  await Promise.all(matches.map(event =>
    room.relations.aggregateChildEvent(event,room.getUnfilteredTimelineSet(),target)));
  trackLoadedReactions(room,matches);
  return nextBatch && nextBatch !== from ? nextBatch : null;
}
