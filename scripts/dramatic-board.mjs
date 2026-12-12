import { ID, cardInfo, newId, signed } from "./chase.mjs";
import { esc, dispatch, notifyError, traitsFor, canSpendBenny, subsystemRollFlavor } from "./foundry.mjs";
import { headerAnchor, bindHeaderAnchors } from "./dialogs.mjs";
import { rulesAnchor, mountRulesOverlay } from "./rules-overlay.mjs";
import { concreteImage, sourceDocument } from "./actors.mjs";
import {
  TASK_FLAG, TASK_PRESETS, taskText as t, getDramaticTask, dramaticTasks, taskActor, taskStage, activeTaskTurn,
  taskParticipant, canAttemptTask, taskSupportTargets, dramaticCombat, taskRollModifiers, taskRollTitle, taskRollContext,
  taskStageMode, taskStageLead
} from "./dramatic.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const style = ["swade", "swade-application", "sbs-chase-theme"];
const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const button = (action, label, symbol, id = "") => `<button type="button" data-task-action="${action}" data-id="${esc(id)}">${icon(symbol)}${esc(t(label))}</button>`;
const option = (value, label, selected) => `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(label)}</option>`;
const field = (label, content) => `<label class="form-group"><span>${esc(t(label))}</span><span class="form-fields">${content}</span></label>`;
const input = (name, value, attrs = "") => `<input ${/\btype=/.test(attrs) ? "" : 'type="text"'} name="${name}" value="${esc(value)}" ${attrs}>`;
const submit = (scene, task, command, data) => dispatch(scene, task, command, { taskId: task?.id, ...data }, "dramatic");
const settingsAnchor = (action, label, symbol) => headerAnchor(action, t(label), symbol, "data-task-action");

async function form(title, content, { label = "Save", render, callback, width = 460 } = {}) {
  const result = await DialogV2.wait({
    classes: [...style, "sbs-dialog"], position: { width }, window: { title: t(title) }, content, render,
    buttons: [
      { action: "save", label: t(label), default: true,
        callback: (_event, button) => callback ? callback(button.form) : Object.fromEntries(new FormData(button.form)) },
      { action: "cancel", label: t("Cancel"), type: "button" }
    ]
  });
  return result && typeof result === "object" ? result : null;
}

async function confirm(title, label) {
  return DialogV2.confirm({ classes: [...style, "sbs-dialog"], window: { title: t(title) },
    content: `<p>${esc(t(`${title}Confirm`))}</p>`, yes: { label: t(label) }, no: { label: t("Cancel") } });
}

function stageFields(stage, locked = false, participants = []) {
  const picker = game.modules.get("swade-better-setting")?.api?.openTraitPicker;
  return `<fieldset class="sbs-task-stage-form">
    ${field("StageName", input("stageName", stage.name, 'maxlength="80"'))}
    ${field("Mode", `<select name="stageMode" ${locked ? "disabled" : ""}>${["inherit", "single", "group", "graded"].map(mode => option(mode, t(mode), stage.mode ?? "inherit")).join("")}</select>`)}
    ${field("Lead", `<select name="stageLead">${option("", t("DefaultLead"), stage.lead ?? "")}${participants.map(p => option(p.id, p.name, stage.lead)).join("")}</select>`)}
    ${field("SuggestedSkill", input("skill", stage.skill, 'maxlength="80"') + (picker ?
      `<button type="button" class="icon fa-solid fa-book-open" data-pick-skill title="${esc(t("ChooseSkill"))}" aria-label="${esc(t("ChooseSkill"))}"></button>` : ""))}
    ${field("TokenGoal", input("goal", stage.goal, `type="number" min="1" max="99" required ${locked ? "disabled" : ""}`))}
    ${field("DifficultyModifier", input("modifier", stage.modifier, 'type="number" min="-20" max="20" required'))}
    ${locked ? "" : `<button type="button" data-remove-stage>${icon("trash")}${esc(t("RemoveStage"))}</button>`}
  </fieldset>`;
}

async function configure(scene, existing) {
  const first = { name: "", skill: "", goal: 4, modifier: 0 };
  const locked = !!existing && existing.phase !== "setup";
  const data = await form(existing ? "TaskSettings" : "NewTask", `
    ${field("Name", input("name", existing?.name, 'maxlength="100" required'))}
    ${locked ? "" : field("Preset", `<select name="preset">${option("custom", t("custom"), existing ? "custom" : "challenging")}
      ${Object.entries(TASK_PRESETS).map(([key, [goal, rounds]]) => option(key, t("PresetOption", {name: t(key), goal, rounds}), existing ? "custom" : "challenging")).join("")}</select>`)}
    ${field("Mode", `<select name="mode" ${locked ? "disabled" : ""}>${["single", "group", "graded"].map(mode => option(mode, t(mode), existing?.mode ?? "single")).join("")}</select>`)}
    ${field("RoundLimit", input("roundLimit", existing?.roundLimit ?? 3, `type="number" min="1" max="99" required ${locked ? "disabled" : ""}`))}
    ${field("FailureText", input("failureText", existing?.failureText ?? t("FailureDefault"), 'maxlength="200"'))}
    ${field("SuccessText", input("successText", existing?.successText ?? t("SuccessDefault"), 'maxlength="200"'))}
    <div class="sbs-task-stage-fields">${(existing?.stages ?? [first]).map(stage => stageFields(stage, locked, existing?.participants)).join("")}</div>
    ${locked ? "" : `<button type="button" data-add-stage>${icon("plus")}${esc(t("AddStage"))}</button>`}`, {
    width: 515, label: existing ? "Save" : "Create",
    render: (_event, app) => {
      const form = app.element.querySelector("form");
      const stages = form.querySelector(".sbs-task-stage-fields");
      const add = form.querySelector("[data-add-stage]");
      const syncLead = () => stages.querySelectorAll("fieldset").forEach(stage => {
        const mode = stage.querySelector('[name="stageMode"]').value;
        stage.querySelector('[name="stageLead"]').closest(".form-group").hidden = (mode === "inherit" ? form.elements.mode.value : mode) !== "single";
      });
      form.addEventListener("change", syncLead);
      const sync = () => {
        form.querySelectorAll("[data-remove-stage]").forEach(control => { control.hidden = stages.children.length === 1; });
        if (add) add.disabled = stages.children.length >= 12;
        syncLead();
        app.setPosition({ height: "auto" });
        const height = app.element.getBoundingClientRect().height;
        app.setPosition({ top: Math.max(0, Math.min(app.position.top, innerHeight - height - 16)) });
      };
      form.addEventListener("click", event => {
        const picker = event.target.closest("[data-pick-skill]");
        if (picker) {
          const field = picker.closest("fieldset").querySelector('[name="skill"]');
          void game.modules.get("swade-better-setting").api.openTraitPicker((name, entry) => {
            if (entry.kind === "skill") field.value = name;
          }, { title: t("ChooseSkill"), mode: "skills" }).catch(notifyError);
          return;
        }
        const control = event.target.closest("[data-add-stage], [data-remove-stage]");
        if (!control) return;
        if (control === add && stages.children.length < 12) {
          stages.insertAdjacentHTML("beforeend", stageFields({ ...first, goal: 1 }, false, existing?.participants));
          stages.lastElementChild.querySelector('[name="stageName"]').focus();
        }
        else if (control !== add && stages.children.length > 1) control.closest("fieldset").remove();
        form.elements.preset.value = "custom";
        sync();
      });
      if (locked) { sync(); return; }
      form.elements.preset.addEventListener("change", event => {
        const preset = TASK_PRESETS[event.target.value];
        if (!preset) return;
        const [goal, rounds] = preset;
        stages.innerHTML = stageFields({ ...first, goal }, false, existing?.participants);
        form.elements.mode.value = "single";
        form.elements.roundLimit.value = rounds;
        sync();
      });
      form.addEventListener("input", event => {
        if (["mode", "roundLimit", "goal"].includes(event.target.name)) form.elements.preset.value = "custom";
      });
      sync();
    },
    callback: form => ({
      name: form.elements.name.value, mode: form.elements.mode.value, roundLimit: form.elements.roundLimit.value,
      failureText: form.elements.failureText.value, successText: form.elements.successText.value,
      stages: [...form.querySelectorAll(".sbs-task-stage-form")].map(stage => ({
        name: stage.querySelector('[name="stageName"]').value, skill: stage.querySelector('[name="skill"]').value,
        goal: stage.querySelector('[name="goal"]').value, modifier: stage.querySelector('[name="modifier"]').value,
        mode: stage.querySelector('[name="stageMode"]').value, lead: stage.querySelector('[name="stageLead"]').value
      }))
    })
  });
  if (!data) return;
  const id = existing?.id ?? newId();
  await submit(scene, existing, existing ? "configure" : "create", { ...data, taskId: id });
  return id;
}

async function addParticipant(scene, task) {
  const tokens = scene.tokens.contents.filter(token => !token.actorLink && taskActor(token.uuid));
  const actors = game.actors.contents.filter(actor => taskActor(actor.uuid));
  const choices = [...tokens, ...actors].filter(doc => !task.participants.some(p => p.actor === doc.uuid));
  choices.sort((a, b) => a.name.localeCompare(b.name));
  if (!choices.length) return ui.notifications.info(t("NoActors"));
  const selected = canvas.scene?.id === scene.id ? canvas.tokens?.controlled?.[0]?.document : null;
  const preferred = selected?.actorLink ? selected.actor?.uuid : selected?.uuid;
  const data = await form("AddParticipant", field("Actor", `<select name="actor">${choices.map(doc =>
    option(doc.uuid, doc.documentName === "Token" ? t("SceneToken", {name: doc.name}) : doc.name, preferred)).join("")}</select>`), { label: "Add" });
  if (data) await submit(scene, task, "add", data);
}

async function rollTask(scene, task, action, manual) {
  const turn = activeTaskTurn(task);
  if (!turn) return;
  const participant = taskParticipant(task, turn.id);
  const actor = taskActor(participant.actor);
  const title = action === "support" ? "Support" : "Attempt";
  const targets = action === "support" ? taskSupportTargets(task, turn.id) : [];
  const targetField = targets.length ? field("Recipient", `<select name="target">${targets.map(p => option(p.id, p.name)).join("")}</select>`) : "";
  if (manual) {
    const modifierDescription = target => taskRollModifiers(task, turn, action, target, actor)
      .map(mod => `${mod.label} ${signed(mod.value)}`).join(" · ");
    const data = await form(title, `${targetField}<p data-task-mods>${esc(modifierDescription(targets[0]?.id))}</p>
      ${field("FinalTotal", input("total", "", 'type="number" min="-10000" max="10000" required'))}
      ${field("CriticalFailure", '<input type="checkbox" name="critical">')}`, {
      label: "Apply",
      render: (_event, app) => app.element.querySelector('[name="target"]')?.addEventListener("change", event => {
        app.element.querySelector("[data-task-mods]").textContent = modifierDescription(event.target.value);
      })
    });
    if (data) await submit(scene, task, action, { ...data, id: turn.id });
    return;
  }
  if (!actor?.isOwner) throw new Error(t("WrongTurn"));
  const skill = taskStage(task).skill;
  const { attributes, skills, defaultValue } = traitsFor(actor, skill);
  const available = new Set([...skills.map(item => `skill:${item.id}`), ...attributes.map(([key]) => key), "untrained"]);
  const preferred = available.has(participant.preferredTrait) ? participant.preferredTrait :
    skill ? defaultValue : skills.length ? `skill:${skills[0].id}` : attributes[0]?.[0];
  const choice = await form(title, `${targetField}${field("Trait", `<select name="trait">
    <optgroup label="${esc(t("Skills"))}">${skills.map(item => option(`skill:${item.id}`, item.name, preferred)).join("")}
      ${option("untrained", t("Untrained"), preferred)}</optgroup>
    <optgroup label="${esc(t("Attributes"))}">${attributes.map(([key, name]) => option(key, name, preferred)).join("")}</optgroup>
    </select>`)}`, { label: "Roll" });
  if (!choice) return;
  const context = taskRollContext(task, turn, action, choice.target);
  const [type, key] = choice.trait.split(":");
  const makeRoll = () => {
    if (getDramaticTask(scene, task.id)?.revision !== task.revision) throw new Error(t("Changed"));
    const title = taskRollTitle(action);
    const options = { rof: 1, title, flavour: subsystemRollFlavor(title, context),
      additionalMods: taskRollModifiers(task, turn, action, choice.target, actor), sbsManeuver: true };
    return type === "attribute" ? actor.rollAttribute(key, options) : actor.rollSkill(key ?? null, options);
  };
  let result = await makeRoll();
  if (!result) return;
  let best = result;
  while (!result.isCritfail && canSpendBenny(actor)) {
    const choice = await DialogV2.wait({
      classes: [...style, "sbs-dialog"], window: { title: t("UseResult") }, position: { width: 405 },
      content: `<p>${esc(t("RollSummary", {name: participant.name, total: best.total, bennies: actor.bennies}))}</p>`,
      buttons: [{ action: "apply", label: t("UseResult"), default: true }, { action: "reroll", label: t("Reroll") },
        { action: "cancel", label: t("Cancel") }]
    });
    if (choice === "apply") break;
    if (choice !== "reroll") return;
    if (getDramaticTask(scene, task.id)?.revision !== task.revision) throw new Error(t("Changed"));
    if (!await actor.spendBenny()) break;
    result = await makeRoll();
    if (!result) break;
    if (result.isCritfail || result.total >= best.total) best = result;
  }
  const message = game.messages.get(best.messageId);
  if (!message) throw new Error(t("InvalidRoll"));
  await submit(scene, task, action, { id: turn.id, target: choice.target, message: message.id, trait: choice.trait });
}

function taskLog(event) {
  if (event.kind === "RoundStarted") return t("RoundStarted", event);
  if (event.kind === "pass") return t("Passed", event);
  const result = event.critical ? t("CriticalFailure") : String(event.total);
  return t(event.kind === "attempt" ? "AttemptLog" : "SupportLog", { ...event, result, amount: signed(event.amount) });
}

export class DramaticTaskBoard extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "sbs-dramatic-task", classes: [...style, "sbs-app", "sbs-dramatic-app"],
    window: { get title() { return t("Title"); }, icon: "fa-solid fa-hourglass-half", resizable: true }
  };

  #busy = false;
  #manual = false;

  constructor(scene, taskId) {
    super({ position: { width: Math.min(900, innerWidth - 32), height: Math.min(680, innerHeight - 48) } });
    this.scene = scene;
    this.taskId = taskId;
  }

  async _renderHTML() {
    const board = document.createElement("div");
    board.className = "sbs-dramatic-board";
    const gm = game.user.isGM;
    const task = getDramaticTask(this.scene, this.taskId);
    if (!task || !gm && !task.presented) {
      board.innerHTML = gm ? button("manager", "Manager", "folder-open") : `<p>${esc(t("NoTask"))}</p>`;
      return board;
    }
    const turn = activeTaskTurn(task);
    const participant = taskParticipant(task, turn?.id);
    const stage = taskStage(task);
    const actor = taskActor(participant?.actor);
    const canAct = participant && (gm || actor?.isOwner);
    const setup = task.phase === "setup";
    const canDeal = gm && (setup || task.phase === "running" && !turn) && task.participants.length;
    const total = task.stages.reduce((sum, entry) => sum + entry.tokens, 0);
    const goal = task.stages.reduce((sum, entry) => sum + entry.goal, 0);
    const failed = ["expired", "complication"].includes(task.phase);
    board.classList.toggle("sbs-task-failed", failed);
    board.innerHTML = `
      <header class="sbs-task-header"><div class="sbs-heading"><div class="sbs-heading-title">
        ${gm ? settingsAnchor("configure", "TaskSettings", "gear") : ""}<h1>${esc(task.name)}</h1></div>
        <small>${esc(this.scene.name)}</small></div>${rulesAnchor("Dramatic")}
        ${gm ? `<div class="sbs-buttons">
          ${setup ? "" : button("reset", "Reset", "rotate-left")}
          ${button("present", task.presented ? "Hide" : "Share", task.presented ? "eye-slash" : "users")}
          ${button("manager", "Manager", "folder-open")}
        </div>` : ""}
      </header>
      <div class="sbs-task-summary" data-phase="${task.phase}">
        <strong>${icon(failed ? "circle-xmark" : task.phase === "success" ? "circle-check" : "hourglass-half")}${esc(t(task.phase))}</strong>
        <span>${esc(t("RoundCount", {round: task.round, limit: task.roundLimit}))}</span>
        <span>${esc(t("TokenCount", {total, goal}))}</span>
      </div>
      <div class="sbs-task-columns">
        <div class="sbs-task-column">
          <fieldset><legend>${esc(t("Progress"))}</legend>
            <ol class="plain sbs-task-stages">${task.stages.map((entry, index) => `<li ${entry === stage ? 'aria-current="step"' : ""}>
              <div><strong>${esc(entry.name || t("StageNumber", {number: index + 1}))}</strong>
              ${entry.skill ? `<small>${esc(entry.skill)}</small>` : ""}
              <small>${esc(t(taskStageMode(task, entry)))}${taskStageMode(task, entry) === "single" ? ` · ${esc(taskParticipant(task, taskStageLead(task, entry))?.name ?? t("DefaultLead"))}` : ""}</small></div>
              <progress max="${entry.goal}" value="${entry.tokens}" aria-label="${esc(entry.name || t("StageNumber", {number: index + 1}))}"></progress>
              <span>${entry.tokens} / ${entry.goal}</span></li>`).join("")}</ol>
          </fieldset>
        </div>
        <div class="sbs-task-column">
          <fieldset class="sbs-task-participants" ${gm && setup ? 'data-task-drop' : ""}><legend>${esc(t(setup ? "Participants" : "ActionCards"))}</legend>
            <ol class="plain sbs-task-order">${this.#order(task, turn)}</ol>
            <div class="sbs-buttons">
              ${gm && setup ? button("add", "AddParticipant", "user-plus") : ""}
              ${canDeal ? button("deal", "Deal", "layer-group") : ""}
              ${canDeal && dramaticCombat(this.scene) ? button("combat", "UseCombatCards", "swords") : ""}
            </div>
          </fieldset>
          ${participant ? `<fieldset><legend>${esc(t("Turn", {name: participant.name}))}</legend>
            ${turn.code.endsWith("C") ? `<p class="sbs-task-complication">${icon("triangle-exclamation")}${esc(t("ClubNotice"))}</p>` : ""}
            ${canAct ? `<div class="sbs-buttons">
              ${canAttemptTask(task, turn.id) ? button("attempt", "Attempt", "dice") : ""}
              ${taskSupportTargets(task, turn.id).length ? button("support", "Support", "handshake") : ""}
              ${button("pass", "Pass", "forward-step")}
              ${gm && actor ? button("manual", this.#manual ? "NativeRolls" : "ManualRolls", "pen-to-square") : ""}
            </div>` : ""}
          </fieldset>` : ""}
        </div>
      </div>`;
    if (task.log.length) board.insertAdjacentHTML("beforeend", `<fieldset><legend>${esc(t("Activity"))}</legend>
      ${gm && task.undo ? `<div class="sbs-task-log-tools">${button("undo", "Undo", "rotate-left")}</div>` : ""}
      <ol class="plain sbs-task-log">${task.log.map(event => `<li>${esc(taskLog(event))}</li>`).join("")}</ol></fieldset>`);
    return board;
  }

  #order(task, active) {
    const gm = game.user.isGM;
    const setup = task.phase === "setup";
    const order = setup ? task.participants.map(p => ({ id: p.id })) : task.order;
    return order.map(turn => {
      const participant = taskParticipant(task, turn.id);
      const card = cardInfo(turn.code);
      const lead = taskStageMode(task) === "single" && taskStageLead(task) === turn.id;
      const src = concreteImage(participant.img) || concreteImage(taskActor(participant.actor)?.img);
      const image = src ? `<img class="sbs-avatar" src="${esc(src)}" alt="">` : "";
      return `<li ${turn === active ? 'aria-current="true"' : ""}>${image}
        <span class="sbs-task-actor"><strong>${esc(participant.name)}</strong>${lead ? `<small class="sbs-task-lead">${icon("star")}${esc(t("Lead"))}</small>` : ""}</span>
        ${turn.result ? `<small>${esc(t(turn.result))}</small>` : ""}
        ${card ? `<span class="sbs-task-card ${card.red ? "red" : ""}" aria-label="${esc(card.label)}" title="${esc(card.label)}">${esc(card.short)}</span>` : ""}
        ${gm && setup && taskStageMode(task) === "single" && !lead ? button("lead", "MakeLead", "star", turn.id) : ""}
        ${gm && setup ? button("remove", "Remove", "trash", turn.id) : ""}
      </li>`;
    }).join("");
  }

  _replaceHTML(content, target) {
    const action = target.contains(document.activeElement) ? document.activeElement.dataset.taskAction : null;
    const id = document.activeElement?.dataset.id;
    target.replaceChildren(content);
    if (action) [...target.querySelectorAll("[data-task-action]")].find(control =>
      control.dataset.taskAction === action && control.dataset.id === id)?.focus({ preventScroll: true });
    bindHeaderAnchors(content);
    content.addEventListener("click", event => {
      const control = event.target.closest("[data-task-action]");
      if (control?.matches("a")) event.preventDefault();
      if (control && !this.#busy) void this.#handle(control.dataset.taskAction, control.dataset.id);
    });
    const dropzone = content.querySelector("[data-task-drop]");
    dropzone?.addEventListener("dragover", event => {
      if (!event.dataTransfer.types.includes("text/plain")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    });
    dropzone?.addEventListener("drop", event => {
      event.preventDefault();
      event.stopPropagation();
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
      const doc = sourceDocument(data.uuid);
      const uuid = doc?.uuid;
      if (taskActor(uuid) && !this.#busy) void this.#handle("drop", uuid);
    });

    const sections = ["Setup", "Rounds", "Attempts", "Stages", "Complications", "Support", "Ending"].map(section =>
      [t(`Rules${section}Heading`), t(`Rules${section}`)]);
    mountRulesOverlay(this.element, content, "Dramatic", sections);
    this.#syncOutcome();
  }

  #outcome;

  #syncOutcome() {
    const task = getDramaticTask(this.scene, this.taskId);
    const ended = task && ["success", "expired", "complication"].includes(task.phase);
    if (!this.#outcome && ended) {
      this.#outcome = document.createElement("section");
      this.#outcome.className = "sbs-task-outcome";
      this.#outcome.setAttribute("role", "status");
      this.#outcome.innerHTML = `<strong></strong>${game.user.isGM ? `<button type="button" class="icon fa-solid fa-xmark" aria-label="${esc(t("CloseOutcome"))}"></button>` : ""}`;
      this.#outcome.querySelector("button")?.addEventListener("click", () => {
        if (!this.#busy) void this.#handle("dismissOutcome");
      });
      this.element.append(this.#outcome);
    }
    const overlay = this.#outcome;
    if (!overlay) return;
    const visible = !!ended && !task.outcomeDismissed;
    overlay.inert = !visible;
    if (ended) {
      const success = task.phase === "success";
      overlay.classList.toggle("success", success);
      overlay.querySelector("strong").textContent = (success ? task.successText : task.failureText) || t(success ? "SuccessDefault" : "FailureDefault");
    }
    // Keep the same overlay across renders so closing, undoing, and resetting fade it out.
    overlay.getBoundingClientRect();
    requestAnimationFrame(() => { if (overlay.isConnected) overlay.classList.toggle("visible", visible); });
  }

  async close(options) {
    if (this.#outcome?.classList.contains("visible") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.#outcome.classList.remove("visible");
      await new Promise(resolve => setTimeout(resolve, 280));
    }
    this.#outcome = null;
    return super.close(options);
  }

  async #handle(action, id) {
    const task = getDramaticTask(this.scene, this.taskId);
    const turn = task && activeTaskTurn(task);
    this.#busy = true;
    try {
      switch (action) {
        case "manager": await manageDramaticTasks(); break;
        case "configure": await configure(this.scene, task); break;
        case "add": await addParticipant(this.scene, task); break;
        case "drop": await submit(this.scene, task, "add", { actor: id }); break;
        case "combat": await submit(this.scene, task, "deal", { combat: true }); break;
        case "attempt":
        case "support":
          await rollTask(this.scene, task, action, game.user.isGM && (this.#manual || !taskActor(taskParticipant(task, turn?.id)?.actor)));
          break;
        case "manual": this.#manual = !this.#manual; await this.render(); break;
        case "reset":
          if (await confirm("Reset", "Reset")) await submit(this.scene, task, "reset");
          break;
        case "pass": await submit(this.scene, task, action, { id: turn.id }); break;
        case "lead": await submit(this.scene, task, action, { id, stage: task.stages.indexOf(taskStage(task)) }); break;
        default: await submit(this.scene, task, action, { id });
      }
    } catch (error) { notifyError(error); }
    finally { this.#busy = false; }
  }
}

let board;

async function openDramaticTask(scene, id = getDramaticTask(scene)?.id) {
  if (!scene) return ui.notifications.info(t("SceneRequired"));
  if (!id || !game.user.isGM && !getDramaticTask(scene, id)?.presented) return ui.notifications.info(t("NoTask"));
  if (board?.scene.id !== scene.id || board?.taskId !== id) {
    if (board?.rendered) await board.close();
    board = new DramaticTaskBoard(scene, id);
  }
  await board.render({ force: true });
  board.bringToFront();
}

export async function manageDramaticTasks() {
  const current = canvas.scene ?? game.scenes.active;
  if (!game.user.isGM) return openDramaticTask(current);
  while (true) {
    const scenes = [...game.scenes].sort((a, b) => a.name.localeCompare(b.name));
    if (!scenes.length) return ui.notifications.info(t("SceneRequired"));
    const entries = scenes.flatMap(scene => dramaticTasks(scene).map(task => ({ scene, task })));
    const content = entries.length ? field("SavedTask", `<select name="task">${entries.map(({scene, task}, index) =>
      option(String(index), t("TaskChoice", { task: task.name, scene: scene.name, status: t(task.phase) }),
        board?.taskId === task.id ? String(index) : undefined)).join("")}</select>`) : "";
    const result = await DialogV2.wait({
      classes: [...style, "sbs-dialog"], window: { title: t("Manager") }, position: { width: 500 }, content,
      buttons: [
        { action: "new", label: t("NewTask"), icon: "fa-solid fa-plus" },
        ...(entries.length ? ["open", "delete"].map(action => ({ action, label: t(action === "open" ? "Open" : "Delete"),
          callback: (_event, button) => ({ action, index: Number(button.form.elements.task.value) }) })) : []),
        { action: "cancel", label: t("Cancel") }
      ]
    });
    if (result === "new") {
      const choice = await form("NewTask", field("Scene", `<select name="scene">${scenes.map(scene =>
        option(scene.id, scene.name, current?.id)).join("")}</select>`), { label: "Continue" });
      if (!choice) continue;
      const scene = game.scenes.get(choice.scene);
      if (!scene) return ui.notifications.info(t("SceneRequired"));
      const id = await configure(scene);
      if (id) {
        if (current?.id !== scene.id) await scene.view();
        return openDramaticTask(scene, id);
      }
      continue;
    }
    const entry = entries[result?.index];
    if (!entry) return;
    if (result.action === "open") {
      if (current?.id !== entry.scene.id) await entry.scene.view();
      return openDramaticTask(entry.scene, entry.task.id);
    }
    if (await confirm("Delete", "Delete")) await submit(entry.scene, entry.task, "delete");
  }
}

export function registerDramaticTaskBoard() {
  let visible = null;
  async function sync(scene) {
    const task = getDramaticTask(scene);
    const presented = task?.presented ? task.id : null;
    const previous = visible;
    visible = presented;
    if (board?.scene.id !== scene?.id && board?.rendered) await board.close();
    if (board?.rendered && !getDramaticTask(scene, board.taskId)) await board.close();
    if (board?.rendered) {
      if (!game.user.isGM && !presented) return board.close();
      if (!game.user.isGM && board.taskId !== presented) return openDramaticTask(scene, presented);
      return board.render();
    }
    if (!game.user.isGM && presented && presented !== previous) return openDramaticTask(scene);
  }
  Hooks.on("updateScene", (scene, changes) => {
    if (scene.id !== (canvas.scene ?? game.scenes.active)?.id) return;
    const path = `flags.${ID}.${TASK_FLAG}`;
    if ((foundry.utils.getProperty(changes, path) ?? changes[path]) === undefined) return;
    void sync(scene).catch(notifyError);
  });
  Hooks.on("canvasReady", () => void sync(canvas.scene).catch(notifyError));
  Hooks.on("updateCombat", combat => {
    if (!board?.rendered || combat.scene?.id !== board.scene.id || !game.user.isGM) return;
    const task = getDramaticTask(board.scene, board.taskId);
    if (task && (task.phase === "setup" || task.phase === "running" && !activeTaskTurn(task))) {
      void board.render().catch(notifyError);
    }
  });
  Hooks.on("deleteScene", scene => {
    if (board?.scene.id === scene.id && board.rendered) void board.close().catch(notifyError);
  });
  void sync(canvas.scene ?? game.scenes.active).catch(notifyError);
}
