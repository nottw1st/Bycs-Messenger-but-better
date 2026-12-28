// Reorder just the visible slots. A search or filter must not rearrange other chats.
export function moveChat(order,visible,from,to) {
  const slots = new Set(visible);
  const moved = [...visible];
  moved.splice(to,0,...moved.splice(from,1));
  let index = 0;
  return order.map(id => slots.has(id) ? moved[index++] : id);
}

export function orderedIds(rooms,saved) {
  const active = new Set(rooms);
  const known = new Set(Array.isArray(saved) ? saved : []);
  return [...rooms.filter(id => !known.has(id)),...[...known].filter(id => active.has(id))];
}

export function installChatOrder(list,refresh) {
  let key, order = [], gesture, skipClick = false, deferred = false;
  const notice = document.createElement("div");
  notice.className = "chat-order-notice";
  notice.setAttribute("role","status");
  document.body.append(notice);
  let timeout;
  function announce(message) {
    notice.textContent = message;
    clearTimeout(timeout);
    timeout = setTimeout(() => notice.textContent = "",2200);
  }
  function group(row) {
    return [...list.children].filter(other => other.dataset.pinned === row.dataset.pinned);
  }
  function save(rows,from,to) {
    const ids = rows.map(row => row.dataset.roomId);
    try {
      localStorage.setItem(key,JSON.stringify(moveChat(order,ids,from,to)));
      return true;
    } catch {
      announce("Chatreihenfolge konnte nicht gespeichert werden.");
      return false;
    }
  }
  function lift(g) {
    if (gesture !== g || !g.row.isConnected) return;
    const rect = g.row.getBoundingClientRect();
    g.rows = group(g.row);
    g.from = g.to = g.rows.indexOf(g.row);
    if (g.id !== "touch") list.setPointerCapture(g.id);
    g.height = rect.height;
    g.scroll = getComputedStyle(list).overflowY === "visible" ? list.closest("aside") : list;
    g.scrollStart = g.scroll.scrollTop;
    g.boxes = g.rows.map(row => row.getBoundingClientRect());
    g.centers = g.boxes.map(box => box.top + box.height/2);
    g.gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    g.ghost = g.row.cloneNode(true);
    g.ghost.classList.add("chat-lift");
    g.ghost.inert = true;
    g.ghost.setAttribute("aria-hidden","true");
    g.ghost.firstElementChild.style.removeProperty("transform");
    Object.assign(g.ghost.style,{left:rect.left+"px",top:rect.top+"px",width:rect.width+"px"});
    document.body.append(g.ghost);
    list.classList.add("reordering");
    g.row.classList.add("chat-slot");
    skipClick = true;
  }
  function position(g) {
    const dy = g.y-g.startY;
    const dx = g.x-g.startX;
    g.ghost.style.translate = dx/(1+Math.abs(dx)/20)+"px "+dy+"px";
    const center = g.centers[g.from]+dy+g.scroll.scrollTop-g.scrollStart;
    let to = g.from;
    while (to+1 < g.rows.length && center >= g.centers[to+1]-g.height*.35) to++;
    while (to > 0 && center <= g.centers[to-1]+g.height*.35) to--;
    if (to === g.to) return;
    g.to = to;
    const edge = to > g.from ? "bottom" : "top";
    const offset = g.boxes[to][edge]-g.boxes[g.from][edge];
    for (let i=0;i<g.rows.length;i++) {
      const shift = i === g.from ? offset :
        i > g.from && i <= to ? -g.height-g.gap : i < g.from && i >= to ? g.height+g.gap : 0;
      g.rows[i].style.translate = "0 "+shift+"px";
    }
  }
  function autoScroll(g) {
    g.frame = 0;
    if (gesture !== g) return;
    const box = g.scroll.getBoundingClientRect();
    const edge = Math.min(44,box.height/4);
    const speed = Math.min(0,g.y-box.top-edge)+Math.max(0,g.y-box.bottom+edge);
    if (!speed) return;
    const before = g.scroll.scrollTop;
    g.scroll.scrollTop += Math.sign(speed)*Math.min(14,Math.ceil(Math.abs(speed)/3));
    if (g.scroll.scrollTop === before) return;
    position(g);
    g.frame = requestAnimationFrame(() => autoScroll(g));
  }
  function begin(target,id,x,y) {
    skipClick = false;
    const row = target.closest(".chat-item");
    if (!row || gesture) return;
    const g = gesture = {row,id,startX:x,startY:y,x,y};
    list.setAttribute("data-holding","");
    g.timer = setTimeout(() => lift(g),420);
  }
  function move(id,x,y,event) {
    const g = gesture;
    if (!g || g.id !== id) return;
    const distance = Math.hypot(x-g.startX,y-g.startY);
    if (!g.ghost) {
      if (distance > 9) finish(false);
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (!g.moved && distance < 5) return;
    g.moved = true;
    g.x=x; g.y=y;
    position(g);
    if (!g.frame) g.frame = requestAnimationFrame(() => autoScroll(g));
  }
  function finish(commit) {
    const g = gesture;
    if (!g) return;
    gesture = null;
    if (g.id !== "touch" && list.hasPointerCapture(g.id)) list.releasePointerCapture(g.id);
    clearTimeout(g.timer);
    cancelAnimationFrame(g.frame);
    list.removeAttribute("data-holding");
    let drop;
    if (g.ghost) {
      if (commit && g.moved && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        drop = g.ghost.getBoundingClientRect();
      }
      g.ghost.remove();
      list.classList.remove("reordering");
      g.row.classList.remove("chat-slot");
      for (const row of g.rows) row.style.removeProperty("translate");
      if (commit && !g.moved) window.openChatMenu(g.row.firstElementChild,g.x,g.y);
      if (commit && g.moved && g.from !== g.to) deferred = save(g.rows,g.from,g.to) || deferred;
    }
    if (deferred) {
      deferred = false;
      refresh();
    }
    if (drop) requestAnimationFrame(() => {
      const row = [...list.children].find(r => r.dataset.roomId === g.row.dataset.roomId);
      if (!row || gesture) return;
      const target = row.getBoundingClientRect();
      const dx = drop.left-target.left+(drop.width-target.width)/2;
      const dy = drop.top-target.top+(drop.height-target.height)/2;
      if (Math.abs(dy) > target.height*2) return;
      row.animate([
        {transform:"translate("+dx+"px,"+dy+"px) scale(1.025)",boxShadow:"0 12px 30px #152b4936"},
        {transform:"none",boxShadow:"none"}
      ],{duration:240,easing:"cubic-bezier(.22,1.3,.42,1)"});
    });
  }
  list.addEventListener("pointerdown",e => {
    if (e.pointerType !== "touch" && e.button === 0 && e.isPrimary) begin(e.target,e.pointerId,e.clientX,e.clientY);
  });
  document.addEventListener("pointermove",e => move(e.pointerId,e.clientX,e.clientY,e));
  for (const type of ["pointerup","pointercancel"]) document.addEventListener(type,e => {
    if (gesture?.id === e.pointerId) finish(type === "pointerup");
  });
  // Let quick swipes scroll natively. Only claim the touch after the long press.
  list.addEventListener("touchstart",e => {
    if (e.touches.length !== 1) return finish(false);
    const t = e.touches[0];
    begin(e.target,"touch",t.clientX,t.clientY);
  },{passive:true});
  list.addEventListener("touchmove",e => {
    if (e.touches.length !== 1) return finish(false);
    const t = e.touches[0];
    move("touch",t.clientX,t.clientY,e);
  },{passive:false});
  list.addEventListener("touchend",e => {
    if (gesture?.id !== "touch") return;
    if (gesture.ghost && e.cancelable) e.preventDefault();
    finish(true);
  },{passive:false});
  list.addEventListener("touchcancel",() => finish(false));
  list.addEventListener("lostpointercapture",e => {
    if (gesture?.id === e.pointerId && e.target === list) finish(false);
  });
  list.addEventListener("click",e => {
    if (!skipClick || !e.detail) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    skipClick = false;
  },true);
  list.addEventListener("scroll",() => { if (gesture && !gesture.ghost) finish(false); });
  window.addEventListener("blur",() => finish(false));
  window.addEventListener("resize",() => finish(false));
  document.addEventListener("visibilitychange",() => { if (document.hidden) finish(false); });
  document.addEventListener("keydown",e => { if (e.key === "Escape") finish(false); });
  list.addEventListener("keydown",e => {
    const row = e.target.closest(".chat-item");
    if (!row || gesture || !e.altKey || !["ArrowUp","ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const rows = group(row);
    const from = rows.indexOf(row);
    const to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (!rows[to] || !save(rows,from,to)) return;
    refresh();
    requestAnimationFrame(() => {
      const next = [...list.children].find(r => r.dataset.roomId === row.dataset.roomId);
      next?.firstElementChild.focus();
    });
  });
  return function prepare(rooms,scope) {
    const nextKey = "bycs.order."+scope;
    if (gesture && key === nextKey && rooms.some(room => room.roomId === gesture.row.dataset.roomId)) {
      deferred = true;
      return false;
    }
    if (gesture) finish(false);
    key = nextKey;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    order = orderedIds(rooms.map(room => room.roomId),saved);
    const ranks = new Map(order.map((id,index) => [id,index]));
    rooms.sort((a,b) => ranks.get(a.roomId)-ranks.get(b.roomId));
    return true;
  };
}
