const olderDirection = "b";
const preloadDistance = 180;
const pageSize = 40;

export function createChatHistory(pane, getSource, refresh, node) {
  const loads = new WeakMap();
  const windows = new WeakMap();
  let scheduled = false;

  // Keep the full SDK timeline available for search, statistics and replies,
  // but only build bubbles for the portion the reader has reached.
  function visible(timeline,events,scroll) {
    let size = windows.get(timeline)?.size || pageSize+1;
    if (!scroll || scroll.follow && scroll.top > preloadDistance) size = pageSize+1;
    if (scroll?.id) {
      const anchor = events.findIndex(event => event.getId() === scroll.id);
      if (anchor !== -1) size = Math.max(size,events.length-anchor);
    }
    windows.set(timeline,{size,more:events.length > size});
    return events.slice(-size);
  }

  async function load(source) {
    const {client,timeline} = source;
    const state = windows.get(timeline);
    if (state?.more) {
      state.size += pageSize;
      refresh();
      return;
    }
    const token = timeline.getPaginationToken(olderDirection);
    if (!token || loads.get(timeline) === "loading") return;
    if (state) state.size = Math.max(state.size,timeline.getEvents().length+pageSize);
    loads.set(timeline,"loading");
    refresh();
    try {
      await client.paginateEventTimeline(timeline,{backwards:true,limit:pageSize});
      if (timeline.getPaginationToken(olderDirection) === token) loads.set(timeline,"error");
      // Don't start another page while the DOM is still showing the old height.
      else loads.set(timeline,"ready");
    } catch {
      loads.set(timeline,"error");
    } finally {
      if (getSource()?.timeline === timeline) refresh();
    }
  }

  function schedule() {
    if (scheduled || document.hidden || !pane.clientHeight || pane.scrollTop > preloadDistance) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (document.hidden || !pane.clientHeight || pane.scrollTop > preloadDistance) return;
      const source = getSource();
      if (source && !loads.has(source.timeline)) load(source);
    });
  }

  function appendStatus() {
    const source = getSource();
    const state = source && loads.get(source.timeline);
    if (state === "ready") loads.delete(source.timeline);
    if (state === "loading") {
      const indicator = node("p","thread-notice","Älterer Verlauf wird geladen …");
      indicator.setAttribute("role","status");
      pane.append(indicator);
    } else if (state === "error") {
      const retry = node("button","thread-history","Verlauf erneut laden");
      retry.onclick = () => load(source);
      pane.append(retry);
    }
  }

  function resume() {
    const timeline = getSource()?.timeline;
    if (timeline && loads.get(timeline) === "error") loads.delete(timeline);
    schedule();
  }
  return {appendStatus,schedule,resume,visible};
}

export function captureChatScroll(pane) {
  const follow = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 5;
  const top = pane.scrollTop;
  if (follow) return {follow,top};
  const edge = pane.getBoundingClientRect().top;
  const first = [...pane.children].find(el => el.dataset.eventId && el.getBoundingClientRect().bottom > edge);
  return {follow,top,id:first?.dataset.eventId,offset:first && first.getBoundingClientRect().top - edge};
}

export function restoreChatScroll(pane, scroll) {
  if (!scroll || scroll.follow) {
    pane.scrollTop = pane.scrollHeight;
    return;
  }
  pane.scrollTop = scroll.top;
  const anchor = scroll.id && [...pane.children].find(el => el.dataset.eventId === scroll.id);
  if (anchor) pane.scrollTop += anchor.getBoundingClientRect().top - pane.getBoundingClientRect().top - scroll.offset;
}
