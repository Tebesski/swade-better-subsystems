import { headerAnchor } from "./dialogs.mjs";
import { esc } from "./foundry.mjs";
import { t } from "./i18n.mjs";

const overlays = new WeakMap();
const label = key => t(`swade-better-subsystems.Rules.${key}`);

export function rulesAnchor(topic) {
  return headerAnchor(topic, label(`${topic}Title`), "circle-info", "data-rules-toggle");
}

export function mountRulesOverlay(host, content, topic, sections, source) {
  const trigger = content.querySelector("[data-rules-toggle]");
  if (!trigger) return;
  let state = overlays.get(host);
  if (!state) {
    const overlay = document.createElement("section");
    const title = label(`${topic}Title`);
    overlay.className = "sbs-rules-overlay";
    overlay.setAttribute("aria-label", title);
    overlay.inert = true;
    overlay.innerHTML = `<header class="sbs-rules-header"><h2>${esc(title)}</h2>
      <button type="button" class="icon fa-solid fa-xmark" aria-label="${esc(label("Close"))}"></button></header>
      <div class="sbs-rules-sections">${sections.map(([heading, text]) =>
        `<section><h3>${esc(heading)}</h3><p>${esc(text)}</p></section>`).join("")}</div>
      ${source ? `<small>${esc(source)}</small>` : ""}`;
    const close = overlay.querySelector("button");
    state = { overlay, close, pinned: false, trigger };
    const dismiss = () => {
      state.pinned = false;
      overlay.inert = true;
      overlay.classList.remove("visible", "pinned");
      state.trigger.setAttribute("aria-expanded", "false");
      state.trigger.focus({ preventScroll: true });
    };
    close.addEventListener("click", dismiss);
    host.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !state.pinned) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    });
    host.append(overlay);
    overlays.set(host, state);
  }
  state.trigger = trigger;
  trigger.setAttribute("aria-expanded", String(state.pinned));
  if (!state.pinned) state.overlay.classList.remove("visible");
  trigger.addEventListener("pointerenter", () => state.overlay.classList.add("visible"));
  trigger.addEventListener("pointerleave", () => {
    if (!state.pinned) state.overlay.classList.remove("visible");
  });
  trigger.addEventListener("click", event => {
    event.preventDefault();
    state.pinned = true;
    state.overlay.inert = false;
    trigger.setAttribute("aria-expanded", "true");
    state.overlay.classList.add("visible", "pinned");
    state.close.focus({ preventScroll: true });
  });
}
