export function isEnter(event) {
  return event.key === "Enter" || event.key === "Return" || event.code === "Enter" ||
    event.code === "NumpadEnter" || event.keyCode === 13;
}

// Keep the normal chat and the password chat on their own send paths.
export function installSendKey(field,send) {
  let composing = false, handled = false;
  const mode = () => field.ownerDocument.documentElement.dataset.enter;
  field.addEventListener("compositionstart",() => { composing = true; });
  field.addEventListener("compositionend",() => { composing = false; });
  field.addEventListener("blur",() => { composing = handled = false; });
  field.addEventListener("keyup",() => { handled = false; });
  field.addEventListener("keydown",event => {
    handled = isEnter(event);
    if (!handled || event.defaultPrevented || event.isComposing || composing || event.keyCode === 229 ||
        event.shiftKey || event.altKey || field.readOnly || field.disabled) return;
    if (!event.metaKey && !event.ctrlKey && mode() === "linebreak") return;
    event.preventDefault();
    if (!event.repeat && field.value.trim()) send();
  });
  // Some software keyboards deliver only an editing operation, without keydown.
  field.addEventListener("beforeinput",event => {
    if (mode() !== "send" || event.defaultPrevented || !event.cancelable || event.isComposing || composing ||
        field.readOnly || field.disabled || handled ||
        !["insertLineBreak","insertParagraph"].includes(event.inputType)) return;
    event.preventDefault();
    if (field.value.trim()) send();
  });
}
