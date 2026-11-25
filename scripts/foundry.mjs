import {t as sbsI18n} from "./i18n.mjs";
import {
  ID, FLAG, PRESETS, EVENTS, SKILLS, DECK, LAST_CARD, MOVES, available,
  newId, backgroundFor, createChase, addGroup, addCards, place, live, current, record, effect,
  dealRound, sortOrder, startTurn, finishTurn, leave, rollSpec, resolveRoll, unrolledManeuver, resolveMove,
  undoMove, shuffleTrack, redraw, toggleTrackCard, toggleTrackPreview, CARD_BACKS, DEFAULT_CARD_BACK, restartChase
} from "./chase.mjs";
import { operatorFor, participantActor, participantStats, syncChaseTokens, vehicleCrew } from "./actors.mjs";
import { updateDramaticTask } from "./dramatic.mjs";

const REQUEST = "chaseRequest";
const REPLY = "chaseReply";
const CHASE_FOLDER = sbsI18n("swade-better-subsystems.UI.ChaseScenes_6dcb53511f");
let queue = Promise.resolve();
let inFlight = false;

export const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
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
  if (!state) return null;
  if (state.version < 2) {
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
    for (const [key, value] of Object.entries(participantStats(group, scene))) {
      delete group[key];
      Object.defineProperty(group, key, { value, configurable: true, enumerable: false });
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
  if (managed) return managed;
  const folder = folders.find(folder => folder.name === CHASE_FOLDER && !folder.folder) ??
    await foundry.documents.Folder.create({ name: CHASE_FOLDER, type: "Scene" });
  const scenes = unfiledChaseScenes();
  if (scenes.length) await foundry.documents.Scene.updateDocuments(scenes.map(scene => ({ _id: scene.id, folder: folder.id })));
  await folder.setFlag(ID, "chaseFolder", true);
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
  const vehicle = primary?.type === "vehicle" || [sbsI18n("swade-better-subsystems.UI.Driving_d61f3033cb"), sbsI18n("swade-better-subsystems.UI.Piloting_025fbd244e"), sbsI18n("swade-better-subsystems.UI.Boating_18761524b7")].includes(skill);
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

function rollResult(user, data, group, scene) {
  if (data.message) {
    const message = game.messages.get(data.message);
    const actor = actorFor(group, scene);
    const roll = message?.rolls[0];
    check(message?.author?.id === user.id && actor?.id === message.speaker?.actor && roll?.rollType === "trait" &&
      message.flavor?.includes("Chase ·"),
      sbsI18n("swade-better-subsystems.UI.TheSWADErollcouldnotbe_b2a7dcb0f1"));
    return { total: roll.total, critical: !!roll.isCritfail };
  }
  check(user.isGM, sbsI18n("swade-better-subsystems.UI.OnlytheGMcanentera_961b34c2fa"));
  return { total: numeric(data.total, -10000, 10000, sbsI18n("swade-better-subsystems.UI.Enteravalidfinalrolltotal_b52fbd684a")), critical: !!data.critical };
}

async function playDamage(state) {
  const { id, target, attackDice, defendDice } = state.pending;
  const attacker = state.groups.find(group => group.id === id);
  const defender = state.groups.find(group => group.id === target);
  const attack = await dice(`${attackDice}d6x`);
  const defend = await dice(`${defendDice}d6x`);
  await attack.toMessage({ flavor: `Ram damage against ${esc(defender.name)}` });
  await defend.toMessage({ flavor: `Ram damage against ${esc(attacker.name)}` });
  record(state, `Ram damage · ${defender.name} takes ${attack.total}, ${attacker.name} takes ${defend.total}. Apply damage on their sheets.`, "danger");
  state.pending = null;
}

const gmCommands = new Set([
  "settings", sbsI18n("swade-better-subsystems.UI.addGroup_f1cb82e827"), sbsI18n("swade-better-subsystems.UI.editGroup_5850b20cc4"), sbsI18n("swade-better-subsystems.UI.removeGroup_e0e953c021"), "place", "track", sbsI18n("swade-better-subsystems.UI.shuffleTrack_c9933df7b4"),
  "deal", "activate", sbsI18n("swade-better-subsystems.UI.setCard_492bad545e"), "clear", "damage", "end", "restart", "restore", sbsI18n("swade-better-subsystems.UI.revealAll_b30d2a7f69"), sbsI18n("swade-better-subsystems.UI.flipCard_64de4ced7e"), "bump"
]);
const tokenCommands = new Set([sbsI18n("swade-better-subsystems.UI.addGroup_f1cb82e827"), sbsI18n("swade-better-subsystems.UI.editGroup_5850b20cc4"), sbsI18n("swade-better-subsystems.UI.removeGroup_e0e953c021"), "place", "restart", "restore", "track", "undo", "move", "stop", "roll"]);

async function update(scene, request, user) {
  const { command, data, revision } = request;
  let state = getChase(scene);
  check(state, sbsI18n("swade-better-subsystems.UI.Thechasescenenolongerexists_5f2257aed1"));
  check(state.revision === revision, sbsI18n("swade-better-subsystems.UI.Thechasechangedwhileyouwere_6ab79254ac"));
  if (gmCommands.has(command)) check(user.isGM, sbsI18n("swade-better-subsystems.UI.ThistoolisforGMs_d456482fef"));
  const group = state.groups.find(entry => entry.id === data.id);
  const active = current(state);
  const oldBackground = backgroundFor(state);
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
      await playDamage(state);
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
      const result = rollResult(user, data, group, scene);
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
  if (tokenCommands.has(command)) {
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

export function syncSavedChaseTokens(scene) {
  return enqueue(async () => {
    if (game.users.activeGM?.id !== game.user.id) return;
    const state = getChase(scene);
    if (state) await syncChaseTokens(scene, state);
  });
}

function execute(request, user) {
  return enqueue(() => {
    check(game.users.activeGM?.id === game.user.id, sbsI18n("swade-better-subsystems.UI.TheprimaryGMchangedTryagain_ff74622643"));
    check(user.isGM || user.active, sbsI18n("swade-better-subsystems.UI.Therequestingplayerisdisconnected_1e493db809"));
    const scene = game.scenes.get(request.scene);
    return request.subsystem === "dramatic" ? updateDramaticTask(scene, request, user) : update(scene, request, user);
  });
}

export function logExternal(scene, actor, matches, text) {
  if (game.users.activeGM?.id !== game.user.id || !scene) return;
  const expected = getChase(scene);
  const group = expected && current(expected);
  if (!group || !matches(group, actor, scene) || expected.phase !== "running") return;
  return enqueue(async () => {
    const state = getChase(scene);
    if (!state || state.phase !== "running") return;
    state.effects = [];
    record(state, `${actor.name} · ${text}`);
    await scene.setFlag(ID, FLAG, JSON.stringify(state));
  }).catch(error => console.error(ID, error));
}

export function refreshVehicleTokens(actor) {
  if (game.users.activeGM?.id !== game.user.id) return;
  const scenes = [...game.scenes].filter(scene => {
    const state = getChase(scene);
    return state?.phase !== "ended" && state?.groups.some(group => participantActor(group, scene)?.uuid === actor.uuid);
  });
  if (!scenes.length) return;
  return enqueue(async () => {
    for (const scene of scenes) {
      const state = getChase(scene);
      if (state) await syncChaseTokens(scene, state);
    }
  }).catch(notifyError);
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

export async function rollTrait(scene, state, group, spec, trait) {
  const actor = actorFor(group, scene);
  check(actor?.rollSkill, sbsI18n("swade-better-subsystems.UI.AssignaSWADEcharacterasthe_c47053c112"));
  const title = sbsI18n("swade-better-subsystems.UI.Chase_5abf9dea99", {p0: (spec.label)});
  // An actor may still be in another combat with an Action Card of their own.
  const inheritedJoker = actor.hasJoker ? [{ label: sbsI18n("swade-better-subsystems.UI.RemovecombattrackerJoker_a14ebee72a"), value: -2 }] : [];
  if (group.groupRoll && !actor.isWildcard) ui.notifications.info(sbsI18n("swade-better-subsystems.UI.UseGroupRollintheSWADE_6257e57e87"));
  const options = { rof: 1, title, flavour: title, additionalMods: [...spec.mods, ...inheritedJoker], sbsManeuver: true };
  const [type, key] = trait.split(":");
  if (type === "attribute") return actor.rollAttribute(key, options);
  return actor.rollSkill(key ?? null, options);
}

export function sceneChanged(changes) {
  return changedFlag(changes, FLAG) !== undefined;
}

export function playSound(path, volume) {
  if (path) return foundry.audio.AudioHelper.play({ src: path, volume, loop: false }, false)
    .catch(error => console.warn(ID, error));
}
