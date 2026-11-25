import {t as sbsI18n, a as sbsI18nAttribute} from "./i18n.mjs";
import {
  ID, ROOT, PRESETS, EVENTS, SKILLS, DECK, MOVES, CARD_BACKS, DEFAULT_CARD_BACK,
  cardInfo, cardBackFor, signed, foesOnCard, rollSpec
} from "./chase.mjs";
import { esc, getChase, actorFor, actorDefaults, createScene, dispatch, filePath, playSound, rollTrait,
  skillFor, traitsFor, notifyError, globalSounds, clearChaseConditions, canSpendBenny } from "./foundry.mjs";
import { participantActor } from "./actors.mjs";
import { taskText } from "./dramatic.mjs";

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

export function headerAnchor(action, label, symbol, attribute = "data-do") {
  return `<a class="sbs-header-anchor" tabindex="0" role="button" ${attribute}="${action}" title="${esc(label)}" aria-label="${esc(label)}">${icon(symbol)}</a>`;
}

export function bindHeaderAnchors(content) {
  content.addEventListener("keydown", event => {
    if (![" ", "Enter"].includes(event.key) || !event.target.matches("a.sbs-header-anchor")) return;
    event.preventDefault();
    event.target.click();
  });
}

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
    if (!path) return ui.notifications.info(sbsI18n("swade-better-subsystems.UI.Chooseanaudiofiletopreview_c371c5ca4d"));
    return playSound(path, own ? Number(form.elements.volume.value) / 100 : defaults.volume);
  }));
}

async function ask(title, content, { label = sbsI18n("swade-better-subsystems.UI.Save_1509f561f2"), width = 540, render } = {}) {
  const result = await Dialog.wait({
    classes: style, window: { title }, position: { width }, content, render,
    buttons: [
      { action: "save", label, default: true, callback: formValues },
      { action: "cancel", label: sbsI18n("swade-better-subsystems.UI.Cancel_19766ed6cc"), type: "button" }
    ]
  });
  return result && typeof result === "object" ? result : null;
}

export async function subsystemManager() {
  return Dialog.wait({
    classes: [...style, "sbs-subsystem-manager"], window: { title: sbsI18n("swade-better-subsystems.UI.SubsystemManager_5528f7b69a") }, position: { width: 415 },
    buttons: [
      { action: "chase", label: sbsI18n("swade-better-subsystems.UI.Chase_1ae6e6416a"), class: "sbs-subsystem-choice", default: true },
      { action: "dramatic", label: taskText("Title"), class: "sbs-subsystem-choice" }
    ]
  });
}

export async function manageChases() {
  while (true) {
    const gm = game.user.isGM;
    const scenes = gm ? [...game.scenes].filter(scene => getChase(scene)).sort((a, b) => a.name.localeCompare(b.name))
      : game.scenes.active && getChase(game.scenes.active) ? [game.scenes.active] : [];
    if (!gm && !scenes.length) {
      ui.notifications.info(sbsI18n("swade-better-subsystems.UI.TheGMhasnotpresenteda_358820037d"));
      return null;
    }
    const selection = (_event, button) => ({ action: button.dataset.action, scene: button.form.elements.scene.value });
    const buttons = [];
    if (gm) buttons.push({ action: "new", label: sbsI18n("swade-better-subsystems.UI.AddChase_04500ce46f") });
    if (scenes.length) buttons.push({ action: "open", icon: "fa-solid fa-folder-open", label: sbsI18n("swade-better-subsystems.UI.Open_ed077f3d81"), callback: selection });
    if (gm && scenes.length) buttons.push({ action: "delete", icon: "fa-solid fa-trash", label: sbsI18n("swade-better-subsystems.UI.Delete_e2d0a54968"), callback: selection });
    const result = await Dialog.wait({
      classes: style, window: { title: sbsI18n("swade-better-subsystems.UI.ChaseManager_f217616233") }, position: { width: 615 }, buttons,
      content: scenes.length ? select(sbsI18n("swade-better-subsystems.UI.Chasescene_f9c90638ce"), sbsI18n("swade-better-subsystems.UI.scene_4f48f7207c"), scenes.map(scene => [
        scene.id, scene.name + (getChase(scene).phase === "ended" ? " (finished)" : "")
      ]), scenes.find(scene => scene.id === canvas.scene?.id)?.id ?? scenes[0].id)
        : `<p>${sbsI18n("swade-better-subsystems.UI.CreateaChasescenetobegin_0a291bcc4c")}</p>`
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
      if (state && await confirmAction(sbsI18n("swade-better-subsystems.UI.DeleteChaseScene_889e1820b4"), `Permanently delete “${scene.name}” and its saved Chase?`, sbsI18n("swade-better-subsystems.UI.DeleteScene_76b6f8a0d3"))) {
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
  const form = await ask(sbsI18n("swade-better-subsystems.UI.AddChase_04500ce46f"), `
    <div class="sbs-presets">
      ${Object.entries(PRESETS).map(([id, preset], i) => `
        <label class="sbs-preset">
          <input type="radio" name="preset" value="${id}" ${i === 0 ? "checked" : ""}>
          <img src="${ROOT}/assets/${id}.webp" alt="">
          <span><strong>${preset.label}</strong><small>${sbsI18n("swade-better-subsystems.UI.percard_7dbed9f74e", {p0: (preset.skill), p1: (preset.range)})}</small></span>
        </label>`).join("")}
    </div>
    ${input(sbsI18n("swade-better-subsystems.UI.Scenename_e3fe736a01"), sbsI18n("swade-better-subsystems.UI.name_82a3537ff0"), "", 'maxlength="100"')}
    ${fileField(sbsI18n("swade-better-subsystems.UI.Scenebackdrop_1dc99bfc98"), "background", "", "image", sbsI18n("swade-better-subsystems.UI.Usepresetartwork_1cf62fa08a"))}
    ${select(sbsI18n("swade-better-subsystems.UI.Tracklayout_bd2201c657"), sbsI18n("swade-better-subsystems.UI.layout_1dc5ae5b68"), [["line", sbsI18n("swade-better-subsystems.UI.Linear_e6950b45d2")], ["grid", sbsI18n("swade-better-subsystems.UI.Dogfight44_25bdb5b289")]], sbsI18n("swade-better-subsystems.UI.line_38a9c1e721"))}
    ${input(sbsI18n("swade-better-subsystems.UI.ChaseCards_e96665b643"), sbsI18n("swade-better-subsystems.UI.length_0f82aca66a"), 9, sbsI18n("swade-better-subsystems.UI.min2max54required_a60822ae26"), sbsI18n("swade-better-subsystems.UI.number_12886f9d00"))}
    ${controlled.length ? checkbox(`Import ${controlled.length} selected token${controlled.length === 1 ? "" : "s"}`, sbsI18n("swade-better-subsystems.UI.import_d942f64886"), true) : ""}
  `, {
    width: 650, label: sbsI18n("swade-better-subsystems.UI.CreateChase_e61160ad3f"),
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
    ${input(sbsI18n("swade-better-subsystems.UI.Soundvolume_e36eb5a243"), sbsI18n("swade-better-subsystems.UI.volume_62d7a6b121"), Math.round(volume * 100), sbsI18n("swade-better-subsystems.UI.min0max100required_28ba89a6bc"), sbsI18n("swade-better-subsystems.UI.number_12886f9d00"))}
    ${Object.entries(EVENTS).map(([key, label]) => fileField(label, key, values[key], "audio", fallback[key] || "")).join("")}`;
}

export class ChaseSoundSettings extends Dialog {
  constructor() {
    const { sounds, volume } = globalSounds();
    super({
      classes: style, window: { title: sbsI18n("swade-better-subsystems.UI.ChaseDefaultSounds_241db80af2") }, position: { width: 565 },
      content: soundFields(sounds, volume),
      buttons: [
        { action: "save", label: sbsI18n("swade-better-subsystems.UI.Save_1509f561f2"), default: true, callback: async (event, button) => {
          const form = formValues(event, button);
          const sounds = Object.fromEntries(Object.keys(EVENTS).map(key => [key, filePath(form[key])]));
          await game.settings.set(ID, "sounds", { sounds, volume: Number(form.volume) / 100 });
        } },
        { action: "cancel", label: sbsI18n("swade-better-subsystems.UI.Cancel_19766ed6cc"), type: "button" }
      ]
    });
    this.addEventListener("render", event => fileButtons(event, this));
  }
}

export async function editSettings(scene, state) {
  const form = await ask(sbsI18n("swade-better-subsystems.UI.ChaseSettings_aa870a036b"), `
    ${input(sbsI18n("swade-better-subsystems.UI.Scenename_e3fe736a01"), sbsI18n("swade-better-subsystems.UI.name_82a3537ff0"), state.name, sbsI18n("swade-better-subsystems.UI.maxlength100required_49b8bb68f0"))}
    ${select("Preset", sbsI18n("swade-better-subsystems.UI.preset_d410850fd5"), Object.entries(PRESETS).map(([id, entry]) => [id, entry.label]), state.preset)}
    ${select(sbsI18n("swade-better-subsystems.UI.Maneuveringskill_bc2eb3d42a"), sbsI18n("swade-better-subsystems.UI.skill_9c53c074d7"), [["", `Preset · ${PRESETS[state.preset].skill}`], ...SKILLS.map(skill => [skill, skill])], state.skill ?? "")}
    ${input(sbsI18n("swade-better-subsystems.UI.RangeIncrement_5fa24ede03"), sbsI18n("swade-better-subsystems.UI.range_2269c0be00"), state.range, sbsI18n("swade-better-subsystems.UI.min1max10000required_7b2be559bc"), sbsI18n("swade-better-subsystems.UI.number_12886f9d00"))}
    ${fileField(sbsI18n("swade-better-subsystems.UI.Custombackdrop_5333b68c9b"), "background", state.background, "image")}
    <fieldset>
      <legend>${sbsI18n("swade-better-subsystems.UI.CardBack_f3c92ca3ea")}</legend>
      <div class="sbs-card-back-choice">
        ${select("Design", "cardBack", [...Object.entries(CARD_BACKS), ["custom", sbsI18n("swade-better-subsystems.UI.Customimage_032747a5d1")]], state.cardBack ?? DEFAULT_CARD_BACK)}
        <img class="sbs-card-back-preview" src="${esc(cardBackFor(state))}" alt="${sbsI18nAttribute("swade-better-subsystems.UI.Cardbackpreview_ac9442b3c4")}">
      </div>
      <div data-custom-card-back ${state.cardBack === "custom" ? "" : "hidden"}>
        ${fileField(sbsI18n("swade-better-subsystems.UI.Customimage_032747a5d1"), "customCardBack", state.customCardBack, "image")}
      </div>
    </fieldset>
    <details>
      <summary>${sbsI18n("swade-better-subsystems.UI.Eventsounds_562d5a5d76", {p0: (icon("volume-high"))})}</summary>
      ${soundFields(state.sounds, state.volume, globalSounds().sounds)}
    </details>
  `, { render: (event, app) => {
    fileButtons(event, app);
    const form = app.element.querySelector("form");
    form.querySelector("details").addEventListener("toggle", () => {
      app.setPosition({ height: "auto" });
      const height = app.element.getBoundingClientRect().height;
      app.setPosition({ top: Math.max(0, Math.min(app.position.top, innerHeight - height - 16)) });
    });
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
      form.elements.skill.options[0].textContent = sbsI18n("swade-better-subsystems.UI.Preset_317f67f969", {p0: (preset.skill)});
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
  const form = await ask(group ? sbsI18n("swade-better-subsystems.UI.EditParticipant_b6e3e6b21d") : sbsI18n("swade-better-subsystems.UI.AddParticipant_4d22ff5d34"), `
    ${select("Actor", sbsI18n("swade-better-subsystems.UI.actor_50c9c4aeb4"), [["", sbsI18n("swade-better-subsystems.UI.CustomparticipantGMrolls_063b9153cd")], ...choices], values.actor)}
    ${input(sbsI18n("swade-better-subsystems.UI.Displayname_2b7f6a84de"), sbsI18n("swade-better-subsystems.UI.name_82a3537ff0"), values.name, sbsI18n("swade-better-subsystems.UI.maxlength80required_602a746d96"))}
    ${select("Position", "card", state.cards.map((entry, i) => [entry.id, `Card ${i + 1}`]), values.card)}
    ${select(sbsI18n("swade-better-subsystems.UI.Operatoroverride_9f1905f8ed"), sbsI18n("swade-better-subsystems.UI.operator_06e55b6334"), [["", sbsI18n("swade-better-subsystems.UI.Useparticipantorvehiclecrew_66a38c4e09")], ...operators], values.operator ?? "")}
    ${select(sbsI18n("swade-better-subsystems.UI.Maneuveringskill_bc2eb3d42a"), sbsI18n("swade-better-subsystems.UI.skill_9c53c074d7"), [["", `Chase default · ${skillFor(state)}`], ...SKILLS.map(skill => [skill, skill])], values.skill)}
    ${fileField(sbsI18n("swade-better-subsystems.UI.Markerart_5c4cd8986f"), "img", values.img, "image")}
    ${checkbox(sbsI18n("swade-better-subsystems.UI.GrouprollforExtras_121d561988"), sbsI18n("swade-better-subsystems.UI.groupRoll_12a509ae18"), values.groupRoll)}
    ${checkbox(sbsI18n("swade-better-subsystems.UI.Restrainedifboarded4tobreak_e5a0e67a28"), sbsI18n("swade-better-subsystems.UI.boardingRestraint_7be811ae75"), values.boardingRestraint)}
  `, { label: group ? sbsI18n("swade-better-subsystems.UI.SaveParticipant_2a0d5380cf") : sbsI18n("swade-better-subsystems.UI.AddtoTrack_e361917d75"), render: (event, app) => {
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
  if (form) await dispatch(scene, state, group ? sbsI18n("swade-better-subsystems.UI.editGroup_5850b20cc4") : sbsI18n("swade-better-subsystems.UI.addGroup_f1cb82e827"), { ...form, id: group?.id });
}

export async function manageCards(scene) {
  while (true) {
    const state = getChase(scene);
    if (!state) return;
    const buttons = [
      { action: "revealAll", icon: `fa-solid fa-eye${state.showCards ? "-slash" : ""}`, label: state.showCards ? sbsI18n("swade-better-subsystems.UI.HideCards_ef3b63f001") : sbsI18n("swade-better-subsystems.UI.RevealAllCards_32a1387991") },
      { action: "shuffleTrack", icon: "fa-solid fa-shuffle", label: sbsI18n("swade-better-subsystems.UI.ShuffleTrack_5ff5cad2bb") },
      { action: "close", label: sbsI18n("swade-better-subsystems.UI.Close_7d9eb7acb1") }
    ];
    const tracks = state.layout === "line" ? [["left", sbsI18n("swade-better-subsystems.UI.Rear_3762bba210")], ["right", sbsI18n("swade-better-subsystems.UI.Front_a617590202")]] : [];
    const result = await Dialog.wait({
      classes: style, window: { title: sbsI18n("swade-better-subsystems.UI.ManageCards_067b7ffbbc") }, position: { width: 525 }, buttons,
      content: `<p>${sbsI18n("swade-better-subsystems.UI.ChaseCards_fc2c2b3c92", {p0: (state.cards.length)})}</p>
        ${tracks.map(([side, label]) => `<fieldset class="sbs-card-management"><legend>${label}</legend>
          <button type="button" data-track="${side}">${sbsI18n("swade-better-subsystems.UI.AddCard_03be352ab8", {p0: (icon("plus"))})}</button>
          <button type="button" data-track="${side}" data-remove="true">${sbsI18n("swade-better-subsystems.UI.RemoveCard_870f2e3308", {p0: (icon("minus"))})}</button></fieldset>`).join("")}`,
      render: (_event, app) => {
        for (const control of app.element.querySelectorAll("[data-track]")) {
          control.addEventListener("click", async () => {
            try {
              await dispatch(scene, getChase(scene), "track", { side: control.dataset.track, remove: !!control.dataset.remove });
              app.element.querySelector(".dialog-content p").textContent = sbsI18n("swade-better-subsystems.UI.ChaseCards_fc2c2b3c92", {p0: (getChase(scene).cards.length)});
            } catch (error) { notifyError(error); }
          });
        }
      }
    });
    if (result !== "shuffleTrack" && result !== "revealAll") return;
    if (result === "shuffleTrack" && !await confirmAction(sbsI18n("swade-better-subsystems.UI.ShuffleTrack_5ff5cad2bb"), sbsI18n("swade-better-subsystems.UI.Dealafreshsetofface_e826aa8219"), "Shuffle")) continue;
    try { await dispatch(scene, getChase(scene), result); } catch (error) { notifyError(error); }
  }
}

export async function changeActionCard(scene, state, turn, group) {
  const used = new Set(state.order.filter(entry => entry !== turn).map(entry => entry.code));
  const form = await ask(`Action Card · ${group.name}`, select("Card", sbsI18n("swade-better-subsystems.UI.code_5694d08a2e"),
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
      classes: style, window: { title: sbsI18n("swade-better-subsystems.UI.RedrawActionCard_673ba22832", {p0: (group.name)}) }, position: { width: 450 },
      buttons: [
        { action: "free", label: sbsI18n("swade-better-subsystems.UI.DrawforFree_a35a98ecbb"), default: true },
        { action: "benny", label: sbsI18n("swade-better-subsystems.UI.SpendaBenny_cc68e61a41"), disabled: !canSpend() },
        { action: "cancel", label: sbsI18n("swade-better-subsystems.UI.Cancel_19766ed6cc") }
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
    content: `<p><strong>${move.action === "F" ? sbsI18n("swade-better-subsystems.UI.FreeAction_b9a02d042e") : sbsI18n("swade-better-subsystems.UI.Action_64cff1319d")}</strong></p><p>${esc(move.detail ?? MOVES[move.help].detail)}</p>`,
    buttons: [{ action: "close", label: sbsI18n("swade-better-subsystems.UI.Close_7d9eb7acb1"), default: true }]
  });
}

export async function rollManeuver(scene, state, group, maneuver, manual = false) {
  const opponents = ["ram", "board", "force"].includes(maneuver) ? foesOnCard(state, group) : [];
  const targeted = game.user.targets.first()?.document?.getFlag(ID, "participant")?.group;
  let target = opponents.find(entry => entry.id === targeted)?.id ?? opponents[0]?.id;
  const chooseTarget = opponents.length > 1 ? select("Target", sbsI18n("swade-better-subsystems.UI.target_34a04005bc"), opponents.map(entry => [entry.id, entry.name]), target) : "";
  const spec = rollSpec(state, group, maneuver, target);
  if (!spec) return;
  const actor = actorFor(group, scene);
  let data;
  if (game.user.isGM && (!actor || manual)) {
    const mods = spec.mods.map(mod => `${esc(mod.label)} ${signed(mod.value)}`).join(" · ");
    data = await ask(spec.label, `
      ${chooseTarget}<p>${esc(group.name)}${mods ? ` · ${mods}` : ""}</p>
      ${input(sbsI18n("swade-better-subsystems.UI.Finaltotalincludemodifiers_1db2a4f5a1"), sbsI18n("swade-better-subsystems.UI.total_11239872d1"), "", sbsI18n("swade-better-subsystems.UI.required_d0a3630555"), sbsI18n("swade-better-subsystems.UI.number_12886f9d00"))}
      ${checkbox(sbsI18n("swade-better-subsystems.UI.Criticalfailure_bbdaf0a2a4"), sbsI18n("swade-better-subsystems.UI.critical_bfba703357"), false)}
    `, { label: sbsI18n("swade-better-subsystems.UI.ApplyRoll_c309a19ed3"), width: 395 });
    if (!data) return;
    target = data.target ?? target;
  } else {
    if (!actor?.isOwner) throw new Error(sbsI18n("swade-better-subsystems.UI.Theparticipantneedsanoperatoryou_8a7df95b5e"));
    const skillName = skillFor(state, group);
    const { attributes, skills, defaultValue } = traitsFor(actor, skillName);
    const choice = await ask(spec.label, chooseTarget + markup("Trait", `<select name="trait">
      <optgroup label="Attributes">${options(attributes, defaultValue)}</optgroup>
      <optgroup label="Skills">${options(skills.map(skill => [`skill:${skill.id}`, skill.name]), defaultValue)}
        ${options([["untrained", defaultValue === "untrained" ? `${skillName} (untrained)` : sbsI18n("swade-better-subsystems.UI.UntrainedSkill_899606a656")]], defaultValue)}
      </optgroup></select>`), { label: sbsI18n("swade-better-subsystems.UI.Roll_4464105f25"), width: 385 });
    if (!choice) return;
    target = choice.target ?? target;
    let roll = await rollTrait(scene, state, group, spec, choice.trait);
    if (!roll) return;
    let best = roll;
    while (actor.bennies > 0 && !roll.isCritfail) {
      const action = await Dialog.wait({
        classes: style, window: { title: spec.label }, position: { width: 400 },
        content: `<p>${sbsI18n("swade-better-subsystems.UI.rolled_293f333425", {p0: (esc(group.name))})} <strong>${best.total}</strong>${sbsI18n("swade-better-subsystems.UI.Benniesavailable_03d8964d9a", {p0: (actor.bennies)})}</p>`,
        buttons: [
          { action: "apply", label: sbsI18n("swade-better-subsystems.UI.UseResult_d994c1a3f7"), default: true },
          { action: "reroll", label: sbsI18n("swade-better-subsystems.UI.SpendBennyReroll_8601ba961b") },
          { action: "cancel", label: sbsI18n("swade-better-subsystems.UI.Cancel_19766ed6cc") }
        ]
      });
      if (action === "apply") break;
      if (action !== "reroll") return;
      if (getChase(scene)?.revision !== state.revision) throw new Error(sbsI18n("swade-better-subsystems.UI.Thechasechangedbeforethereroll_3e42014651"));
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
    yes: { label }, no: { label: sbsI18n("swade-better-subsystems.UI.Cancel_19766ed6cc") }
  });
}
