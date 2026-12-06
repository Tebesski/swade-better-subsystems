import {t as sbsI18n} from "./i18n.mjs";
import { ID, FLAG, current, distance, live } from "./chase.mjs";
import { belongsTo, participantActor, tokenInfo } from "./actors.mjs";
import { getChase, logExternal, refreshVehicleTokens } from "./foundry.mjs";

function groupFor(state, scene, actor, token) {
  const id = tokenInfo(token)?.group;
  if (id) return live(state).find(group => group.id === id);
  const acting = current(state);
  if (acting && belongsTo(acting, actor, scene)) return acting;
  return live(state).find(group => belongsTo(group, actor, scene));
}

function chaseContext() {
  const scene = canvas.scene;
  const state = getChase(scene);
  return state?.phase === "running" ? { scene, state } : null;
}

function hasLabel(list, label) {
  const localized = game.i18n.localize(label);
  return list.some(mod => mod.label === label || mod.label === localized);
}

function removeLabels(list, labels) {
  const matching = new Set(labels.flatMap(label => [label, game.i18n.localize(label)]));
  for (let i = list.length - 1; i >= 0; i--) {
    if (matching.has(list[i].label)) list.splice(i, 1);
  }
}

function attackModifiers(source, target, skill, weapon, ranged, melee, mods, nonstacking) {
  const context = chaseContext();
  if (!context) return;
  const { scene, state } = context;
  const attacker = groupFor(state, scene, weapon.actor ?? skill?.actor ?? source?.actor, source);
  if (!attacker) return;
  const defender = groupFor(state, scene, target?.actor, target);
  const rollMods = CONFIG.SWADE.rollModifiers;
  const unstable = rollMods.attack.modifiers.unstable;
  const shooter = skill?.actor ?? source?.actor;
  if (!attacker.steady && ranged && participantActor(attacker, scene)?.type === "vehicle" &&
      !shooter?.getSingleItemBySwid("steady-hands", "edge") && !hasLabel(mods, unstable.label)) {
    mods.push({ ...unstable });
  }
  if (attacker.evade) mods.push({ label: sbsI18n("swade-better-subsystems.UI.ChaseEvadeattacker_fbad3ed1ed"), value: attacker.evade });
  if (!defender) return;
  const cards = distance(state, attacker.card, defender.card);
  const range = rollMods.range.modifiers;
  removeLabels(mods, Object.values(range).map(mod => mod.label));
  if (ranged && weapon.range) {
    const inches = cards * state.range;
    const limits = weapon.range;
    const bracket = inches > limits.long ? "extreme" : inches > limits.medium ? "long" : inches > limits.short ? "medium" : null;
    if (bracket) mods.push({ ...range[bracket], label: sbsI18n("swade-better-subsystems.UI.Chase_28de1763bd", {p0: (game.i18n.localize(range[bracket].label)), p1: (inches)}) });
    if (inches > limits.extreme) ui.notifications.warn(sbsI18n("swade-better-subsystems.UI.ThetargetisbeyondsExtreme_5af6a94812", {p0: (weapon.name), p1: (inches)}));
  }
  if (melee && !ranged && cards > 0) ui.notifications.warn(sbsI18n("swade-better-subsystems.UI.Ameleetargetmustbeon_d8936d4fcc"));
  if (cards < 1 && nonstacking.bestCover?.label === "SWADE.Cover.MediumProne") delete nonstacking.bestCover;
  if (defender.evade) mods.push({ label: sbsI18n("swade-better-subsystems.UI.ChaseEvadetarget_015be93f18"), value: defender.evade });
  const vulnerable = rollMods.trait.modifiers.targetVulnerable.label;
  if (defender.steady && !target?.hasStatusEffect("vulnerable") && !hasLabel(mods, vulnerable)) {
    mods.push({ label: sbsI18n("swade-better-subsystems.UI.ChaseTargetHoldingSteady_d15b867a34"), value: 2 });
  }
}

function traitModifiers(actor, mods, options) {
  if (options.sbsManeuver) return;
  const context = chaseContext();
  if (!context) return;
  const { scene, state } = context;
  const group = groupFor(state, scene, options.item?.actor ?? actor);
  if (!group) return;
  if (group.steady && options.item?.type === "weapon") {
    const mod = CONFIG.SWADE.rollModifiers;
    removeLabels(mods, [mod.attack.modifiers.unstable.label, mod.trait.modifiers.running.label]);
  }
  addJoker(state, group, mods);
}

function addJoker(state, group, mods) {
  if (state.order.some(turn => turn.id === group?.id && turn.code?.endsWith("X")) && !hasLabel(mods, "SWADE.Joker")) {
    mods.push({ label: sbsI18n("swade-better-subsystems.UI.ChaseJoker_b74eeac446"), value: 2 });
  }
}

function onChat(message) {
  if (game.users.activeGM?.id !== game.user.id || message.blind || message.whisper.length ||
      message.getFlag(ID, "maneuver") || message.getFlag(ID, "rollContext")) return;
  const { scene: sceneId, token, actor: actorId } = message.speaker;
  const scene = game.scenes.get(sceneId ?? message.author?.viewedScene);
  if (!scene?.getFlag(ID, FLAG)) return;
  const actor = scene?.tokens.get(token)?.actor ?? game.actors.get(actorId);
  if (!actor) return;
  logExternal(scene, actor, belongsTo, () => {
    const publicFlavor = new DOMParser().parseFromString(message.flavor ?? "", "text/html").body.textContent.trim().slice(0, 140);
    const rolls = message.rolls.map(roll => roll.total).filter(Number.isFinite);
    return rolls.length ? `${publicFlavor || "Roll"} · ${rolls.join(", ")}`
      : publicFlavor || sbsI18n("swade-better-subsystems.UI.Postedachataction_60360314f2");
  });
}

function tagSubsystemRoll(message) {
  // SWADE rebuilds the roll in its dialog, but preserves the supplied flavor.
  const flavor = message.flavor;
  if (!flavor?.startsWith('<span data-sbs-roll-context="')) return;
  const marker = new DOMParser().parseFromString(flavor, "text/html").body.firstElementChild;
  const context = marker?.dataset.sbsRollContext;
  if (context) message.updateSource({ [`flags.${ID}.rollContext`]: context, flavor: marker.innerHTML });
}

function userAction(actor, options, userId, label) {
  if (!actor || options.sbsInternal || game.users.activeGM?.id !== game.user.id) return;
  const user = game.users.get(userId);
  if (!user) return;
  const scene = game.scenes.get(user?.viewedScene) ?? game.scenes.active;
  if (user?.isGM || actor.testUserPermission(user, "OWNER")) logExternal(scene, actor, belongsTo, label);
}

export function registerIntegration() {
  Hooks.on("swadeCalculateDefaultAttackMods", attackModifiers);
  Hooks.on("swadePreRollSkill", (actor, _skill, _roll, mods, options) => traitModifiers(actor, mods, options));
  Hooks.on("swadePreRollAttribute", (actor, _attribute, _roll, mods, options) => traitModifiers(actor, mods, options));
  Hooks.on("swadeRollDamage", (actor, item, _roll, mods) => {
    const context = chaseContext();
    if (context) addJoker(context.state, groupFor(context.state, context.scene, item.actor ?? actor), mods);
  });
  Hooks.on("preCreateChatMessage", tagSubsystemRoll);
  Hooks.on("createChatMessage", onChat);
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if ("system" in changes) userAction(actor, options, userId, sbsI18n("swade-better-subsystems.UI.Updatedactorsheet_3dcb7e44b7"));
    if (actor.type === "vehicle" && changes.system?.crew) refreshVehicleTokens(actor);
  });
  Hooks.on("updateItem", (item, changes, options, userId) => {
    if ("system" in changes) userAction(item.actor, options, userId, sbsI18n("swade-better-subsystems.UI.Updated_c53667222a", {p0: (item.name)}));
  });
  for (const action of ["create", "update", "delete"]) {
    Hooks.on(`${action}ActiveEffect`, (effect, ...args) => {
      const [options, userId] = args.slice(-2);
      const parent = effect.parent;
      const actor = parent?.documentName === "Actor" ? parent : parent?.actor;
      userAction(actor, options, userId, sbsI18n("swade-better-subsystems.UI.Changed_3c13ae4fe8", {p0: (effect.name)}));
    });
  }
}
