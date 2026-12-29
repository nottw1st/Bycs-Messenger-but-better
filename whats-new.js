import notes from "./CHANGELOG.md?raw";
import { version } from "./package.json";

const dialog = document.getElementById("updates");
const list = document.getElementById("updates-list");
const key = "bycs.updates."+new URL(".",location.href).pathname;
const revision = import.meta.env.VITE_REVISION || version;
let seen = false;

// Only the latest release is shown. Render text nodes, never Markdown as HTML.
const latest = notes.split(/^## /m,2)[1] || "Neue Version\nDetails findest du unter Einstellungen → Hilfe.";
const [title,...lines] = latest.trim().split(/\r?\n/);
const date = title.split(" · ").at(-1);
document.getElementById("updates-version").textContent = "Version "+version+" · "+date;
for (const line of lines) {
  if (!line.trim()) continue;
  if (line.startsWith("### ")) {
    const heading = document.createElement("h3");
    heading.textContent = line.slice(4);
    list.append(heading);
    continue;
  }
  const entry = document.createElement("p");
  const match = /^- \*\*(.+?)\*\* – (.+)$/.exec(line);
  if (match) {
    const label = document.createElement("strong");
    label.textContent = match[1];
    entry.append(label,match[2]);
  } else entry.textContent = line;
  list.append(entry);
}

function dismiss() {
  seen = true;
  try { localStorage.setItem(key,revision); } catch { /* Once per open tab. */ }
  dialog.close();
}
document.getElementById("updates-done").onclick = dismiss;
dialog.oncancel = event => { event.preventDefault(); dismiss(); };
dialog.onkeydown = event => {
  event.stopPropagation();
  if (event.key === "Escape") { event.preventDefault(); dismiss(); }
};
window.addEventListener("bycs-show-updates",() => showUpdates(true));

export function showUpdates(manual = false) {
  if (dialog.open) return;
  if (!manual) {
    if (seen) return;
    try { if (localStorage.getItem(key) === revision) { seen = true; return; } } catch {}
  }
  dialog.showModal();
  list.scrollTop = 0;
}
