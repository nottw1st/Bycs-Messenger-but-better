// Matrix IDs are the editable tokens. Derive mentions from the final draft so
// deleting a token also deletes its ping, including in scheduled messages.
const userId = /(^|[^\p{L}\p{N}._%+@/:-])(@[a-z0-9._=+/-]+:(?:\[[a-f\d:]+\]|[a-z\d](?:[a-z\d.-]*[a-z\d])?)(?::\d+)?)(?![\p{L}\p{N}_@-])/giu;
const escape = text => text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const htmlText = text => escape(text).replace(/\r?\n/g,"<br>");
const matrixLink = id => "https://matrix.to/#/" + encodeURIComponent(id).replaceAll("%40","@").replaceAll("%3A",":");
export const spoilerKey = "io.github.nottw1st.bycs.spoilers";
const spoilers = /\|\|([\s\S]+?)\|\|/g;
export const spoilerPreview = text => text.replace(spoilers,"[Spoiler]");

export function messageContent(text,room,self,reply = null) {
  const mentions = new Set();
  let html = "", body = "", formatted = false;
  function segment(value) {
    let start = 0;
    for (const match of value.matchAll(userId)) {
      const [,prefix,id] = match;
      const member = room.getMember(id);
      if (id === self || member?.membership !== "join" || member.userId !== id) continue;
      const offset = match.index + prefix.length;
      const name = member.rawDisplayName || member.name || id;
      const before = value.slice(start,offset);
      mentions.add(id);
      formatted = true;
      body += before + name;
      html += htmlText(before) + '<a href="' + escape(matrixLink(id)) + '">' + htmlText(name) + '</a>';
      start = offset + id.length;
    }
    body += value.slice(start);
    html += htmlText(value.slice(start));
  }
  const draft = text.trim();
  let start = 0;
  const hidden = [];
  for (const match of draft.matchAll(spoilers)) {
    segment(draft.slice(start,match.index));
    formatted = true;
    body += "[Spoiler]";
    // Both standard renderings stay masked even when a client strips markup.
    // Only the custom client reads the extra plain-text values on reveal.
    html += '<span data-mx-spoiler="Glitch">[Spoiler]</span>';
    hidden.push(match[1]);
    start = match.index+match[0].length;
  }
  segment(draft.slice(start));
  const content = {msgtype:"m.text",body};
  if (hidden.length) content[spoilerKey] = hidden;
  if (reply) {
    content["m.relates_to"] = {"m.in_reply_to":{event_id:reply.id}};
    if (reply.sender !== self && room.getMember(reply.sender)?.membership === "join") mentions.add(reply.sender);
    // Keep quotes out of the mention parser. Only the reply target is implicit.
    const quote = reply.quote.slice(0,400).split(/\r?\n/).join("\n> ");
    content.body = "> <" + reply.sender + "> " + quote + "\n\n" + body;
    const url = matrixLink(room.roomId) + "/" + encodeURIComponent(reply.id);
    html = '<mx-reply><blockquote><a href="' + escape(url) + '">Antwort auf</a> <a href="' +
      escape(matrixLink(reply.sender)) + '">' + escape(reply.sender) + '</a><br>' +
      htmlText(reply.quote.slice(0,400)) + '</blockquote></mx-reply>' + html;
    formatted = true;
  }
  if (formatted) {
    content.format = "org.matrix.custom.html";
    content.formatted_body = html;
  }
  content["m.mentions"] = mentions.size ? {user_ids:[...mentions]} : {};
  return content;
}

export function mentionQuery(text,caret) {
  const match = /(?:^|[\s([{"'„“|,;!?])@([\p{L}\p{M}\p{N}._=+/-]*)$/u.exec(text.slice(0,caret));
  if (!match) return null;
  const tail = /^[\p{L}\p{M}\p{N}._=+/-]*/u.exec(text.slice(caret))[0];
  if (text[caret+tail.length] === ":") return null;
  return {start:caret-match[1].length-1,end:caret+tail.length,query:match[1].toLocaleLowerCase("de")};
}

export function mentionCandidates(room,self,query) {
  return room.getJoinedMembers().filter(member => member.userId !== self && member.membership === "join" &&
    [member.name,member.rawDisplayName,member.userId.slice(1).split(":")[0]].some(value => value?.toLocaleLowerCase("de").includes(query)))
    .sort((a,b) => (a.name || a.userId).localeCompare(b.name || b.userId,"de"));
}

export function mentionsUser(event,id) {
  const ids = event.getContent()["m.mentions"]?.user_ids;
  return Array.isArray(ids) && ids.includes(id);
}
