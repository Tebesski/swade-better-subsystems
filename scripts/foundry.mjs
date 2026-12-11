import {t as sbsI18n} from "./i18n.mjs";
import {
  ID, FLAG, PRESETS, EVENTS, SKILLS, DECK, LAST_CARD, MOVES, available,
  newId, backgroundFor, createChase, addGroup, addCards, place, live, current, record, effect,
  dealRound, sortOrder, startTurn, finishTurn, leave, rollSpec, resolveRoll, unrolledManeuver, resolveMove,
  undoMove, shuffleTrack, redraw, toggleTrackCard, toggleTrackPreview, CARD_BACKS, DEFAULT_CARD_BACK, restartChase
} from "./chase.mjs";
import { operatorFor, participantActor, participantStats, sceneToken, syncChaseTokens, vehicleCrew } from "./actors.mjs";
import { updateDramaticTask } from "./dramatic.mjs";

const REQUEST = "chaseRequest";
const REPLY = "chaseReply";
const CHASE_FOLDER = sbsI18n("swade-better-subsystems.UI.ChaseScenes_6dcb53511f");
let queue = Promise.resolve();
let inFlight = false;

export const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
export const subsystemRollFlavor = (label, context) => `<span data-sbs-roll-context="${esc(context)}">${esc(label)}</span>`;
export const skillFor = (state, group) => group?.skill || state.skill || PRESETS[state.preset].skill;
export const globalSounds = () => game.settings.get(ID, "sounds");
export const actorFor = operatorFor;
export const canSpendBenny = (actor, user = game.user) =>
  actor?.bennies >= 1 && (user.isGM || actor.testUserPermission(user, "OWNER"));
export const owns = (group, user = game.user, scene) =>
  !!group && !!(user?.isGM || operatorFor(group, scene)?.testUserPermission(user, "OWNER") ||
    participantActor(group, scene)?.testUserPermission(user, "OWNER"));

export function getChase(scene) {
  const state = readJSON(scene?.getFlag(ID, FLAG));
  if (!state || !Object.hasOwn(PRESETS, state.preset) || !Array.isArray(state.groups) ||
      !Array.isArray(state.cards) || !state.cards.length || !Array.isArray(state.order)) return null;
  if ((state.version ?? 1) < 2) {
    const pending = state.pending;
    const affected = pending?.type === "complication" && state.groups.find(group => group.id === pending.id)?.card;
    for (const card of state.cards) card.revealed = card.id === affected;
    if (pending) delete pending.chooserSide;
    state.showCards = false;
    delete state.hidden;
    state.version = 2;
  }
  for (const group of state.groups) {
    delete group.side;
    let stats;
    for (const key of ["handling", "speed", "scale", "toughness"]) {
      Object.defineProperty(group, key, {
        get: () => (stats ??= participantStats(group, scene))[key],
        configurable: true, enumerable: false
      });
    }
  }
  return state;
}

function readJSON(data) {
  if (typeof data !== "string") return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function numeric(value, min, max, message) {
  const n = Number(value);
  check(Number.isInteger(n) && n >= min && n <= max, message);
  return n;
}

export function filePath(value) {
  const path = String(value ?? "").trim();
  if (/^https?:\/\//i.test(path)) return path;
  if (/[:\\\u0000-\u001f]/.test(path) || path.startsWith("//")) return "";
  return path;
}

export function notifyError(error) {
  ui.notifications.error(error.message || String(error));
}

export function canChoose(state, user = game.user, scene) {
  const pending = state.pending;
  if (!pending) return false;
  if (user.isGM) return true;
  if (pending.type === "bump" && !pending.chooser) return false;
  const chooser = pending.chooser ?? pending.id;
  return owns(state.groups.find(group => group.id === chooser), user, scene);
}

function unfiledChaseScenes() {
  return game.scenes.filter(scene => !scene.folder && scene.getFlag(ID, FLAG));
}

async function prepareChaseFolder() {
  const folders = game.folders.filter(folder => folder.type === "Scene");
  const managed = folders.find(folder => folder.getFlag(ID, "chaseFolder"));
  const folder = managed ?? folders.find(folder => folder.name === CHASE_FOLDER && !folder.folder) ??
    await foundry.documents.Folder.create({ name: CHASE_FOLDER, type: "Scene" });
  const scenes = unfiledChaseScenes();
  if (scenes.length) await foundry.documents.Scene.updateDocuments(scenes.map(scene => ({ _id: scene.id, folder: folder.id })));
  if (!managed) await folder.setFlag(ID, "chaseFolder", true);
  return folder;
}

export async function organizeChaseScenes() {
  if (game.users.activeGM?.id === game.user.id && unfiledChaseScenes().length) await enqueue(prepareChaseFolder);
}

export async function createScene(config, tokens = []) {
  check(game.user.isGM, sbsI18n("swade-better-subsystems.UI.OnlytheGMcancreatea_d00a0002ac"));
  check(Object.hasOwn(PRESETS, config.preset), sbsI18n("swade-better-subsystems.UI.Chooseachasepreset_8cffdea058"));
  const preset = PRESETS[config.preset];
  const name = String(config.name ?? "").trim().slice(0, 100) || `${preset.label} Chase`;
  const state = createChase({
    name, preset: config.preset, layout: config.layout === "grid" ? "grid" : "line",
    length: numeric(config.length || 9, 2, LAST_CARD, sbsI18n("swade-better-subsystems.UI.Choosebetween2and54Chase_908b705c46")),
    range: preset.range, background: filePath(config.background), sounds: {}, volume: 0.65,
    previous: canvas.scene?.id ?? game.scenes.active?.id ?? null
  });
  for (const token of tokens.slice(0, 24)) {
    const actor = token.actor;
    if (!actor) continue;
    addGroup(state, {
      ...actorDefaults(actor), name: token.name, img: token.texture.src || actor.img,
      actor: actor.isToken ? token.uuid : actor.uuid
    });
  }
  state.effects = [];
  const folder = await enqueue(prepareChaseFolder);
  const scene = await foundry.documents.Scene.create({
    name, folder: folder.id, width: 1600, height: 900, padding: 0, navigation: true,
    grid: { type: CONST.GRID_TYPES.SQUARE, size: 100 }, tokenVision: false, fog: { exploration: false },
    levels: [{ name: sbsI18n("swade-better-subsystems.UI.Chase_1ae6e6416a"), background: { src: backgroundFor(state) } }],
    flags: { [ID]: { [FLAG]: JSON.stringify(state) } }
  });
  await syncChaseTokens(scene, state);
  await scene.view();
  return scene;
}

export function actorDefaults(actor) {
  return {
    name: actor?.name ?? "", img: actor?.prototypeToken?.texture?.src || actor?.img || "",
    actor: actor?.uuid ?? "", skill: ""
  };
}

function groupData(data) {
  const name = String(data.name ?? "").trim().slice(0, 80);
  check(name, sbsI18n("swade-better-subsystems.UI.Nametheparticipant_ac4f861019"));
  const group = {
    name, img: filePath(data.img), actor: String(data.actor || "").slice(0, 300),
    operator: String(data.operator || "").slice(0, 300),
    skill: SKILLS.includes(data.skill) ? data.skill : "",
    groupRoll: !!data.groupRoll, boardingRestraint: !!data.boardingRestraint
  };
  if (group.actor) {
    const actor = participantActor(group);
    check(actor?.documentName === "Actor", sbsI18n("swade-better-subsystems.UI.Selectanactorfortheparticipant_b801ac1d2a"));
  }
  if (group.operator) {
    const actor = participantActor({ actor: group.operator });
    check(actor?.documentName === "Actor" && !["group", "vehicle"].includes(actor.type), sbsI18n("swade-better-subsystems.UI.Selectacharacterastheoperator_abc923c672"));
  }
  return group;
}

async function dice(formula) {
  return new foundry.dice.Roll(formula).evaluate();
}

async function setTimedStatus(scene, group, actors, status) {
  for (const actor of actors) {
    const existing = actor.effects.find(effect => effect.statuses.has(status) && !effect.disabled);
    const expires = (group.turns ?? 0) + 1;
    if (existing) {
      const owner = existing.getFlag(ID, "condition");
      if (owner?.scene === scene.id && owner.group === group.id) await existing.setFlag(ID, "condition", { ...owner, expires });
      continue;
    }
    const Effect = CONFIG.ActiveEffect.documentClass;
    const effect = await Effect.fromStatusEffect(status, { parent: actor });
    effect.updateSource({ [`flags.${ID}.condition`]: { scene: scene.id, group: group.id, expires } });
    await Effect.create(effect.toObject(), { parent: actor, keepId: true, sbsInternal: true });
  }
}

export async function clearChaseConditions(scene, group, all = false) {
  const actors = new Set([participantActor(group, scene), operatorFor(group, scene), ...vehicleCrew(participantActor(group, scene))]);
  for (const actor of actors) {
    const expired = actor?.effects.filter(effect => {
      const condition = effect.getFlag(ID, "condition");
      return condition?.scene === scene.id && condition.group === group.id && (all || condition.expires <= group.turns);
    });
    if (expired?.length) await actor.deleteEmbeddedDocuments("ActiveEffect", expired.map(effect => effect.id), { sbsInternal: true });
  }
}

async function resolveConsequence(scene, state, group) {
  const skill = skillFor(state, group);
  const primary = participantActor(group, scene);
  const vehicle = primary?.type === "vehicle" || ["Driving", "Piloting", "Boating"].includes(skill);
  const driver = actorFor(group, scene);
  const roll = await dice(vehicle ? "2d6" : "1d6");
  let outcome;
  if (vehicle) {
    const n = roll.total;
    const crew = new Set([driver, ...vehicleCrew(primary)].filter(Boolean));
    let wounds = 0;
    if (n === 2) {
      wounds = (await dice("1d4")).total;
      outcome = `major collision · ${wounds} Wounds, one Vehicle Critical Hit, and occupants Distracted`;
    } else if (n <= 4) {
      wounds = 1;
      outcome = sbsI18n("swade-better-subsystems.UI.minorcollisiononeWoundandone_36e4157419");
    }
    else if (n <= 9) outcome = sbsI18n("swade-better-subsystems.UI.occupantsDistractedthroughtheirnextturn_431355e84f");
    else if (n <= 11) outcome = sbsI18n("swade-better-subsystems.UI.vehicleandoccupantsVulnerablethroughtheir_7c283dcf0b");
    else outcome = sbsI18n("swade-better-subsystems.UI.glitchrollaVehicleCriticalHit_073e88db1b");
    if (wounds && primary?.type === "vehicle") {
      await primary.update({ "system.wounds.value": primary.system.wounds.value + wounds }, { sbsInternal: true });
    }
    if (n === 2 || n >= 5 && n <= 9) await setTimedStatus(scene, group, crew, "distracted");
    if (n >= 10 && n <= 11) await setTimedStatus(scene, group, new Set([...crew, primary].filter(Boolean)), "vulnerable");
  } else if (skill === "Riding" && roll.total > 2) {
    outcome = roll.total <= 4 ? sbsI18n("swade-better-subsystems.UI.mounttakesFatigueincludingonthe_bf1fd228ad") : sbsI18n("swade-better-subsystems.UI.ridertakesFatigue_2131336cbd");
  } else if (skill === "Riding" || roll.total % 2 === 0) {
    outcome = sbsI18n("swade-better-subsystems.UI.losestherestoftheturn_9411311a56");
    if (state.active === group.id) group.lostTurn = true;
  } else outcome = sbsI18n("swade-better-subsystems.UI.takesFatigue_fcd199cab3");
  record(state, `${group.name} · ${vehicle ? sbsI18n("swade-better-subsystems.UI.OutofControl_6aa76aa63c") : sbsI18n("swade-better-subsystems.UI.Criticalfailure_bbdaf0a2a4")} ${roll.total} · ${outcome}.`, "danger");
  effect(state, "impact");
}

function chaseRollContext(scene, state, group, maneuver, target) {
  return `chase:${scene.id}:${state.revision}:${group.id}:${maneuver}:${target ?? ""}`;
}

function rollResult(user, data, group, scene, state) {
  if (data.message) {
    const message = game.messages.get(data.message);
    const actor = actorFor(group, scene);
    const roll = message?.rolls[0];
    const token = actor?.isToken ? actor.token : null;
    check(actor && message?.author?.id === user.id && actor.id === message.speaker?.actor && roll?.rollType === "trait" &&
      (!token || token.id === message.speaker.token && token.parent.id === message.speaker.scene) &&
      message.getFlag(ID, "rollContext") === chaseRollContext(scene, state, group, data.maneuver, data.target),
      sbsI18n("swade-better-subsystems.UI.TheSWADErollcouldnotbe_b2a7dcb0f1"));
    return { total: roll.total, critical: !!roll.isCritfail };
  }
  check(user.isGM, sbsI18n("swade-better-subsystems.UI.OnlytheGMcanentera_961b34c2fa"));
  return { total: numeric(data.total, -10000, 10000, sbsI18n("swade-better-subsystems.UI.Enteravalidfinalrolltotal_b52fbd684a")), critical: !!data.critical };
}

export async function postRamDamage(scene, source, target, count) {
  const token = sceneToken(scene, target);
  const useCombat = game.modules.get("swade-better-combat")?.active && token?.actor?.system.wounds &&
    typeof CONFIG.Dice.DamageRoll === "function";
  const formula = `${count}d6x`;
  const roll = useCombat ? await new CONFIG.Dice.DamageRoll(formula).evaluate() : await dice(formula);
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({actor: participantActor(source, scene), scene}),
    flavor: `Ram damage against ${esc(target.name)}`,
    flags: { [ID]: { maneuver: true }, ...(useCombat ? { swade: { targets: [{ uuid: token.uuid, name: token.name }] } } : {}) }
  }, {messageMode: game.settings.get("core", "messageMode")});
  return {total: roll.total, useCombat: !!useCombat};
}

async function playDamage(state, scene) {
  const { id, target, attackDice, defendDice } = state.pending;
  const attacker = state.groups.find(group => group.id === id);
  const defender = state.groups.find(group => group.id === target);
  const attack = await postRamDamage(scene, attacker, defender, attackDice);
  const defend = await postRamDamage(scene, defender, attacker, defendDice);
  const next = attack.useCombat && defend.useCombat ? "Resolve damage from the chat cards."
    : attack.useCombat || defend.useCombat ? "Use the damage card when available. Apply the other result on the participant’s sheet."
    : "Apply damage on their sheets.";
  record(state, `Ram damage · ${defender.name} takes ${attack.total}, ${attacker.name} takes ${defend.total}. ${next}`, "danger");
  state.pending = null;
}

async function targetRam(state, scene, group, targetId) {
  const target = state.groups.find(entry => entry.id === targetId);
  const attackSpec = rollSpec(state, group, "ram", targetId);
  check(attackSpec, sbsI18n("swade-better-subsystems.UI.Thisrollisunavailable_8b7807e2e0"));
  const sourceToken = sceneToken(scene, group);
  const targetToken = sceneToken(scene, target);
  const vehicles = game.modules.get("swade-better-vehicles")?.api;
  const applyImpact = vehicles?.applyCollisionDamage;
  check(applyImpact && sourceToken?.actor?.type === "vehicle" && targetToken?.actor &&
    !sourceToken.actor.system.status.isWrecked && !sourceToken.actor.system.status.isOutOfControl,
    "Select an operational vehicle and an actor on the same Chase Card.");
  check(!vehicles.shieldCeaseFire?.(sourceToken.actor, sourceToken), "This vehicle committed to regenerating shields this round.");

  const resolve = async (participant, maneuver, rival, spec) => {
    const operator = actorFor(participant, scene);
    const roll = operator?.rollSkill && !operator.statuses.has("incapacitated")
      ? await rollTrait(scene, state, participant, spec, traitsFor(operator, skillFor(state, participant)).defaultValue,
        maneuver, rival, { automatic: true })
      : null;
    check(roll || maneuver === "defend", "Assign a capable operator before ramming.");
    const critical = [];
    resolveRoll(state, participant, maneuver, rival,
      { total: roll?.total ?? 4, critical: !!roll?.isCritfail, unopposed: !roll }, entry => critical.push(entry));
    for (const entry of critical) await resolveConsequence(scene, state, entry);
  };
  await resolve(group, "ram", target.id, attackSpec);
  await vehicles.markVehicleAttack?.(sourceToken.actor, sourceToken);
  if (state.pending?.type !== "oppose") return;
  await resolve(target, "defend", undefined, rollSpec(state, target, "defend"));
  if (state.pending?.type !== "damage") return;

  const { attackDice, defendDice } = state.pending;
  const [hit, recoil] = await Promise.all([dice(`${attackDice}d6x`), dice(`${defendDice}d6x`)]);
  const targetDamage = await applyImpact(sourceToken, targetToken, hit.total);
  await applyImpact(targetToken, sourceToken, recoil.total);
  record(state, `Ram damage · ${target.name} takes ${hit.total}, ${group.name} takes ${recoil.total} before protection.`, "danger");
  state.pending = targetDamage?.hit && !targetToken.actor.system.status?.isWrecked && !group.bumped?.includes(target.id)
    ? { type: "bump", id: target.id, chooser: group.id, limit: 1 } : null;
}

const gmCommands = new Set([
  "settings", "addGroup", "editGroup", "removeGroup", "place", "track", "shuffleTrack",
  "deal", "activate", "setCard", "clear", "damage", "targetRam", "end", "restart", "restore", "revealAll", "flipCard", "bump"
]);
const tokenCommands = new Set(["addGroup", "editGroup", "removeGroup", "restart", "restore", "track", "undo", "move", "stop"]);

async function update(scene, request, user) {
  const { command, data, revision } = request;
  let state = getChase(scene);
  check(state, sbsI18n("swade-better-subsystems.UI.Thechasescenenolongerexists_5f2257aed1"));
  check(state.revision === revision, sbsI18n("swade-better-subsystems.UI.Thechasechangedwhileyouwere_6ab79254ac"));
  if (gmCommands.has(command)) check(user.isGM, sbsI18n("swade-better-subsystems.UI.ThistoolisforGMs_d456482fef"));
  const group = state.groups.find(entry => entry.id === data.id);
  const active = current(state);
  const oldBackground = backgroundFor(state);
  const oldCard = group?.card;
  const oldStatus = group?.status;
  state.effects = [];
  switch (command) {
    case "settings": {
      check(Object.hasOwn(PRESETS, data.preset), sbsI18n("swade-better-subsystems.UI.Chooseapreset_60891676f5"));
      const name = String(data.name ?? "").trim().slice(0, 100);
      check(name, sbsI18n("swade-better-subsystems.UI.Namethechase_15a5aaf2ba"));
      state.name = name;
      state.preset = data.preset;
      state.range = numeric(data.range, 1, 10000, sbsI18n("swade-better-subsystems.UI.EnterapositiveRangeIncrement_adea6fa174"));
      state.background = filePath(data.background);
      state.cardBack = data.cardBack === "custom" || Object.hasOwn(CARD_BACKS, data.cardBack) ? data.cardBack : DEFAULT_CARD_BACK;
      state.customCardBack = filePath(data.customCardBack ?? state.customCardBack);
      check(state.cardBack !== "custom" || state.customCardBack, sbsI18n("swade-better-subsystems.UI.Chooseoruploadanimagefor_c901f99b10"));
      state.skill = SKILLS.includes(data.skill) ? data.skill : "";
      const volume = numeric(data.volume ?? 65, 0, 100, sbsI18n("swade-better-subsystems.UI.Enteravolumefrom0to_b1369eaa42"));
      state.volume = volume / 100;
      state.sounds = Object.fromEntries(Object.keys(EVENTS).map(event => [event, filePath(data.sounds?.[event])]));
      break;
    }
    case "addGroup":
    case "editGroup": {
      const values = groupData(data);
      const destination = state.cards.find(card => card.id === data.card);
      if (command === "editGroup") {
        check(group, sbsI18n("swade-better-subsystems.UI.Participantnotfound_d700c6031d"));
        if (group.actor !== values.actor || group.operator !== values.operator) await clearChaseConditions(scene, group, true);
        Object.assign(group, values);
      } else addGroup(state, values);
      const edited = group ?? state.groups.at(-1);
      if (destination) place(state, edited, destination.id, command === "editGroup");
      break;
    }
    case "removeGroup":
      check(group, sbsI18n("swade-better-subsystems.UI.Participantnotfound_d700c6031d"));
      await clearChaseConditions(scene, group, true);
      leave(state, group, "stopped");
      state.groups = state.groups.filter(entry => entry.id !== group.id);
      state.order = state.order.filter(entry => entry.id !== group.id);
      break;
    case "place":
      check(group, sbsI18n("swade-better-subsystems.UI.Participantnotfound_d700c6031d"));
      place(state, group, data.card);
      break;
    case "restore":
      check(group, sbsI18n("swade-better-subsystems.UI.Participantnotfound_d700c6031d"));
      group.status = "chasing";
      record(state, `${group.name} rejoins the chase.`);
      break;
    case "track": {
      check(state.layout === "line", sbsI18n("swade-better-subsystems.UI.Adogfightusesafixed4_6e240c9b5f"));
      const side = data.side === "left" ? "left" : "right";
      if (data.remove) {
        check(state.cards.length > 2, sbsI18n("swade-better-subsystems.UI.KeepatleasttwoChaseCards_253a741682"));
        const card = side === "left" ? state.cards[0] : state.cards.at(-1);
        check(!state.groups.some(entry => entry.card === card.id), sbsI18n("swade-better-subsystems.UI.Movetheparticipantsoffthatcard_438ba704ac"));
        state.cards = state.cards.filter(entry => entry.id !== card.id);
        state.trackDeck.unshift(card.code);
      } else addCards(state, 1, side);
      break;
    }
    case "shuffleTrack":
      shuffleTrack(state);
      break;
    case "flipCard": {
      const card = state.cards.find(entry => entry.id === data.card);
      check(card, sbsI18n("swade-better-subsystems.UI.ChaseCardnotfound_4324398b00"));
      toggleTrackCard(state, card);
      break;
    }
    case "revealAll":
      toggleTrackPreview(state);
      break;
    case "deal": {
      check(!active && !state.order.some(turn => turn.status === "ready"), sbsI18n("swade-better-subsystems.UI.Finishthecurrentroundbeforedealing_fe066e69ce"));
      const traits = Object.fromEntries(live(state).map(entry => [entry.id, actorFor(entry, scene)?.system?.initiative ?? {}]));
      dealRound(state, traits);
      break;
    }
    case "activate":
      check(state.phase === "running", sbsI18n("swade-better-subsystems.UI.Dealinitiativefirst_61998b6a77"));
      startTurn(state, data.id);
      break;
    case "setCard": {
      const turn = state.order.find(entry => entry.id === data.id);
      check(turn?.status === "ready" && !turn.started && DECK.includes(data.code), sbsI18n("swade-better-subsystems.UI.ThatActionCardcannotbechanged_e0e4c001cf"));
      check(!state.order.some(entry => entry !== turn && entry.code === data.code), sbsI18n("swade-better-subsystems.UI.Thatcardisalreadyassigned_985a346c16"));
      turn.code = data.code;
      state.actionDeck = state.actionDeck.filter(code => code !== data.code);
      if (data.code.endsWith("X")) state.reshuffle = true;
      sortOrder(state);
      break;
    }
    case "end":
      for (const entry of state.groups) await clearChaseConditions(scene, entry, true);
      state.phase = "ended";
      state.pending = null;
      state.active = null;
      record(state, sbsI18n("swade-better-subsystems.UI.TheGMendedthechase_ebe7895c78"), "gold");
      break;
    case "restart":
      for (const entry of state.groups) await clearChaseConditions(scene, entry, true);
      state = restartChase(state);
      break;
    case "clear":
      check(state.pending, sbsI18n("swade-better-subsystems.UI.Thereisnopendingmaneuver_a6aa4ef38b"));
      record(state, sbsI18n("swade-better-subsystems.UI.TheGMclearedthependingmaneuver_3244ff16f6"));
      state.pending = null;
      break;
    case "damage":
      check(state.pending?.type === "damage", sbsI18n("swade-better-subsystems.UI.Norammingdamageispending_30244cfd14"));
      await playDamage(state, scene);
      break;
    case "targetRam":
      await targetRam(state, scene, group, data.target);
      break;
    case "bump": {
      check(state.phase === "running" && group?.status === "chasing" && !state.pending, sbsI18n("swade-better-subsystems.UI.ABumpisunavailablenow_6eccdf13ba"));
      const attacker = state.groups.find(entry => entry.id === data.chooser);
      check(!attacker || attacker.status === "chasing" && attacker.id !== group.id &&
        !attacker.bumped?.includes(group.id), sbsI18n("swade-better-subsystems.UI.ThatattackeralreadyBumpedthistarget_a136ab8cd3"));
      state.pending = { type: "bump", id: group.id, chooser: attacker?.id, limit: 1 };
      break;
    }
    case "stop":
      check(owns(group, user, scene) && group.status === "chasing" && (user.isGM || state.active === group.id && !state.pending),
        sbsI18n("swade-better-subsystems.UI.Youcannotstopthisparticipantnow_be71ffb741"));
      await clearChaseConditions(scene, group, true);
      record(state, `${group.name} stopped chasing.`);
      leave(state, group, "stopped");
      break;
    case "next":
    case "hold":
      check(owns(active, user, scene) && active?.id === data.id && state.phase === "running", sbsI18n("swade-better-subsystems.UI.Youcannotendthisturn_15ea132a94"));
      finishTurn(state, command === "hold");
      if (command === "next") await clearChaseConditions(scene, active);
      break;
    case "move":
    case "pass":
      check(["move", "bump"].includes(state.pending?.type) && canChoose(state, user, scene), sbsI18n("swade-better-subsystems.UI.Thismoveisunavailable_f6e3782801"));
      if (command === "move") resolveMove(state, data.card);
      else state.pending = null;
      break;
    case "undo": {
      const item = state.log.find(entry => entry.id === data.entry && entry.move && !entry.undone);
      const owner = state.groups.find(entry => entry.id === item?.move.group);
      check(item && (user.isGM || (item.move.choice && state.active === owner?.id &&
        item.move.round === state.round && item.move.turn === owner.turns && owns(owner, user, scene))), sbsI18n("swade-better-subsystems.UI.Thismovecannotbeundone_539854175b"));
      undoMove(state, item);
      break;
    }
    case "redraw": {
      check(owns(group, user, scene) && state.phase === "running", sbsI18n("swade-better-subsystems.UI.ThisActionCardcannotberedrawn_b9e0d01934"));
      const actor = actorFor(group, scene);
      redraw(state, group);
      if (data.benny) {
        check(canSpendBenny(actor, user) && await actor.spendBenny(),
          sbsI18n("swade-better-subsystems.UI.ThisoperatorhasnoavailableBennies_9f946c5fb5"));
      }
      break;
    }
    case "maneuver":
      check(owns(group, user, scene) && Object.hasOwn(MOVES, data.maneuver) && available(state, group, data.maneuver),
        sbsI18n("swade-better-subsystems.UI.Thismaneuverisunavailable_132b0d0c71"));
      unrolledManeuver(state, group, data.maneuver);
      break;
    case "roll": {
      check(owns(group, user, scene) && rollSpec(state, group, data.maneuver, data.target), sbsI18n("swade-better-subsystems.UI.Thisrollisunavailable_8b7807e2e0"));
      const result = rollResult(user, data, group, scene, state);
      const critical = [];
      resolveRoll(state, group, data.maneuver, data.target, result, entry => critical.push(entry));
      for (const entry of critical) await resolveConsequence(scene, state, entry);
      if (group.status !== "chasing") await clearChaseConditions(scene, group, true);
      break;
    }
    default:
      throw new Error(sbsI18n("swade-better-subsystems.UI.Unknownchasecommand_5b4a84327a"));
  }
  state.revision++;
  if (oldBackground !== backgroundFor(state)) {
    await scene.initialLevel.update({ "background.src": backgroundFor(state) });
  }
  const changes = { [`flags.${ID}.${FLAG}`]: JSON.stringify(state) };
  if (scene.name !== state.name) changes.name = state.name;
  await scene.update(changes, { sbsRestart: command === "restart" });
  // Rolls only affect canvas placement when a participant escapes.
  const syncTokens = tokenCommands.has(command) ||
    group?.card !== oldCard || group?.status !== oldStatus;
  if (syncTokens) {
    try {
      await syncChaseTokens(scene, state);
    } catch (error) {
      console.error(ID, error);
      ui.notifications.warn(sbsI18n("swade-better-subsystems.UI.Theboardsavedbutitscanvas_5f7e6af4ab"));
    }
  }
}

function enqueue(operation) {
  const work = queue.then(operation);
  queue = work.catch(() => {});
  return work;
}

const pendingTokenSyncs = new WeakMap();

export function syncSavedChaseTokens(scene) {
  if (!scene || game.users.activeGM?.id !== game.user.id) return Promise.resolve();
  const pending = pendingTokenSyncs.get(scene);
  if (pending) return pending;
  const work = enqueue(async () => {
    if (game.users.activeGM?.id !== game.user.id) return;
    const state = getChase(scene);
    if (state) await syncChaseTokens(scene, state);
  }).finally(() => pendingTokenSyncs.delete(scene));
  pendingTokenSyncs.set(scene, work);
  return work;
}

function execute(request, user) {
  return enqueue(() => {
    check(game.users.activeGM?.id === game.user.id, sbsI18n("swade-better-subsystems.UI.TheprimaryGMchangedTryagain_ff74622643"));
    check(user.isGM || user.active, sbsI18n("swade-better-subsystems.UI.Therequestingplayerisdisconnected_1e493db809"));
    const scene = game.scenes.get(request.scene);
    return request.subsystem === "dramatic" ? updateDramaticTask(scene, request, user) : update(scene, request, user);
  });
}

const pendingActivity = new WeakMap();

export function logExternal(scene, actor, matches, describe) {
  if (game.users.activeGM?.id !== game.user.id || !scene) return;
  const expected = getChase(scene);
  if (expected?.phase !== "running") return;
  const group = expected && current(expected);
  if (!group || !matches(group, actor, scene)) return;
  const text = `${actor.name} · ${typeof describe === "function" ? describe() : describe}`;
  const pending = pendingActivity.get(scene);
  if (pending?.round === expected.round && pending.active === group.id && pending.revision === expected.revision) {
    pending.entries.push(text);
    return;
  }
  const batch = { round: expected.round, active: group.id, revision: expected.revision, entries: [text] };
  pendingActivity.set(scene, batch);
  return enqueue(async () => {
    if (pendingActivity.get(scene) === batch) pendingActivity.delete(scene);
    if (game.users.activeGM?.id !== game.user.id) return;
    const state = getChase(scene);
    if (state?.phase !== "running" || !game.scenes.has(scene.id)) return;
    state.effects = [];
    for (const entry of batch.entries.slice(-30)) {
      record(state, entry).round = batch.round;
    }
    await scene.update({ [`flags.${ID}.${FLAG}`]: JSON.stringify(state) }, { sbsActivityOnly: true });
  }).catch(error => console.error(ID, error));
}

export function refreshVehicleTokens(actor) {
  if (game.users.activeGM?.id !== game.user.id) return;
  const scenes = [...game.scenes].filter(scene => {
    const state = getChase(scene);
    return state?.phase !== "ended" && state?.groups.some(group => participantActor(group, scene)?.uuid === actor.uuid);
  });
  if (!scenes.length) return;
  return Promise.all(scenes.map(syncSavedChaseTokens)).catch(notifyError);
}

function changedFlag(changes, flag) {
  return foundry.utils.getProperty(changes, `flags.${ID}.${flag}`) ?? changes[`flags.${ID}.${flag}`];
}

export function registerRequests() {
  Hooks.on("updateUser", (user, changes, _options, author) => {
    const request = readJSON(changedFlag(changes, REQUEST));
    // Authorize the request using the updater ID supplied by Foundry.
    if (!request?.id || !request.data || !Number.isInteger(request.revision) ||
      author !== user.id || game.users.activeGM?.id !== game.user.id) return;
    execute(request, user).then(
      () => user.setFlag(ID, REPLY, JSON.stringify({ id: request.id })),
      error => user.setFlag(ID, REPLY, JSON.stringify({ id: request.id, error: error.message }))
    ).catch(error => console.error(ID, error));
  });
}

export async function dispatch(scene, state, command, data = {}, subsystem) {
  const gm = game.users.activeGM;
  check(gm, sbsI18n("swade-better-subsystems.UI.AGMmustbeconnectedto_a295c9d380"));
  const request = { scene: scene.id, revision: state?.revision ?? 0, id: newId(), command, data, subsystem };
  if (gm.id === game.user.id) return execute(request, game.user);
  check(!inFlight, sbsI18n("swade-better-subsystems.UI.WaitfortheGMtoresolve_0dd4768c19"));
  inFlight = true;
  let hook, timer;
  try {
    await new Promise((resolve, reject) => {
      hook = Hooks.on("updateUser", (user, changes, _options, author) => {
        if (user.id !== game.user.id || author !== gm.id) return;
        const reply = readJSON(changedFlag(changes, REPLY));
        if (reply?.id !== request.id) return;
        if (reply.error) reject(new Error(reply.error));
        else resolve();
      });
      timer = setTimeout(() => reject(new Error(sbsI18n("swade-better-subsystems.UI.TheGMdidnotrespondCheck_6b6580957a"))), 12000);
      game.user.setFlag(ID, REQUEST, JSON.stringify(request)).catch(reject);
    });
  } finally {
    Hooks.off("updateUser", hook);
    clearTimeout(timer);
    inFlight = false;
  }
}

export function traitsFor(actor, skillName) {
  const skills = [...(actor?.itemTypes.skill ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const skill = skills.find(item => [item.system.swid, item.name].some(value => value?.toLowerCase() === skillName.toLowerCase()));
  const attributes = Object.keys(actor?.system?.attributes ?? {}).map(key => [
    `attribute:${key}`, game.i18n.localize(CONFIG.SWADE.attributes[key]?.long ?? key)
  ]);
  return { attributes, skills, defaultValue: skill ? `skill:${skill.id}` : "untrained" };
}

export async function rollTrait(scene, state, group, spec, trait, maneuver, target, { automatic = false } = {}) {
  check(getChase(scene)?.revision === state.revision, sbsI18n("swade-better-subsystems.UI.Thechasechangedwhileyouwere_6ab79254ac"));
  const actor = actorFor(group, scene);
  check(actor?.rollSkill, sbsI18n("swade-better-subsystems.UI.AssignaSWADEcharacterasthe_c47053c112"));
  const title = sbsI18n("swade-better-subsystems.UI.Chase_5abf9dea99", {p0: (spec.label)});
  // An actor may still be in another combat with an Action Card of their own.
  const inheritedJoker = actor.hasJoker ? [{ label: sbsI18n("swade-better-subsystems.UI.RemovecombattrackerJoker_a14ebee72a"), value: -2 }] : [];
  if (!automatic && group.groupRoll && !actor.isWildcard) ui.notifications.info(sbsI18n("swade-better-subsystems.UI.UseGroupRollintheSWADE_6257e57e87"));
  const options = {
    rof: 1, title, flavour: subsystemRollFlavor(title, chaseRollContext(scene, state, group, maneuver, target)),
    additionalMods: [...spec.mods, ...inheritedJoker], sbsManeuver: true,
    ...(automatic ? { suppressChat: true, effectFlags: ["ram", "maneuver"], groupRoll: group.groupRoll } : {})
  };
  const [type, key] = trait.split(":");
  const roll = await (type === "attribute" ? actor.rollAttribute(key, options) : actor.rollSkill(key ?? null, options));
  return automatic ? roll?.evaluate() : roll;
}

export function sceneChanged(changes) {
  return changedFlag(changes, FLAG) !== undefined;
}

export function playSound(path, volume) {
  if (path) return foundry.audio.AudioHelper.play({ src: path, volume, loop: false }, false)
    .catch(error => console.warn(ID, error));
}
