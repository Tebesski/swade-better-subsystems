import {
  ID, ROOT, PRESETS, EVENTS, SKILLS, DECK, MOVES, CARD_BACKS, DEFAULT_CARD_BACK,
  cardInfo, cardBackFor, signed, foesOnCard, rollSpec
} from "./chase.mjs";
import { esc, getChase, actorFor, actorDefaults, createScene, dispatch, filePath, playSound, rollTrait,
  skillFor, traitsFor, notifyError, globalSounds, clearChaseConditions, canSpendBenny } from "./foundry.mjs";
import { participantActor } from "./actors.mjs";

const Dialog = foundry.applications.api.DialogV2;
const baseStyle = ["swade", "swade-application", "sbs-dialog"];
const style = [...baseStyle, "sbs-chase-theme"];
const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const options = (items, selected) => items.map(([id, label]) =>
  `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(label)}</option>`).join("");
const markup = (label, field) => `<label class="form-group"><span>${esc(label)}</span><span class="form-fields">${field}</span></label>`;
const input = (label, name, value, attrs = "", type = "text") =>
  markup(label, `<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}>`);
const select = (label, name, items, value) => markup(label, `<select name="${name}">${options(items, value)}</select>`);
const checkbox = (label, name, value) => markup(label, `<input type="checkbox" name="${name}" ${value ? "checked" : ""}>`);
const formValues = (_event, button) => Object.fromEntries(new FormData(button.form));

function fileField(label, name, path, type, placeholder = "") {
  return markup(label, `<input name="${name}" type="text" value="${esc(path)}" placeholder="${esc(placeholder)}">
    <button type="button" class="icon fa-solid fa-folder-open" data-pick="${name}" data-type="${type}" title="${esc(`Browse or upload ${label}`)}" aria-label="${esc(`Browse or upload ${label}`)}"></button>
    ${type === "audio" ? `<button type="button" class="icon fa-solid fa-play" data-preview="${name}" title="${esc(`Preview ${label}`)}" aria-label="${esc(`Preview ${label}`)}"></button>` : ""}`);
}

function fileButtons(_event, app) {
  const form = app.element.querySelector("form");
  form.querySelectorAll("[data-pick]").forEach(button => button.addEventListener("click", () => {
    const field = form.elements[button.dataset.pick];
    const FilePicker = foundry.applications.apps.FilePicker;
    new FilePicker({
      type: button.dataset.type, current: field.value || `worlds/${game.world.id}`, field
    }).render({ force: true }).catch(notifyError);
  }));
  form.querySelectorAll("[data-preview]").forEach(button => button.addEventListener("click", () => {
    const own = form.elements[button.dataset.preview].value;
    const defaults = globalSounds();
    const path = filePath(own || defaults.sounds[button.dataset.preview]);
    if (!path) return ui.notifications.info("Choose an audio file to preview.");
    return playSound(path, own ? Number(form.elements.volume.value) / 100 : defaults.volume);
  }));
}

async function ask(title, content, { label = "Save", width = 540, render } = {}) {
  const result = await Dialog.wait({
    classes: style, window: { title }, position: { width }, content, render,
    buttons: [
      { action: "save", label, default: true, callback: formValues },
      { action: "cancel", label: "Cancel", type: "button" }
    ]
  });
  return result && typeof result === "object" ? result : null;
}

export async function subsystemManager() {
  return Dialog.wait({
    classes: [...baseStyle, "sbs-subsystem-manager"], window: { title: "Subsystem Manager" }, position: { width: 415 },
    buttons: [{ action: "chase", label: "Chase", class: "sbs-subsystem-choice", default: true }]
  });
}

export async function manageChases() {
  while (true) {
    const gm = game.user.isGM;
    const scenes = gm ? [...game.scenes].filter(scene => getChase(scene)).sort((a, b) => a.name.localeCompare(b.name))
      : game.scenes.active && getChase(game.scenes.active) ? [game.scenes.active] : [];
    if (!gm && !scenes.length) {
      ui.notifications.info("The GM has not presented a chase.");
      return null;
    }
    const selection = (_event, button) => ({ action: button.dataset.action, scene: button.form.elements.scene.value });
    const buttons = [];
    if (gm) buttons.push({ action: "new", label: "Add Chase" });
    if (scenes.length) buttons.push({ action: "open", icon: "fa-solid fa-folder-open", label: "Open", callback: selection });
    if (gm && scenes.length) buttons.push({ action: "delete", icon: "fa-solid fa-trash", label: "Delete", callback: selection });
    const result = await Dialog.wait({
      classes: style, window: { title: "Chase Manager" }, position: { width: 615 }, buttons,
      content: scenes.length ? select("Chase scene", "scene", scenes.map(scene => [
        scene.id, scene.name + (getChase(scene).phase === "ended" ? " (finished)" : "")
      ]), scenes.find(scene => scene.id === canvas.scene?.id)?.id ?? scenes[0].id)
        : "<p>Create a Chase scene to begin.</p>"
    });
    if (result === "new" && gm) {
      const scene = await launchChase();
      if (scene) return scene;
      continue;
    }
    if (result?.action === "open") {
      const scene = game.scenes.get(result.scene);
      if (getChase(scene)) return scene;
      continue;
    }
    if (result?.action === "delete" && gm) {
      const scene = game.scenes.get(result.scene);
      const state = getChase(scene);
      if (state && await confirmAction("Delete Chase Scene", `Permanently delete “${scene.name}” and its saved Chase?`, "Delete Scene")) {
        for (const participant of state.groups) await clearChaseConditions(scene, participant, true);
        await scene.delete();
      }
      continue;
    }
    return null;
  }
}

async function launchChase() {
  const controlled = (canvas.tokens?.controlled ?? []).map(token => token.document).filter(token => token.actor);
  const form = await ask("Add Chase", `
    <div class="sbs-presets">
      ${Object.entries(PRESETS).map(([id, preset], i) => `
        <label class="sbs-preset">
          <input type="radio" name="preset" value="${id}" ${i === 0 ? "checked" : ""}>
          <img src="${ROOT}/assets/${id}.webp" alt="">
          <span><strong>${preset.label}</strong><small>${preset.skill} · ${preset.range}″ per card</small></span>
        </label>`).join("")}
    </div>
    ${input("Scene name", "name", "", 'maxlength="100" placeholder="Name your chase"')}
    ${fileField("Scene backdrop", "background", "", "image", "Use preset artwork")}
    ${select("Track layout", "layout", [["line", "Linear"], ["grid", "Dogfight · 4 × 4"]], "line")}
    ${input("Chase Cards", "length", 9, 'min="2" max="54" required', "number")}
    ${controlled.length ? checkbox(`Import ${controlled.length} selected token${controlled.length === 1 ? "" : "s"}`, "import", true) : ""}
  `, {
    width: 650, label: "Create Chase",
    render: (event, app) => {
      fileButtons(event, app);
      const form = app.element.querySelector("form");
      form.elements.layout.addEventListener("change", event => {
        form.elements.namedItem("length").disabled = event.target.value === "grid";
      });
    }
  });
  return form ? createScene(form, form.import ? controlled : []) : null;
}

function soundFields(values, volume, fallback = {}) {
  return `
    ${input("Sound volume (%)", "volume", Math.round(volume * 100), 'min="0" max="100" required', "number")}
    ${Object.entries(EVENTS).map(([key, label]) => fileField(label, key, values[key], "audio", fallback[key] || "")).join("")}`;
}

export class ChaseSoundSettings extends Dialog {
  constructor() {
    const { sounds, volume } = globalSounds();
    super({
      classes: style, window: { title: "Chase Default Sounds" }, position: { width: 565 },
      content: soundFields(sounds, volume),
      buttons: [
        { action: "save", label: "Save", default: true, callback: async (event, button) => {
          const form = formValues(event, button);
          const sounds = Object.fromEntries(Object.keys(EVENTS).map(key => [key, filePath(form[key])]));
          await game.settings.set(ID, "sounds", { sounds, volume: Number(form.volume) / 100 });
        } },
        { action: "cancel", label: "Cancel", type: "button" }
      ]
    });
    this.addEventListener("render", event => fileButtons(event, this));
  }
}

export async function editSettings(scene, state) {
  const form = await ask("Chase Settings", `
    ${input("Scene name", "name", state.name, 'maxlength="100" required')}
    ${select("Preset", "preset", Object.entries(PRESETS).map(([id, entry]) => [id, entry.label]), state.preset)}
    ${select("Maneuvering skill", "skill", [["", `Preset · ${PRESETS[state.preset].skill}`], ...SKILLS.map(skill => [skill, skill])], state.skill ?? "")}
    ${input("Range Increment (″)", "range", state.range, 'min="1" max="10000" required', "number")}
    ${fileField("Custom backdrop", "background", state.background, "image")}
    <fieldset>
      <legend>Card Back</legend>
      <div class="sbs-card-back-choice">
        ${select("Design", "cardBack", [...Object.entries(CARD_BACKS), ["custom", "Custom image"]], state.cardBack ?? DEFAULT_CARD_BACK)}
        <img class="sbs-card-back-preview" src="${esc(cardBackFor(state))}" alt="Card back preview">
      </div>
      <div data-custom-card-back ${state.cardBack === "custom" ? "" : "hidden"}>
        ${fileField("Custom image", "customCardBack", state.customCardBack, "image")}
      </div>
    </fieldset>
    <details>
      <summary>${icon("volume-high")} Event sounds</summary>
      <p class="hint">Empty events use the world’s default sounds.</p>
      ${soundFields(state.sounds, state.volume, globalSounds().sounds)}
    </details>
  `, { render: (event, app) => {
    fileButtons(event, app);
    const form = app.element.querySelector("form");
    const picker = form.querySelector("[data-custom-card-back]");
    const updateBack = () => {
      const cardBack = form.elements.cardBack.value;
      const customCardBack = filePath(form.elements.customCardBack.value);
      picker.hidden = cardBack !== "custom";
      form.elements.customCardBack.required = !picker.hidden;
      form.querySelector(".sbs-card-back-preview").src = cardBackFor({ cardBack, customCardBack });
    };
    form.elements.cardBack.addEventListener("change", updateBack);
    form.elements.customCardBack.addEventListener("change", updateBack);
    updateBack();
    form.elements.preset.addEventListener("change", event => {
      const preset = PRESETS[event.target.value];
      form.elements.range.value = preset.range;
      form.elements.skill.options[0].textContent = `Preset · ${preset.skill}`;
    });
  } });
  if (!form) return;
  form.sounds = Object.fromEntries(Object.keys(EVENTS).map(key => [key, form[key]]));
  await dispatch(scene, state, "settings", form);
}

export async function editParticipant(scene, state, group, card) {
  const actors = [...game.actors].sort((a, b) => a.name.localeCompare(b.name));
  const selected = participantActor(group, scene);
  const choices = actors.map(actor => [actor.uuid, actor.name]);
  if (group?.actor && !choices.some(([id]) => id === group.actor)) choices.unshift([group.actor, selected?.name ?? group.name]);
  const operators = actors.filter(actor => !["vehicle", "group"].includes(actor.type)).map(actor => [actor.uuid, actor.name]);
  const values = group ?? { ...actorDefaults(), card: card || state.cards[0].id };
  const form = await ask(group ? "Edit Participant" : "Add Participant", `
    ${select("Actor", "actor", [["", "Custom participant · GM rolls"], ...choices], values.actor)}
    ${input("Display name", "name", values.name, 'maxlength="80" required')}
    ${select("Position", "card", state.cards.map((entry, i) => [entry.id, `Card ${i + 1}`]), values.card)}
    ${select("Operator override", "operator", [["", "Use participant or vehicle crew"], ...operators], values.operator ?? "")}
    ${select("Maneuvering skill", "skill", [["", `Chase default · ${skillFor(state)}`], ...SKILLS.map(skill => [skill, skill])], values.skill)}
    ${fileField("Marker art", "img", values.img, "image")}
    ${checkbox("Group roll for Extras", "groupRoll", values.groupRoll)}
    ${checkbox("Restrained if boarded (−4 to break free)", "boardingRestraint", values.boardingRestraint)}
  `, { label: group ? "Save Participant" : "Add to Track", render: (event, app) => {
    fileButtons(event, app);
    const form = app.element.querySelector("form");
    form.elements.actor.addEventListener("change", event => {
      const source = actors.find(actor => actor.uuid === event.target.value);
      if (!source) return;
      const defaults = actorDefaults(source);
      if (!group || !form.elements.name.value) form.elements.name.value = defaults.name;
      form.elements.img.value = defaults.img;
    });
  } });
  if (form) await dispatch(scene, state, group ? "editGroup" : "addGroup", { ...form, id: group?.id });
}

export async function manageCards(scene) {
  while (true) {
    const state = getChase(scene);
    if (!state) return;
    const buttons = [
      { action: "revealAll", icon: `fa-solid fa-eye${state.showCards ? "-slash" : ""}`, label: state.showCards ? "Hide Cards" : "Reveal All Cards" },
      { action: "shuffleTrack", icon: "fa-solid fa-shuffle", label: "Shuffle Track" },
      { action: "close", label: "Close" }
    ];
    const tracks = state.layout === "line" ? [["left", "Rear"], ["right", "Front"]] : [];
    const result = await Dialog.wait({
      classes: style, window: { title: "Manage Cards" }, position: { width: 525 }, buttons,
      content: `<p>${state.cards.length} Chase Cards</p><p class="hint">Cards exposed by Complications stay face up when you hide the track.</p>
        ${tracks.map(([side, label]) => `<fieldset class="sbs-card-management"><legend>${label}</legend>
          <button type="button" data-track="${side}">${icon("plus")} Add Card</button>
          <button type="button" data-track="${side}" data-remove="true">${icon("minus")} Remove Card</button></fieldset>`).join("")}`,
      render: (_event, app) => {
        for (const control of app.element.querySelectorAll("[data-track]")) {
          control.addEventListener("click", async () => {
            try {
              await dispatch(scene, getChase(scene), "track", { side: control.dataset.track, remove: !!control.dataset.remove });
              app.element.querySelector(".dialog-content p").textContent = `${getChase(scene).cards.length} Chase Cards`;
            } catch (error) { notifyError(error); }
          });
        }
      }
    });
    if (result !== "shuffleTrack" && result !== "revealAll") return;
    if (result === "shuffleTrack" && !await confirmAction("Shuffle Track", "Deal a fresh set of face-down cards at the existing positions?", "Shuffle")) continue;
    try { await dispatch(scene, getChase(scene), result); } catch (error) { notifyError(error); }
  }
}

export async function changeActionCard(scene, state, turn, group) {
  const used = new Set(state.order.filter(entry => entry !== turn).map(entry => entry.code));
  const form = await ask(`Action Card · ${group.name}`, select("Card", "code",
    DECK.filter(code => !used.has(code)).map(code => [code, cardInfo(code).label]), turn.code), { width: 340 });
  if (form) await dispatch(scene, state, "setCard", { id: group.id, code: form.code });
}

export async function redrawActionCard(scene, state, group) {
  const canSpend = () => canSpendBenny(actorFor(group, scene));
  let bennyButton;
  const refreshBennyButton = () => {
    if (bennyButton) bennyButton.disabled = !canSpend();
  };
  const actorHook = Hooks.on("updateActor", refreshBennyButton);
  const tokenHook = Hooks.on("updateToken", refreshBennyButton);
  let result;
  try {
    result = await Dialog.wait({
      classes: style, window: { title: `Redraw Action Card · ${group.name}` }, position: { width: 450 },
      buttons: [
        { action: "free", label: "Draw for Free", default: true },
        { action: "benny", label: "Spend a Benny", disabled: !canSpend() },
        { action: "cancel", label: "Cancel" }
      ],
      render: (_event, app) => {
        bennyButton = app.element.querySelector('button[data-action="benny"]');
        refreshBennyButton();
      }
    });
  } finally {
    Hooks.off("updateActor", actorHook);
    Hooks.off("updateToken", tokenHook);
  }
  if (result === "free" || result === "benny") await dispatch(scene, state, "redraw", { id: group.id, benny: result === "benny" });
}

export function showManeuver(maneuver) {
  const move = MOVES[maneuver];
  if (!move) return;
  return Dialog.wait({
    classes: style, window: { title: move.title }, position: { width: 450 },
    content: `<p><strong>${move.action === "F" ? "Free Action" : "Action"}</strong></p><p>${esc(move.detail ?? MOVES[move.help].detail)}</p>`,
    buttons: [{ action: "close", label: "Close", default: true }]
  });
}

export async function rollManeuver(scene, state, group, maneuver, manual = false) {
  const opponents = ["ram", "board", "force"].includes(maneuver) ? foesOnCard(state, group) : [];
  const targeted = game.user.targets.first()?.document?.getFlag(ID, "participant")?.group;
  let target = opponents.find(entry => entry.id === targeted)?.id ?? opponents[0]?.id;
  const chooseTarget = opponents.length > 1 ? select("Target", "target", opponents.map(entry => [entry.id, entry.name]), target) : "";
  const spec = rollSpec(state, group, maneuver, target);
  if (!spec) return;
  const actor = actorFor(group, scene);
  let data;
  if (game.user.isGM && (!actor || manual)) {
    const mods = spec.mods.map(mod => `${esc(mod.label)} ${signed(mod.value)}`).join(" · ");
    data = await ask(spec.label, `
      ${chooseTarget}<p>${esc(group.name)}${mods ? ` · ${mods}` : ""}</p>
      ${input("Final total (include modifiers)", "total", "", "required", "number")}
      ${checkbox("Critical failure", "critical", false)}
    `, { label: "Apply Roll", width: 395 });
    if (!data) return;
    target = data.target ?? target;
  } else {
    if (!actor?.isOwner) throw new Error("The participant needs an operator you own.");
    const skillName = skillFor(state, group);
    const { attributes, skills, defaultValue } = traitsFor(actor, skillName);
    const choice = await ask(spec.label, chooseTarget + markup("Trait", `<select name="trait">
      <optgroup label="Attributes">${options(attributes, defaultValue)}</optgroup>
      <optgroup label="Skills">${options(skills.map(skill => [`skill:${skill.id}`, skill.name]), defaultValue)}
        ${options([["untrained", defaultValue === "untrained" ? `${skillName} (untrained)` : "Untrained Skill"]], defaultValue)}
      </optgroup></select>`), { label: "Roll", width: 385 });
    if (!choice) return;
    target = choice.target ?? target;
    let roll = await rollTrait(scene, state, group, spec, choice.trait);
    if (!roll) return;
    let best = roll;
    while (actor.bennies > 0 && !roll.isCritfail) {
      const action = await Dialog.wait({
        classes: style, window: { title: spec.label }, position: { width: 400 },
        content: `<p>${esc(group.name)} rolled <strong>${best.total}</strong>. ${actor.bennies} Bennies available.</p>`,
        buttons: [
          { action: "apply", label: "Use Result", default: true },
          { action: "reroll", label: "Spend Benny & Reroll" },
          { action: "cancel", label: "Cancel" }
        ]
      });
      if (action === "apply") break;
      if (action !== "reroll") return;
      if (getChase(scene)?.revision !== state.revision) throw new Error("The chase changed before the reroll.");
      if (!await actor.spendBenny()) break;
      roll = await rollTrait(scene, state, group, spec, choice.trait);
      if (!roll) break;
      if (roll.isCritfail || roll.total >= best.total) best = roll;
    }
    data = { message: best.messageId };
  }
  await dispatch(scene, state, "roll", { ...data, id: group.id, maneuver, target });
}

export async function confirmAction(title, message, label) {
  return Dialog.confirm({
    classes: style, window: { title }, content: `<p>${esc(message)}</p>`,
    yes: { label }, no: { label: "Cancel" }
  });
}
