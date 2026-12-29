// One shared tooltip, including for buttons added when a chat is redrawn.
const hint = document.createElement("div");
hint.id = "button-hint";
hint.setAttribute("role","tooltip");
hint.setAttribute("popover","manual");
let owner, hovered, timer, describedBy, tabbing;

const changes = new MutationObserver(() => {
  if (!owner?.getClientRects().length || owner.closest("dialog:not([open])")) dismiss();
});

function dismiss() {
  clearTimeout(timer);
  if (hint.isConnected) {
    changes.disconnect();
    hint.remove();
    if (describedBy) owner.setAttribute("aria-describedby",describedBy);
    else owner.removeAttribute("aria-describedby");
  }
  owner = null;
}

function show() {
  if (!owner?.getClientRects().length || document.hidden) return dismiss();
  const box = owner.getBoundingClientRect();
  hint.textContent = owner.dataset.hint || owner.getAttribute("aria-label");
  (owner.closest("dialog") || document.body).append(hint);
  // Use the top layer so a scrolling dialog cannot clip the explanation.
  hint.showPopover?.();
  const edge = 10, gap = 12;
  const center = box.left + box.width/2;
  const left = Math.max(edge,Math.min(center-hint.offsetWidth/2,innerWidth-hint.offsetWidth-edge));
  const above = box.top >= hint.offsetHeight+gap+edge;
  const top = above ? box.top-gap-hint.offsetHeight : box.bottom+gap;
  hint.style.left = left+"px";
  hint.style.top = Math.max(edge,Math.min(top,innerHeight-hint.offsetHeight-edge))+"px";
  hint.style.setProperty("--anchor",center-left+"px");
  hint.dataset.side = above ? "above" : "below";
  describedBy = owner.getAttribute("aria-describedby");
  owner.setAttribute("aria-describedby",[describedBy,hint.id].filter(Boolean).join(" "));
  changes.observe(document.body,{subtree:true,childList:true,attributeFilter:["hidden","open"]});
}

function schedule(button) {
  if (button === owner) return;
  dismiss();
  owner = button;
  if (owner) timer = setTimeout(show,750);
}

function hover(event) {
  if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
  if (event.buttons || event.pressure) return dismiss();
  const button = event.target.closest("button[data-hint]");
  // Keep the original deadline during small Pencil movements. After Escape
  // the pointer must leave the button before it can trigger the hint again.
  // WebKit can also send a mouseover for the background after a DOM update
  // while the pen is hovering elsewhere. Only a new button takes over.
  if (!button || hovered === button) return;
  hovered = button;
  schedule(button);
}
document.addEventListener("pointerover",hover,true);
document.addEventListener("pointermove",event => {
  if (event.pointerType === "pen") hover(event);
},true);
document.addEventListener("pointerout",event => {
  if (!hovered?.contains(event.target) || hovered.contains(event.relatedTarget)) return;
  if (owner === hovered) dismiss();
  hovered = null;
},true);
document.addEventListener("focusin",event => {
  if (tabbing && event.target.matches("button[data-hint]:focus-visible")) schedule(event.target);
});
document.addEventListener("focusout",event => {
  if (event.target === owner) dismiss();
});
document.addEventListener("keydown",event => {
  tabbing = event.key === "Tab";
  if (event.key === "Escape" && hint.isConnected) {
    event.preventDefault();
    event.stopPropagation();
  }
  dismiss();
},true);
document.addEventListener("keyup",() => { tabbing = false; },true);
for (const type of ["pointerdown","click","scroll","visibilitychange"]) {
  document.addEventListener(type,dismiss,true);
}
function reset() {
  tabbing = false;
  hovered = null;
  dismiss();
}
document.addEventListener("pointercancel",reset,true);
window.addEventListener("blur",reset);
window.addEventListener("resize",dismiss);
