import { mentionCandidates, mentionQuery } from "./rich-messages.mjs";

export function attachComposer(field, getRoom, getSelf, spoilerButton) {
  const popup = document.createElement("div");
  popup.id = field.id+"-people";
  popup.className = "mention-picker";
  popup.setAttribute("role","listbox");
  popup.setAttribute("aria-label","Person erwähnen");
  field.setAttribute("aria-controls",popup.id);
  field.setAttribute("aria-autocomplete","list");
  field.parentElement.append(popup);
  let selected = 0, roomId, token, people;
  function close() {
    popup.hidden = true;
    popup.replaceChildren();
    field.removeAttribute("aria-activedescendant");
    token = people = roomId = null;
  }
  close();
  function select(index) {
    popup.children[selected]?.setAttribute("aria-selected","false");
    selected = index;
    const option = popup.children[selected];
    if (!option) return;
    option.setAttribute("aria-selected","true");
    field.setAttribute("aria-activedescendant",option.id);
    if (option.offsetTop < popup.scrollTop) popup.scrollTop = option.offsetTop;
    else if (option.offsetTop+option.offsetHeight > popup.scrollTop+popup.clientHeight) {
      popup.scrollTop = option.offsetTop+option.offsetHeight-popup.clientHeight;
    }
  }
  function insert(value,start,end) {
    if (field.value.length-(end-start)+value.length > field.maxLength) {
      close();
      field.setCustomValidity("Für diese Einfügung ist die Nachricht zu lang.");
      field.reportValidity();
      field.setCustomValidity("");
      return false;
    }
    field.focus({preventScroll:true});
    field.setRangeText(value,start,end,"end");
    field.dispatchEvent(new Event("input",{bubbles:true}));
    return true;
  }
  function choose(index) {
    const room = getRoom();
    const member = people?.[index];
    if (!member || room?.roomId !== roomId || room.getMember(member.userId)?.membership !== "join") return close();
    const {start,end} = token;
    const separator = /^[\s,.;!?)|]/.test(field.value.slice(end)) ? "" : " ";
    insert(member.userId+separator,start,end);
    close();
  }
  function show() {
    const room = getRoom();
    if (!room || field.disabled || field.readOnly || field.selectionStart !== field.selectionEnd) return close();
    const query = mentionQuery(field.value,field.selectionStart);
    if (!query) return close();
    roomId = room.roomId;
    token = query;
    people = mentionCandidates(room,getSelf(),query.query);
    if (!people.length) return close();
    const options = document.createDocumentFragment();
    for (const [index,member] of people.entries()) {
      const option = document.createElement("div");
      option.id = popup.id+"-"+index;
      option.setAttribute("role","option");
      const name = document.createElement("strong");
      name.textContent = member.name || member.userId;
      const id = document.createElement("small");
      id.textContent = member.userId;
      option.append(name,id);
      option.onclick = () => choose(index);
      options.append(option);
    }
    popup.replaceChildren(options);
    popup.hidden = false;
    popup.scrollTop = 0;
    select(0);
  }
  // Keep the text selection while tapping a suggestion or the spoiler control.
  popup.addEventListener("mousedown",event => event.preventDefault());
  popup.addEventListener("pointerdown",event => {
    if (event.pointerType === "touch") event.stopPropagation();
  });
  document.addEventListener("pointerdown",event => {
    if (event.target !== field && !popup.contains(event.target)) close();
  },true);
  field.addEventListener("input",event => event.isComposing ? close() : show());
  field.addEventListener("compositionend",show);
  field.addEventListener("click",show);
  field.addEventListener("select",() => {
    if (field.selectionStart !== field.selectionEnd) close();
  });
  field.addEventListener("keyup",event => {
    if (["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) show();
  });
  field.addEventListener("keydown",event => {
    if (popup.hidden || event.isComposing || event.keyCode === 229) return;
    if (event.shiftKey || !["ArrowDown","ArrowUp","Enter","Tab","Escape"].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") close();
    else if (["Enter","Tab"].includes(event.key)) choose(selected);
    else select((selected+(event.key === "ArrowDown" ? 1 : -1)+people.length)%people.length);
  },true);
  spoilerButton.addEventListener("mousedown",event => event.preventDefault());
  spoilerButton.onclick = () => {
    let start = field.selectionStart, end = field.selectionEnd;
    if (start === end && field.value) { start = 0; end = field.value.length; }
    const value = field.value.slice(start,end);
    if (start >= 2 && field.value.slice(start-2,start) === "||" && field.value.slice(end,end+2) === "||") {
      insert(value,start-2,end+2);
    } else if (value.startsWith("||") && value.endsWith("||") && value.length >= 4) {
      insert(value.slice(2,-2),start,end);
    } else if (insert("||"+value+"||",start,end) && !value) {
      field.setSelectionRange(start+2,start+2);
    }
  };
  return close;
}
