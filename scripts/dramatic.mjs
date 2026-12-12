import { ID, DECK, cardInfo, dealActionCard, newId, shuffle } from "./chase.mjs";
import { concreteImage, resolveTokenImage, sourceDocument } from "./actors.mjs";
import { t } from "./i18n.mjs";

export const TASK_FLAG = "dramaticTask";
export const taskText = (key, data) => t(`swade-better-subsystems.Dramatic.${key}`, data);
export const TASK_PRESETS = { challenging: [4, 3], difficult: [6, 4], complex: [8, 5] };

function requireTask(condition, key) {
  if (!condition) throw new Error(taskText(key));
}

function integer(value, min, max) {
  const number = Number(value);
  requireTask(value !== "" && value != null && Number.isInteger(number) && number >= min && number <= max, "InvalidNumbers");
  return number;
}

function taskCollection(scene) {
  const raw = scene?.getFlag(ID, TASK_FLAG);
  try {
    const saved = JSON.parse(raw);
    if (Array.isArray(saved?.tasks)) return saved;
    if (saved?.id) return { tasks: [saved], presentedId: saved.presented ? saved.id : null };
  } catch { /* No saved collection. */ }
  return { tasks: [], presentedId: null };
}

export const dramaticTasks = scene => taskCollection(scene).tasks;
export function getDramaticTask(scene, id) {
  const collection = taskCollection(scene);
  return collection.tasks.find(task => task.id === (id ?? collection.presentedId));
}

export function taskActor(uuid) {
  const doc = sourceDocument(uuid);
  const actor = doc?.documentName === "Token" ? doc.actor : doc;
  return actor?.documentName === "Actor" && ["character", "npc"].includes(actor.type) ? actor : null;
}

export function newTask(revision = 0) {
  return {
    id: newId(), revision, phase: "setup", presented: false, participants: [], lead: null,
    round: 0, order: [], support: {}, actionDeck: shuffle(DECK), reshuffle: false, log: [],
    undo: null, combatRound: null
  };
}

function configure(task, data) {
  task.name = String(data.name ?? "").trim().slice(0, 100);
  requireTask(task.name, "NameRequired");
  task.failureText = String(data.failureText ?? task.failureText ?? "").trim().slice(0, 200);
  task.successText = String(data.successText ?? task.successText ?? "").trim().slice(0, 200);
  requireTask(Array.isArray(data.stages) && data.stages.length >= 1 && data.stages.length <= 12, "StageCount");
  const setup = task.phase === "setup";
  if (setup) {
    task.roundLimit = integer(data.roundLimit, 1, 99);
    task.mode = ["single", "group", "graded"].includes(data.mode) ? data.mode : "group";
  } else requireTask(data.stages.length === task.stages.length, "StageCount");
  task.stages = data.stages.map((stage, index) => ({
    name: String(stage.name ?? "").trim().slice(0, 80), skill: String(stage.skill ?? "").trim().slice(0, 80),
    goal: setup ? integer(stage.goal, 1, 99) : task.stages[index].goal,
    modifier: integer(stage.modifier, -20, 20), tokens: setup ? 0 : task.stages[index].tokens,
    mode: setup ? (["single", "group", "graded"].includes(stage.mode) ? stage.mode : "inherit") : task.stages[index].mode,
    lead: stage.lead && taskParticipant(task, stage.lead) ? stage.lead : null
  }));
}

export const activeTaskTurn = task => task.phase === "running" ? task.order.find(turn => !turn.result) : null;
export const taskStage = task => task.stages.find(stage => stage.tokens < stage.goal);
export const taskParticipant = (task, id) => task.participants.find(participant => participant.id === id);
export const taskStageMode = (task, stage = taskStage(task)) => !stage?.mode || stage.mode === "inherit" ? task.mode : stage.mode;
export const taskStageLead = (task, stage = taskStage(task)) => stage?.lead ?? task.lead;
export const canAttemptTask = (task, id) => taskStageMode(task) !== "single" || taskStageLead(task) === id;
export const taskSupportTargets = (task, id) => task.participants.filter(p => p.id !== id && canAttemptTask(task, p.id));
const club = turn => turn?.code?.endsWith("C");
const LOG_LIMIT = 60;

export function dramaticCombat(scene) {
  return game.combats?.find(combat => combat.active && combat.scene?.id === scene.id && combat.round > 0);
}

function combatTurn(combat, participant) {
  const actor = taskActor(participant.actor);
  if (!actor) return null;
  const matches = combat.turns.filter(turn => turn.actor?.uuid === actor.uuid);
  return matches.find(turn => turn.id === combat.combatant?.id) ?? matches[0];
}

function combatCard(turn) {
  const source = turn?.groupLeader ?? turn;
  const { cardValue, suitValue, hasJoker } = source?.system ?? {};
  if (hasJoker) return cardValue === 99 ? "1X" : "2X";
  const rank = ["J", "Q", "K", "A"][cardValue - 11] ?? cardValue;
  const code = `${rank}${"CDHS"[suitValue - 1]}`;
  return DECK.includes(code) ? code : null;
}

export function dealTaskRound(task, combat = null) {
  requireTask(["setup", "running"].includes(task.phase) && !activeTaskTurn(task) && task.round < task.roundLimit, "RoundUnavailable");
  requireTask(task.participants.length, "AddParticipantFirst");
  task.order = [];
  if (combat) {
    const key = `${combat.id}:${combat.round}`;
    requireTask(task.combatRound !== key, "CombatRoundUsed");
    for (const participant of task.participants) {
      const turn = combatTurn(combat, participant);
      const code = combatCard(turn);
      requireTask(code, "MissingCombatCard");
      task.order.push({ id: participant.id, code, initiative: combat.turns.indexOf(turn) });
    }
    task.order.sort((a, b) => a.initiative - b.initiative);
    task.combatRound = key;
  } else {
    if (task.reshuffle) task.actionDeck = shuffle(DECK);
    task.reshuffle = false;
    for (const participant of task.participants) {
      const traits = taskActor(participant.actor)?.system.initiative ?? {};
      task.order.push({ id: participant.id, code: dealActionCard(task, traits) });
    }
    task.order.sort((a, b) => cardInfo(b.code).order - cardInfo(a.code).order);
  }
  task.round++;
  task.phase = "running";
  task.undo = null;
  recordTask(task, { kind: "RoundStarted", round: task.round });
}

function recordTask(task, event) {
  task.log.unshift(event);
  task.log.length = Math.min(task.log.length, LOG_LIMIT);
}

export function taskRollModifiers(task, turn, action, target, actor) {
  const mods = [];
  const receiving = task.order.find(entry => entry.id === target);
  if (action === "attempt") {
    const stage = taskStage(task);
    if (stage.modifier) mods.push({ label: taskText("DifficultyModifier"), value: stage.modifier });
    const assistance = task.support[turn.id];
    if (assistance?.bonus) mods.push({ label: taskText("Support"), value: Math.min(4, assistance.bonus) });
    if (assistance?.penalty) mods.push({ label: taskText("SupportCritical"), value: assistance.penalty });
  } else if (club(receiving)) {
    mods.push({ label: taskText("RecipientComplication"), value: -2 });
  }
  if (club(turn)) mods.push({ label: taskText("Complication"), value: -2 });
  const joker = (turn.code.endsWith("X") ? 2 : 0) - (actor?.hasJoker ? 2 : 0);
  if (joker) mods.push({ label: taskText("ActionCardModifier"), value: joker });
  return mods;
}

export function resolveTaskTurn(task, action, { total, critical = false, target, message } = {}) {
  const turn = activeTaskTurn(task);
  requireTask(turn, "RoundUnavailable");
  const participant = taskParticipant(task, turn.id);
  requireTask(["attempt", "support", "pass"].includes(action), "ActionUnavailable");
  if (action === "attempt") requireTask(canAttemptTask(task, turn.id), "LeadOnly");
  if (action === "support") requireTask(taskSupportTargets(task, turn.id).some(p => p.id === target), "InvalidSupport");
  if (action !== "pass") requireTask(Number.isFinite(total), "InvalidNumbers");
  task.undo = {
    phase: task.phase, stages: task.stages.map(stage => stage.tokens), support: structuredClone(task.support),
    turn: turn.id, previousLogTail: task.log[LOG_LIMIT - 1]
  };
  task.outcomeDismissed = false;
  delete task.support[turn.id];
  const successes = !critical && total >= 4 ? Math.floor(total / 4) : 0;
  const event = { kind: action, name: participant.name, total, critical, message };
  if (action === "attempt") {
    const stage = taskStage(task);
    const loss = critical ? task.stages.findLast(entry => entry.tokens > 0) : null;
    const earned = Math.min(stage.goal - stage.tokens, successes);
    if (loss) loss.tokens--;
    stage.tokens += earned;
    event.amount = earned - (loss ? 1 : 0);
    if (club(turn) && !successes) task.phase = "complication";
    else if (!taskStage(task)) task.phase = "success";
  } else if (action === "support") {
    const support = task.support[target] ??= { bonus: 0, penalty: 0 };
    event.target = taskParticipant(task, target).name;
    event.amount = critical ? -2 : Math.min(2, successes);
    if (critical) support.penalty += event.amount;
    else support.bonus = Math.min(4, support.bonus + event.amount);
  }
  turn.result = action;
  recordTask(task, event);
  if (task.phase === "running" && !activeTaskTurn(task) && task.round >= task.roundLimit) {
    task.phase = taskStageMode(task) === "graded" ? "complete" : "expired";
  }
}

export function taskRollTitle(action) {
  return `${taskText("Title")} · ${taskText(action === "support" ? "Support" : "Attempt")}`;
}

export function taskRollContext(task, turn, action, target) {
  return `${task.id}:${task.revision}:${turn.id}:${action}:${target ?? ""}`;
}

function resultFor(user, task, turn, action, actor, data) {
  if (!data.message) {
    requireTask(user.isGM, "GMOnly");
    return { total: integer(data.total, -10000, 10000), critical: !!data.critical };
  }
  const message = game.messages.get(data.message);
  const roll = message?.rolls[0];
  const token = actor?.isToken ? actor.token : null;
  requireTask(message?.author?.id === user.id && actor?.id === message.speaker?.actor &&
    (!token || token.id === message.speaker?.token && token.parent?.id === message.speaker?.scene) &&
    roll?.rollType === "trait" && (message.getFlag(ID, "rollContext") ?? message.getFlag(ID, TASK_FLAG)) ===
    taskRollContext(task, turn, action, data.target), "InvalidRoll");
  return { total: roll.total, critical: !!roll.isCritfail, message: message.id };
}

export async function updateDramaticTask(scene, request, user) {
  const { command, data, revision } = request;
  requireTask(scene, "SceneRequired");
  const collection = taskCollection(scene);
  const index = collection.tasks.findIndex(entry => entry.id === data.taskId);
  let task = collection.tasks[index];
  requireTask((task?.revision ?? 0) === revision, "Changed");
  requireTask(user.isGM || task?.presented && ["attempt", "support", "pass"].includes(command), "GMOnly");
  if (command === "create") {
    requireTask(index === -1 && typeof data.taskId === "string" && /^[a-z0-9-]{1,64}$/.test(data.taskId), "Changed");
    task = newTask(revision);
    task.id = data.taskId;
    configure(task, data);
  } else {
    requireTask(task, "NoTask");
    switch (command) {
      case "configure":
        configure(task, data);
        break;
      case "add": {
        requireTask(task.phase === "setup", "SetupOnly");
        const doc = sourceDocument(data.actor);
        const actor = taskActor(data.actor);
        const token = doc?.documentName === "Token" ? doc : null;
        const uuid = token?.actorLink ? actor?.uuid : data.actor;
        requireTask(actor && !task.participants.some(p => p.actor === uuid) && task.participants.length < 24, "InvalidParticipant");
        requireTask(!token || token.actorLink || token.parent?.id === scene.id, "InvalidParticipant");
        let img = concreteImage(token?.texture.src);
        if (!img && actor.prototypeToken?.randomImg) {
          const placed = scene.tokens.find(entry => entry.actorLink && entry.actorId === actor.id && concreteImage(entry.texture.src));
          img = placed?.texture.src || await resolveTokenImage(actor, scene);
        }
        const participant = { id: newId(), actor: uuid, name: token?.actorLink ? actor.name : doc.name || actor.name,
          img: img || concreteImage(actor.img) };
        task.participants.push(participant);
        task.lead ??= participant.id;
        break;
      }
      case "lead":
      case "remove":
        requireTask(task.phase === "setup" && taskParticipant(task, data.id), "SetupOnly");
        if (command === "lead") {
          const stage = task.stages[data.stage];
          if (stage) stage.lead = data.id;
          else task.lead = data.id;
        }
        else {
          task.participants = task.participants.filter(p => p.id !== data.id);
          if (task.lead === data.id) task.lead = task.participants[0]?.id ?? null;
          for (const stage of task.stages) if (stage.lead === data.id) stage.lead = null;
        }
        break;
      case "present":
        task.presented = collection.presentedId !== task.id;
        collection.presentedId = task.presented ? task.id : null;
        for (const other of collection.tasks) {
          if (other.id !== task.id && other.presented) {
            other.presented = false;
            other.revision++;
          }
        }
        break;
      case "delete":
        collection.tasks.splice(index, 1);
        if (collection.presentedId === task.id) collection.presentedId = null;
        await scene.setFlag(ID, TASK_FLAG, JSON.stringify(collection));
        return;
      case "deal": {
        const combat = data.combat ? dramaticCombat(scene) : null;
        requireTask(!data.combat || combat, "NoCombat");
        dealTaskRound(task, combat);
        break;
      }
      case "attempt":
      case "support":
      case "pass": {
        const turn = activeTaskTurn(task);
        const actor = taskActor(taskParticipant(task, turn?.id)?.actor);
        requireTask(turn?.id && turn.id === data.id && (user.isGM || actor?.testUserPermission(user, "OWNER")), "WrongTurn");
        const result = command === "pass" ? {} : resultFor(user, task, turn, command, actor, data);
        resolveTaskTurn(task, command, { ...result, target: data.target });
        if (data.message && typeof data.trait === "string" && data.trait.length <= 100) {
          taskParticipant(task, turn.id).preferredTrait = data.trait;
        }
        break;
      }
      case "undo": {
        const undo = task.undo;
        requireTask(undo, "ActionUnavailable");
        task.phase = undo.phase;
        task.outcomeDismissed = false;
        task.stages.forEach((stage, index) => { stage.tokens = undo.stages[index]; });
        task.support = undo.support;
        if (undo.log) task.log = undo.log;
        else {
          task.log.shift();
          if (undo.previousLogTail) task.log.push(undo.previousLogTail);
        }
        delete task.order.find(turn => turn.id === undo.turn).result;
        task.undo = null;
        break;
      }
      case "dismissOutcome":
        requireTask(["success", "expired", "complication"].includes(task.phase), "ActionUnavailable");
        task.outcomeDismissed = true;
        break;
      case "reset":
        task = { ...task, ...newTask(revision), id: task.id, participants: task.participants, lead: task.lead,
          presented: task.presented, outcomeDismissed: false, stages: task.stages.map(stage => ({ ...stage, tokens: 0 })) };
        break;
      default:
        requireTask(false, "ActionUnavailable");
    }
  }
  task.revision++;
  if (index === -1) collection.tasks.push(task);
  else collection.tasks[index] = task;
  await scene.setFlag(ID, TASK_FLAG, JSON.stringify(collection));
}
