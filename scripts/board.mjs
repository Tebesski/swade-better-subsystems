import {t as sbsI18n, a as sbsI18nAttribute} from "./i18n.mjs";
import { PRESETS, MOVES, chaseSkillLabel, cardInfo, cardFaceUp, backgroundFor, cardBackFor, live, current, distance, destinations, available, signed } from "./chase.mjs";
import { getChase, esc, owns, actorFor, canChoose, skillFor, dispatch, notifyError, actorDefaults } from "./foundry.mjs";
import { concreteImage, participantActor, participantImage, sceneToken, sourceDocument, tokenInfo } from "./actors.mjs";
import {
  editSettings, editParticipant, changeActionCard, redrawActionCard, rollManeuver,
  confirmAction, showManeuver, manageCards, headerAnchor, bindHeaderAnchors
} from "./dialogs.mjs";
import { rulesAnchor, mountRulesOverlay } from "./rules-overlay.mjs";

const ApplicationV2 = foundry.applications.api.ApplicationV2;
const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const attributes = data => Object.entries(data ?? {}).filter(([, value]) => value != null)
  .map(([key, value]) => ` data-${key}="${esc(value)}"`).join("");
const button = (action, label, { symbol, only = false, data, disabled = false } = {}) =>
  `<button type="button" data-do="${action}"${attributes(data)} ${disabled ? "disabled" : ""}
    ${only ? `title="${esc(label)}" aria-label="${esc(label)}"` : ""}>${symbol ? icon(symbol) : ""}${only ? "" : esc(label)}</button>`;
const phaseLabel = { get setup() { return sbsI18n("swade-better-subsystems.UI.Setup_7013af4c42"); }, get running() { return sbsI18n("swade-better-subsystems.UI.Inprogress_c1f88e9d6c"); }, get ended() { return sbsI18n("swade-better-subsystems.UI.Finished_7804f7a79a"); } };
const mime = "application/x-sbs-participant";
let swadeDeckArt;

function getSwadeDeckArt() {
  const src = CONFIG.Cards?.presets?.actionDeck?.src;
  return swadeDeckArt ??= (src ? foundry.utils.fetchJsonWithTimeout(src).then(deck => {
    return new Map(deck.cards.map(card => {
      const rank = ["J", "Q", "K", "A"][card.value - 11] ?? card.value;
      const code = card.system.isJoker ? (card.value === 99 ? "1X" : "2X") : `${rank}${card.suit[0].toUpperCase()}`;
      return [code, card.faces[0].img];
    }));
  }).catch(error => {
    console.warn("SWADE Better Subsystems | Could not load SWADE card artwork.", error);
    return new Map();
  }) : Promise.resolve(new Map()));
}

function cardArtwork(art, code, label) {
  const src = art.get(code);
  return src ? `<img class="sbs-card-art" src="${esc(src)}" alt="${esc(label)}" draggable="false">`
    : `<span class="sbs-card-art sbs-card-fallback ${cardInfo(code)?.red ? "red" : ""}" role="img" aria-label="${esc(label)}">${esc(cardInfo(code)?.short ?? label)}</span>`;
}

function avatar(group, img) {
  return img ? `<img class="sbs-avatar" src="${esc(img)}" alt="" draggable="false">`
    : `<span class="sbs-avatar">${esc(group.name.slice(0, 2).toUpperCase())}</span>`;
}

export class ChaseBoard extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "sbs-chase-board",
    classes: ["sbs-app", "sbs-chase-theme", "swade", "swade-application"],
    window: { get title() { return sbsI18n("swade-better-subsystems.UI.ChaseBoard_96e2ee825f"); }, icon: "fa-solid fa-route", resizable: true }
  };

  #focused = null;
  #manual = false;
  #busy = false;
  #markerClick;
  #activeId;

  constructor(scene, onManager) {
    const height = getChase(scene)?.layout === "grid" ? 820 : 740;
    super({ position: { width: Math.min(1160, innerWidth - 36), height: Math.min(height, innerHeight - 44) } });
    this.scene = scene;
    this.onManager = onManager;
  }

  #owns(group) { return owns(group, game.user, this.scene); }
  #canChoose(state) { return canChoose(state, game.user, this.scene); }

  async _renderHTML() {
    const art = await getSwadeDeckArt();
    const state = getChase(this.scene);
    const app = document.createElement("div");
    app.className = "sbs-board";
    if (!state) return app;
    const gm = game.user.isGM;
    const active = current(state);
    if (state.active !== this.#activeId) {
      this.#focused = state.active;
      this.#activeId = state.active;
    }
    const focused = state.groups.find(group => group.id === this.#focused) ?? active ?? state.groups[0];
    const preset = PRESETS[state.preset];
    const images = new Map(state.groups.map(group => [group.id, participantImage(group, this.scene)]));
    const deal = gm && state.phase !== "ended" && !state.pending && !active &&
      !state.order.some(turn => turn.status === "ready") && live(state).length;
    app.innerHTML = `
      <header class="sbs-header">
        <div class="sbs-heading"><div class="sbs-heading-title">
          ${gm ? headerAnchor("settings", sbsI18n("swade-better-subsystems.UI.ChaseSettings_aa870a036b"), "gear") : ""}
          <h1>${esc(state.name)}</h1></div><small>${sbsI18n("swade-better-subsystems.UI.percard_7dbed9f74e", {p0: (preset.label), p1: (state.range)})}</small></div>
        <div class="sbs-buttons">
          ${gm && state.phase !== "ended" ? button("present", this.scene.active ? sbsI18n("swade-better-subsystems.UI.BringPlayers_2ade721bba") : sbsI18n("swade-better-subsystems.UI.PresenttoPlayers_a1a5c3a7bd"), { symbol: "users" }) : ""}
          ${gm ? button("restart", sbsI18n("swade-better-subsystems.UI.Restart_6b983a81e5"), { symbol: "rotate-left" }) : ""}
          ${gm && state.phase !== "ended" ? button("end", sbsI18n("swade-better-subsystems.UI.EndChase_8c1732e5bf"), { symbol: "flag-checkered" }) : ""}
          ${state.phase === "ended" ? button("manager", sbsI18n("swade-better-subsystems.UI.ReturntoChaseManager_926fe088fd"), { symbol: "arrow-left" }) : ""}
          ${rulesAnchor("Chase")}
        </div>
      </header>
      <div class="sbs-main">
        <div class="sbs-field-column">
          <fieldset class="sbs-field">
            <legend>${state.layout === "grid" ? sbsI18n("swade-better-subsystems.UI.Dogfight_d47b1a4208") : sbsI18n("swade-better-subsystems.UI.ChaseTrack_85d75bec9c")}</legend>
            <section class="sbs-stage" aria-label="${sbsI18nAttribute("swade-better-subsystems.UI.Chasetrack_2770a9df43")}">
              <img class="sbs-backdrop" src="${esc(backgroundFor(state))}" alt="" draggable="false">
              ${this.#track(state, art, images)}
            </section>
            <div class="sbs-track-controls">
              <small>${state.pending && ["move", "bump"].includes(state.pending.type) && this.#canChoose(state)
                ? sbsI18n("swade-better-subsystems.UI.Chooseahighlightedcard_2a268c867c") : state.layout === "grid" ? sbsI18n("swade-better-subsystems.UI.Orthogonalmovement_43b1792432") : ""}</small>
              ${gm ? `<div class="sbs-buttons">
                ${button("manageCards", sbsI18n("swade-better-subsystems.UI.ManageCards_067b7ffbbc"), { symbol: "cards" })}
                ${button("addGroup", sbsI18n("swade-better-subsystems.UI.AddParticipant_4d22ff5d34"), { symbol: "plus" })}
              </div>` : ""}
            </div>
          </fieldset>
          <div class="sbs-console">${this.#actions(state, active)}${this.#inspector(state, focused, images)}</div>
        </div>
        <aside class="sbs-side">
          <fieldset><legend>${state.round ? `Round ${state.round}` : sbsI18n("swade-better-subsystems.UI.Initiative_3e687de48a")}</legend>
            ${this.#turns(state, art, focused?.id, images)}
            ${deal ? button("deal", state.round ? sbsI18n("swade-better-subsystems.UI.DealNextRound_4401b05d50") : sbsI18n("swade-better-subsystems.UI.DealRound1_ff1c78383e"), { symbol: "layer-group" }) : ""}
          </fieldset>
          <fieldset class="sbs-activity"><legend>${sbsI18n("swade-better-subsystems.UI.Activity_38da1505ca")}</legend>${this.#activity(state)}</fieldset>
        </aside>
      </div>`;
    return app;
  }

  #track(state, art, images) {
    const gm = game.user.isGM;
    const back = cardBackFor(state);
    const choose = this.#canChoose(state);
    const destinationsForUser = choose ? destinations(state) : [];
    const markers = Map.groupBy(live(state), group => group.card);
    const targeted = new Set([...game.user.targets].map(token => tokenInfo(token.document)?.group));
    const extension = choice => `<article class="sbs-slot sbs-extension" data-drop="${esc(choice.id)}">
      ${button("move", sbsI18n("swade-better-subsystems.UI.AddCard_82f87079c6"), { symbol: "plus", data: { card: choice.id } })}
    </article>`;
    const left = destinationsForUser.filter(choice => choice.index < 0).sort((a, b) => a.index - b.index).map(extension).join("");
    const right = destinationsForUser.filter(choice => choice.index >= state.cards.length).map(extension).join("");
    return `<div class="sbs-track-scroll" data-deal="${esc(state.trackDeal)}"><div class="sbs-track ${state.layout === "grid" ? "sbs-grid" : ""}">
      ${left}
      ${state.cards.map((card, index) => {
        const faceUp = cardFaceUp(state, card);
        const info = faceUp ? cardInfo(card.code) : null;
        const groups = markers.get(card.id) ?? [];
        const target = destinationsForUser.some(choice => choice.id === card.id);
        const label = sbsI18n("swade-better-subsystems.UI.Card_c9caedb679", {p0: (index + 1), p1: (info?.label ?? sbsI18n("swade-better-subsystems.UI.Facedown_1702acf239"))});
        const image = faceUp ? cardArtwork(art, card.code, label)
          : `<img class="sbs-card-art" src="${esc(back)}" alt="${esc(label)}" draggable="false">`;
        const action = target ? "move" : gm ? "flipCard" : null;
        const title = target ? sbsI18n("swade-better-subsystems.UI.Movehere_56f1247777") : gm ? `${faceUp ? sbsI18n("swade-better-subsystems.UI.Hide_ac20a57bfd") : sbsI18n("swade-better-subsystems.UI.Reveal_36b830bdb4")} Card ${index + 1}` : label;
        return `<article class="sbs-slot ${target ? "destination" : ""}" data-drop="${card.id}">
          <small class="sbs-slot-number">${sbsI18n("swade-better-subsystems.UI.Card_5790188811", {p0: (index + 1)})}</small>
          ${action ? `<button type="button" class="sbs-card" data-do="${action}" data-card="${card.id}" data-face="${faceUp}"
            title="${esc(title)}" aria-label="${esc(`${title} · ${label}`)}">${image}</button>`
            : `<div class="sbs-card" data-card="${card.id}" data-face="${faceUp}" title="${esc(label)}">${image}</div>`}
          <div class="sbs-markers">
            ${groups.map(group => `<button type="button" class="sbs-marker ${group.id === state.active ? "active" : ""} ${targeted.has(group.id) ? "targeted" : ""}"
              data-do="focus" data-id="${group.id}" ${gm || choose && state.pending?.id === group.id ? 'draggable="true"' : ""}
              title="${esc(group.name)}" aria-label="${esc(group.name)}">${avatar(group, images.get(group.id))}</button>`).join("")}
            ${gm && !groups.length && state.phase === "setup" ? `<button type="button" class="sbs-slot-add"
              data-do="addGroup" data-card="${card.id}" aria-label="${sbsI18nAttribute("swade-better-subsystems.UI.AddparticipanttoCard_d8536a062d", {p0: (index + 1)})}" title="${sbsI18nAttribute("swade-better-subsystems.UI.Addparticipanthere_8e5414fa62")}">${icon("plus")}</button>` : ""}
          </div>
        </article>`;
      }).join("")}
      ${right}
    </div></div>`;
  }

  #turns(state, art, focusedId, images) {
    const gm = game.user.isGM;
    const entries = [
      ...state.order, ...state.groups.filter(group => !state.order.some(turn => turn.id === group.id)).map(group => ({ id: group.id }))
    ];
    if (!entries.length) return `<p class="hint">${sbsI18n("swade-better-subsystems.UI.Addparticipantsordropactorsonto_65e242828b")}</p>`;
    return `<ol class="sbs-order plain" data-round="${state.round}">${entries.map(turn => {
      const group = state.groups.find(entry => entry.id === turn.id);
      const isActive = state.active === group.id;
      const card = cardInfo(turn.code);
      const status = group.status !== "chasing" ? group.status : isActive ? sbsI18n("swade-better-subsystems.UI.Acting_423253ea2a")
        : turn.status === "held" ? sbsI18n("swade-better-subsystems.UI.OnHold_57d04aa551") : turn.status === "done" ? sbsI18n("swade-better-subsystems.UI.Done_11a6767d56") : "";
      const editable = gm && turn.status === "ready" && !turn.started;
      const redraw = state.phase === "running" && card && ["ready", "active"].includes(turn.status) && this.#owns(group);
      const activate = gm && !state.pending && state.phase === "running" && ["ready", "held"].includes(turn.status);
      return `<li class="sbs-order-entry ${isActive ? "active" : ""}">
        <button type="button" class="sbs-turn-select" data-do="focus" data-id="${group.id}"${group.id === focusedId ? ' aria-current="true"' : ""}>
          ${avatar(group, images.get(group.id))}<span><strong>${esc(group.name)}</strong>${status ? `<small>${esc(status)}</small>` : ""}</span>
        </button>
        ${activate ? button("activate", sbsI18n("swade-better-subsystems.UI.Activate_799fb8035e", {p0: (group.name)}), { symbol: "play", only: true, data: { id: group.id } }) : ""}
        ${card ? `<button class="sbs-action-card" type="button" ${editable ? 'data-do="setCard"' : ""}
          ${redraw ? 'data-redraw="true"' : ""} data-id="${group.id}" title="${esc(card.label)}${redraw ? sbsI18nAttribute("swade-better-subsystems.UI.Rightclicktoredraw_b5a8724973") : ""}"
          aria-label="${esc(card.label)}">${cardArtwork(art, turn.code, card.label)}</button>` : `<span class="sbs-action-placeholder">—</span>`}
      </li>`;
    }).join("")}</ol>`;
  }

  #actions(state, active) {
    const gm = game.user.isGM;
    const pending = state.pending;
    const group = state.groups.find(entry => entry.id === pending?.id);
    const target = state.groups.find(entry => entry.id === pending?.target);
    const mine = this.#owns(active);
    const canRoll = pending?.type === "complication" ? this.#owns(group) && group
      : pending?.type === "oppose" ? this.#owns(target) && target : null;
    const maneuver = pending?.type === "complication" ? "complication" : "defend";
    const canFinish = active && mine && !pending && state.phase === "running";
    const title = pending?.type === "complication" ? sbsI18n("swade-better-subsystems.UI.Complication_de3b942e7a") : pending?.type === "oppose" ? MOVES[pending.maneuver].title
      : pending?.type === "bump" ? sbsI18n("swade-better-subsystems.UI.Bump_9db2cebca8") : pending?.type === "move" ? sbsI18n("swade-better-subsystems.UI.ChoosePosition_11ca087017") : pending?.type === "damage" ? sbsI18n("swade-better-subsystems.UI.RamDamage_fadbd1d785") : sbsI18n("swade-better-subsystems.UI.Maneuvers_3291bfc0e4");
    let detail = "";
    if (pending?.type === "complication") {
      const consequence = { bump: sbsI18n("swade-better-subsystems.UI.Bumped1card_0fe064060c"), bump2: sbsI18n("swade-better-subsystems.UI.Bumpedupto2cards_4a8f2bc72f"), critical: sbsI18n("swade-better-subsystems.UI.Maneuveringcriticalfailure_5f1eadedbd") }[pending.penalty];
      detail = `${group.name} · ${pending.suit} · ${signed(pending.mod)} to the roll · Failure: ${consequence}.`;
    } else if (pending?.type === "oppose") detail = `${group.name} rolled ${pending.total}. ${target.name} must meet or beat it.`;
    else if (pending?.type === "damage") detail = `${target.name} takes ${pending.attackDice}d6. ${group.name} takes ${pending.defendDice}d6.`;
    else if (pending) {
      detail = `${group.name} · up to ${pending.limit} card${pending.limit > 1 ? "s" : ""}${pending.backOnly ? " back" : ""}.`;
      if (pending.type === "bump") {
        const chooser = state.groups.find(entry => entry.id === pending.chooser);
        detail += ` ${chooser?.name ?? sbsI18n("swade-better-subsystems.UI.TheGM_254157d05e")} chooses the destination.`;
      }
    } else if (state.phase === "ended") detail = sbsI18n("swade-better-subsystems.UI.Thechasehasended_b1dc4853f4");
    else if (!active) detail = state.round ? sbsI18n("swade-better-subsystems.UI.Readyforthenextround_d42b6822e5") : sbsI18n("swade-better-subsystems.UI.DealActionCardstostartthe_fb238b7a5a");
    else if (active.lostTurn) detail = `${active.name} lost the rest of this turn.`;
    else if (!mine) detail = `Waiting for ${active.name}.`;
    const canMove = this.#canChoose(state) && ["bump", "move"].includes(pending?.type);
    const maneuvers = !pending && mine && active && !active.lostTurn ? Object.entries(MOVES).map(([id, move]) => `
      <button type="button" class="sbs-maneuver" data-do="${move.roll ? "roll" : "maneuver"}" data-id="${active.id}"
        data-maneuver="${id}" aria-disabled="${!available(state, active, id)}" title="${sbsI18nAttribute("swade-better-subsystems.UI.Rightclickforthemaneuverdescription_f28022601e")}">
        <span>${esc(move.title)}</span><strong title="${move.action === "A" ? sbsI18n("swade-better-subsystems.UI.Action_64cff1319d") : sbsI18n("swade-better-subsystems.UI.FreeAction_b9a02d042e")}">${move.action}</strong>
      </button>`).join("") : "";
    return `<fieldset class="sbs-actions"><legend>${title}</legend>
      ${active ? `<small>${sbsI18n("swade-better-subsystems.UI.sturn_879bee943c", {p0: (esc(active.name))})}</small>` : `<small>${phaseLabel[state.phase]}</small>`}
      ${detail ? `<p>${esc(detail)}</p>` : ""}
      ${maneuvers ? `<div class="sbs-maneuver-grid">${maneuvers}</div>` : ""}
      <div class="sbs-buttons">
        ${gm && (canFinish || canRoll) ? button("manual", this.#manual ? sbsI18n("swade-better-subsystems.UI.UseNativeRolls_6bcacddcad") : sbsI18n("swade-better-subsystems.UI.EnterRollsManually_4ce0e9b674"),
          { symbol: this.#manual ? "dice" : "pen-to-square", only: true }) : ""}
        ${canRoll ? button("roll", this.#manual ? sbsI18n("swade-better-subsystems.UI.EnterRollF_f6f75ae1fc") : `Roll ${chaseSkillLabel(skillFor(state, canRoll))} · F`,
          { symbol: "dice", data: { id: canRoll.id, maneuver } }) : ""}
        ${canMove ? button("pass", sbsI18n("swade-better-subsystems.UI.Pass_ebdf8cc00b"), { symbol: "forward-step" }) : ""}
        ${pending?.type === "damage" && gm ? button("damage", sbsI18n("swade-better-subsystems.UI.RollDamage_ecc37350f4"), { symbol: "dice" }) : ""}
        ${pending && gm ? button("clear", sbsI18n("swade-better-subsystems.UI.Clear_83b12c2216"), { symbol: "xmark" }) : ""}
        ${canFinish && !active.lostTurn && !state.order.find(turn => turn.id === active.id)?.heldOnce
          ? button("hold", sbsI18n("swade-better-subsystems.UI.HoldTurn_1ca170c1ec"), { symbol: "hand", data: { id: active.id } }) : ""}
        ${canFinish ? button("next", sbsI18n("swade-better-subsystems.UI.EndTurn_aeb087b59a"), { symbol: "arrow-right", data: { id: active.id } }) : ""}
      </div>
    </fieldset>`;
  }

  #inspector(state, group, images) {
    const gm = game.user.isGM;
    if (!group) return `<fieldset><legend>${sbsI18n("swade-better-subsystems.UI.Participant_554f423511")}</legend><p class="hint">${sbsI18n("swade-better-subsystems.UI.Selectaparticipanttoseedistances_01699075c9")}</p></fieldset>`;
    const distances = live(state).filter(entry => entry !== group)
      .map(entry => ({ entry, cards: distance(state, group.card, entry.card) })).sort((a, b) => a.cards - b.cards);
    const badges = [group.evade && `Evading ${signed(group.evade)}`, group.steady && sbsI18n("swade-better-subsystems.UI.Holdingsteady_5f71deb50f"),
      group.grappled && sbsI18n("swade-better-subsystems.UI.Boarded_e83d0f26e5"), group.status !== "chasing" && group.status].filter(Boolean);
    const data = { id: group.id };
    const actor = participantActor(group, this.scene);
    const vehicle = actor?.type === "vehicle";
    const operator = vehicle ? actorFor(group, this.scene) : null;
    return `<fieldset class="sbs-participant"><legend>${avatar(group, concreteImage(actor?.img, images.get(group.id)))}${esc(group.name)}</legend>
      ${gm || actor?.isOwner || operator?.isOwner ? `<div class="sbs-participant-tools">
        ${actor?.isOwner ? button("sheet", sbsI18n("swade-better-subsystems.UI.OpenSheet_e6d1e28807"), { symbol: "id-card", only: true, data }) : ""}
        ${operator?.isOwner ? button("operator", sbsI18n("swade-better-subsystems.UI.OperatorSheet_c22a43bd01"), { symbol: "user", only: true, data }) : ""}
        ${gm ? `<div class="sbs-participant-edit">
          ${button("editGroup", sbsI18n("swade-better-subsystems.UI.EditParticipant_b6e3e6b21d"), { symbol: "pen", only: true, data })}
          ${button("removeGroup", sbsI18n("swade-better-subsystems.UI.RemoveParticipant_3ad9d931c4"), { symbol: "trash", only: true, data })}
        </div>` : ""}
      </div>` : ""}
      ${badges.length ? `<p>${esc(badges.join(" · "))}</p>` : ""}
      ${vehicle ? this.#vehicleStats(group, actor) : ""}
      ${distances.length ? `<ul class="sbs-distances plain" aria-label="${sbsI18nAttribute("swade-better-subsystems.UI.Distancesfrom_869f706efb", {p0: (esc(group.name))})}">${distances.map(({ entry, cards }) => {
        const other = participantActor(entry, this.scene);
        const person = `${avatar(entry, concreteImage(other?.img, images.get(entry.id)))}<span>${esc(entry.name)}</span>`;
        return `<li>${other?.isOwner
          ? `<button type="button" class="sbs-distance-person" data-do="sheet" data-id="${entry.id}" title="${esc(`Open ${entry.name}’s sheet`)}">${person}</button>`
          : `<span class="sbs-distance-person">${person}</span>`}<strong>${cards ? `${cards * state.range}″` : sbsI18n("swade-better-subsystems.UI.Samecard_a92d4afba0")}</strong></li>`;
      }).join("")}</ul>`
        : `<p class="hint">${sbsI18n("swade-better-subsystems.UI.Nootherparticipantsonthetrack_8379ce2a20")}</p>`}
      <div class="sbs-buttons">
        ${gm && group.status === "chasing" && state.phase === "running" && !state.pending ? button("bump", sbsI18n("swade-better-subsystems.UI.Bump_9db2cebca8"), { symbol: "arrow-right", data }) : ""}
        ${group.status === "chasing" && state.phase === "running" && (gm || state.active === group.id && this.#owns(group) && !state.pending)
          ? button("stop", sbsI18n("swade-better-subsystems.UI.DropOut_859511357b"), { symbol: "door-open", data }) : ""}
        ${gm && group.status !== "chasing" && state.phase !== "ended" ? button("restore", sbsI18n("swade-better-subsystems.UI.Rejoin_fb5cdea2e1"), { data }) : ""}
      </div>
    </fieldset>`;
  }

  #vehicleStats(group, actor) {
    const { topspeed, toughness, wounds, scale } = actor.system;
    const values = [
      ["steering-wheel", sbsI18n("swade-better-subsystems.UI.Handling_90e9482cff"), signed(group.handling)],
      ["gauge-high", sbsI18n("swade-better-subsystems.UI.TopSpeed_9d04f346ba"), `${topspeed.value ?? 0} ${topspeed.unit || "mph"}`],
      ["heart-pulse", sbsI18n("swade-better-subsystems.UI.Toughness_19cd2c1eec"), toughness.total],
      ["shield", sbsI18n("swade-better-subsystems.UI.Armor_a592855d05"), toughness.armor],
      ["ruler-combined", sbsI18n("swade-better-subsystems.UI.Scale_f102986b39"), game.i18n.localize(game.swade.util.getScaleName(scale))],
      ["bandage", sbsI18n("swade-better-subsystems.UI.Wounds_16a5581737"), `${wounds.value} / ${wounds.max}`]
    ];
    return `<fieldset class="sbs-vehicle-stats"><legend>${sbsI18n("swade-better-subsystems.UI.VehicleStats_7f54812f95")}</legend><dl>${values.map(([symbol, name, value]) =>
      `<div><dt>${icon(symbol)}${name}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl></fieldset>`;
  }

  #activity(state) {
    if (!state.log.length) return "";
    const latest = new Map();
    for (const entry of state.log) if (entry.move && !entry.undone && !latest.has(entry.move.group)) latest.set(entry.move.group, entry.id);
    return `<ol class="plain sbs-log">${state.log.map(item => {
      const group = state.groups.find(group => group.id === item.move?.group);
      const undo = group?.status === "chasing" && latest.get(group.id) === item.id && group.card === item.move.to &&
        state.cards.some(card => card.id === item.move.from) && (game.user.isGM || item.move.choice &&
          state.active === group.id && state.round === item.move.round && group.turns === item.move.turn && this.#owns(group));
      return `<li class="${item.undone ? "undone" : ""}"><p>${item.round ? `<small>${sbsI18n("swade-better-subsystems.UI.R_6d135cc505", {p0: (item.round)})}</small> ` : ""}${esc(item.text)}</p>
        ${undo ? button("undo", sbsI18n("swade-better-subsystems.UI.UndoMove_bfefe54334"), { symbol: "rotate-left", only: true, data: { entry: item.id } }) : ""}</li>`;
    }).join("")}</ol>`;
  }

  refreshActivity() {
    const panel = this.element.querySelector(".sbs-activity");
    const state = getChase(this.scene);
    if (!panel || !state) return;
    const oldLog = panel.querySelector(".sbs-log");
    const scrollTop = oldLog?.scrollTop ?? 0;
    const focused = oldLog?.contains(document.activeElement) ? document.activeElement.dataset.entry : null;
    oldLog?.remove();
    panel.insertAdjacentHTML("beforeend", this.#activity(state));
    const log = panel.querySelector(".sbs-log");
    if (!log) return;
    log.scrollTop = scrollTop;
    if (focused) [...log.querySelectorAll("[data-entry]")].find(button => button.dataset.entry === focused)?.focus({ preventScroll: true });
  }

  refreshTargets() {
    const targeted = new Set([...game.user.targets].map(token => tokenInfo(token.document)?.group));
    for (const marker of this.element.querySelectorAll(".sbs-marker")) {
      marker.classList.toggle("targeted", targeted.has(marker.dataset.id));
    }
  }

  _replaceHTML(content, target) {
    const oldTrack = target.querySelector(".sbs-track-scroll");
    const oldOrder = target.querySelector(".sbs-order");
    const trackScroll = oldTrack?.scrollLeft ?? 0;
    const orderScroll = oldOrder?.scrollTop ?? 0;
    const activityScroll = target.querySelector(".sbs-log")?.scrollTop ?? 0;
    const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const positions = animate && oldTrack ? this.#markerPositions(oldTrack) : null;
    const focus = target.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    target.replaceChildren(content);
    const track = target.querySelector(".sbs-track-scroll");
    if (!track) return;
    const order = target.querySelector(".sbs-order");
    if (order) order.scrollTop = orderScroll;
    const log = target.querySelector(".sbs-log");
    if (log) log.scrollTop = activityScroll;
    track.scrollLeft = trackScroll;
    const acting = track.querySelector(".sbs-marker.active");
    if (acting && acting.dataset.id !== oldTrack?.querySelector(".sbs-marker.active")?.dataset.id) {
      const frame = track.getBoundingClientRect();
      const marker = acting.getBoundingClientRect();
      if (marker.left < frame.left) track.scrollLeft += marker.left - frame.left - 8;
      else if (marker.right > frame.right) track.scrollLeft += marker.right - frame.right + 8;
    }
    if (animate) {
      if (positions) this.#animateMarkers(positions, track);
      this.#animateCards(oldTrack, track, ".sbs-card", "card", oldTrack?.dataset.deal !== track.dataset.deal);
      if (order) this.#animateCards(oldOrder, order, ".sbs-action-card", "id", oldOrder?.dataset.round !== order.dataset.round);
    }
    if (focus?.do) [...target.querySelectorAll("[data-do]")].find(node =>
      Object.entries(focus).every(([key, value]) => node.dataset[key] === value))?.focus({ preventScroll: true });
    this.#bind(content);
    const rule = key => sbsI18n(`swade-better-subsystems.Rules.Chase${key}`);
    const sections = ["Setup", "Turns", "Complications", "Movement", "Attacks", "Escape"].map(section =>
      [rule(`${section}Heading`), rule(section)]);
    mountRulesOverlay(this.element, content, "Chase", sections, rule("Source"));
  }

  #markerPositions(track) {
    const frame = track.getBoundingClientRect();
    const originX = frame.left - track.scrollLeft;
    return new Map([...track.querySelectorAll(".sbs-marker")].map(marker => {
      const rect = marker.getBoundingClientRect();
      return [marker.dataset.id, { marker, x: rect.left + rect.width / 2 - originX, y: rect.top + rect.height / 2 - frame.top }];
    }));
  }

  #animateMarkers(previous, track) {
    for (const [id, { marker, x, y }] of this.#markerPositions(track)) {
      const from = previous.get(id);
      if (!from) continue;
      const dx = from.x - x;
      const dy = from.y - y;
      const distance = Math.hypot(dx, dy);
      if (distance < 1) continue;
      marker.animate([
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: "translate(0, 0)" }
      ], { duration: Math.min(550, 230 + distance * .45), easing: "cubic-bezier(.22,.66,.34,1)" });
    }
  }

  #animateCards(previous, current, selector, key, redeal) {
    const oldCards = new Map(Array.from(previous?.querySelectorAll(selector) ?? [], card => [card.dataset[key], card]));
    let dealt = 0;
    let flipped = 0;
    for (const card of current.querySelectorAll(selector)) {
      const oldCard = oldCards.get(card.dataset[key]);
      const image = card.querySelector(".sbs-card-art");
      const oldImage = oldCard?.querySelector(".sbs-card-art");
      if (!oldImage || redeal) {
        image.animate([
          { opacity: 0, transform: "translateY(-14px) rotate(-7deg) scale(.88)" },
          { opacity: 1, transform: "translateY(0) rotate(0) scale(1)" }
        ], { duration: 310, delay: Math.min(dealt++, 9) * 22, easing: "cubic-bezier(.18,.75,.28,1)", fill: "backwards" });
      } else if (oldCard.dataset.face !== card.dataset.face || oldImage.getAttribute("src") !== image.getAttribute("src")) {
        if (image instanceof HTMLImageElement && oldImage instanceof HTMLImageElement) {
          this.#flipCard(oldImage, image, Math.min(flipped++, 7) * 17);
        }
      } else {
        // Keep in-flight artwork when a turn, target, or other control rerenders the board.
        const outgoing = oldCard.querySelector(".sbs-card-outgoing");
        if (outgoing || oldImage.getAnimations().length) {
          if (image instanceof HTMLImageElement) oldImage.alt = image.alt;
          image.replaceWith(oldImage);
          if (outgoing) card.append(outgoing);
        }
      }
    }
  }

  #flipCard(previous, incoming, delay) {
    const outgoing = previous.cloneNode();
    outgoing.classList.add("sbs-card-outgoing");
    outgoing.style.removeProperty("visibility");
    outgoing.alt = "";
    outgoing.setAttribute("aria-hidden", "true");
    incoming.after(outgoing);
    incoming.style.visibility = "hidden";
    incoming.decode().then(() => {
      if (!incoming.isConnected) return;
      incoming.style.removeProperty("visibility");
      const half = 155;
      const removeOutgoing = () => outgoing.remove();
      outgoing.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(90deg)" }],
        { duration: half, delay, easing: "ease-in", fill: "forwards" }).finished.then(removeOutgoing, removeOutgoing);
      incoming.animate([{ transform: "rotateY(-90deg)" }, { transform: "rotateY(0deg)" }],
        { duration: half, delay: delay + half, easing: "ease-out", fill: "backwards" });
    }).catch(() => {
      incoming.style.removeProperty("visibility");
      outgoing.remove();
    });
  }

  #bind(content) {
    bindHeaderAnchors(content);
    content.addEventListener("click", event => {
      const control = event.target.closest("[data-do]:is(button, .sbs-header-anchor)");
      if (control?.matches("a")) event.preventDefault();
      if (!control || this.#busy || control.getAttribute("aria-disabled") === "true") return;
      if (event.shiftKey && game.user.isGM && control.matches('.sbs-card[data-do="move"]')) {
        void this.#handle({ do: "flipCard", card: control.dataset.card });
        return;
      }
      if (event.detail && control.matches(".sbs-marker")) {
        clearTimeout(this.#markerClick);
        this.#markerClick = setTimeout(() => { if (!this.#busy) void this.#handle(control.dataset); }, 225);
      } else void this.#handle(control.dataset);
    });
    content.addEventListener("dblclick", event => {
      const marker = event.target.closest(".sbs-marker");
      if (!marker || this.#busy) return;
      clearTimeout(this.#markerClick);
      void this.#handle({ do: "sheet", id: marker.dataset.id });
    });
    content.addEventListener("contextmenu", event => {
      const control = event.target.closest(".sbs-marker, .sbs-maneuver, [data-redraw]");
      if (!control) return;
      event.preventDefault();
      if (this.#busy) return;
      if (control.matches(".sbs-marker")) void this.#handle({ do: "target", id: control.dataset.id, additive: event.shiftKey });
      else if (control.dataset.maneuver) void this.#handle({ do: "help", maneuver: control.dataset.maneuver });
      else void this.#handle({ do: "redraw", id: control.dataset.id });
    });
    content.addEventListener("dragstart", event => {
      const marker = event.target.closest(".sbs-marker");
      if (!marker) return;
      clearTimeout(this.#markerClick);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(mime, marker.dataset.id);
    });
    content.addEventListener("dragover", event => {
      if (!event.target.closest(".sbs-stage") || !this.#acceptDrop(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes(mime) ? "move" : "copy";
    });
    content.addEventListener("drop", event => {
      const stage = event.target.closest(".sbs-stage");
      if (!stage || !this.#acceptDrop(event) || this.#busy) return;
      event.preventDefault();
      event.stopPropagation();
      const slot = event.target.closest("[data-drop]") ?? this.#nearestSlot(stage, event);
      if (!slot) return;
      const id = event.dataTransfer.getData(mime);
      if (id) {
        const state = getChase(this.scene);
        const maneuverMove = this.#canChoose(state) && state.pending?.id === id &&
          destinations(state).some(choice => choice.id === slot.dataset.drop);
        if (maneuverMove || game.user.isGM && !slot.classList.contains("sbs-extension")) {
          void this.#handle({ do: maneuverMove ? "move" : "place", id, card: slot.dataset.drop });
        }
      } else if (!slot.classList.contains("sbs-extension")) {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
        void this.#handle({ do: "addDropped", uuid: data.uuid, card: slot.dataset.drop });
      }
    });
  }

  #acceptDrop(event) {
    const types = event.dataTransfer.types;
    return types.includes(mime) || game.user.isGM && types.includes("text/plain");
  }

  #nearestSlot(stage, event) {
    let nearest, minimum = Infinity;
    for (const slot of stage.querySelectorAll("[data-drop]")) {
      const rect = slot.getBoundingClientRect();
      const distance = Math.hypot(rect.x + rect.width / 2 - event.clientX, rect.y + rect.height / 2 - event.clientY);
      if (distance < minimum) { nearest = slot; minimum = distance; }
    }
    return nearest;
  }

  async #handle(data) {
    const state = getChase(this.scene);
    if (!state) return;
    const { do: action, id, card, maneuver } = data;
    const group = state.groups.find(entry => entry.id === id);
    this.#busy = true;
    try {
      switch (action) {
        case "present":
          await this.scene.activate({ pullUsers: true });
          break;
        case "manager":
          await this.close();
          await this.onManager();
          break;
        case "settings":
          await editSettings(this.scene, state);
          break;
        case "manageCards":
          await manageCards(this.scene);
          break;
        case "focus":
          this.#focused = id;
          await this.render();
          break;
        case "manual":
          this.#manual = !this.#manual;
          await this.render();
          break;
        case "sheet":
        case "operator": {
          const actor = action === "operator" ? actorFor(group, this.scene) : participantActor(group, this.scene);
          if (actor?.isOwner) await actor.sheet.render({ force: true });
          else if (actorFor(group, this.scene)?.isOwner) await actorFor(group, this.scene).sheet.render({ force: true });
          else ui.notifications.info(sbsI18n("swade-better-subsystems.UI.Youdonotownthisparticipant_9eed98543a"));
          break;
        }
        case "target": {
          const token = sceneToken(this.scene, group)?.object;
          if (!token) ui.notifications.info(sbsI18n("swade-better-subsystems.UI.Thisparticipantneedsacanvastoken_bc8a76f7db"));
          else token.setTarget(!token.isTargeted, { releaseOthers: !data.additive });
          break;
        }
        case "addDropped": {
          const doc = sourceDocument(data.uuid);
          const actor = doc?.documentName === "Token" ? doc.actor : doc;
          if (actor?.documentName !== "Actor" || actor.pack || !game.user.isGM) return;
          await dispatch(this.scene, state, "addGroup", {
            ...actorDefaults(actor), actor: doc.uuid, card, name: doc.name, img: doc.texture?.src || actorDefaults(actor).img
          });
          break;
        }
        case "addGroup":
        case "editGroup":
          await editParticipant(this.scene, state, group, card);
          break;
        case "setCard":
          await changeActionCard(this.scene, state, state.order.find(turn => turn.id === id), group);
          break;
        case "redraw":
          await redrawActionCard(this.scene, state, group);
          break;
        case "removeGroup":
          if (await confirmAction(sbsI18n("swade-better-subsystems.UI.RemoveParticipant_3ad9d931c4"), `Remove ${group.name} from the chase board?`, "Remove")) {
            await dispatch(this.scene, state, action, { id });
          }
          break;
        case "end":
          if (await confirmAction(sbsI18n("swade-better-subsystems.UI.EndChase_8c1732e5bf"), sbsI18n("swade-better-subsystems.UI.FinishthisChaseandkeepits_b7fb558fa1"), sbsI18n("swade-better-subsystems.UI.EndChase_8c1732e5bf"))) {
            await dispatch(this.scene, state, action);
          }
          break;
        case "restart":
          if (await confirmAction(sbsI18n("swade-better-subsystems.UI.RestartChase_1d622083d8"), sbsI18n("swade-better-subsystems.UI.Clearthecurrentrunandreturn_8fbd8c8ef2"), "Restart")) {
            await dispatch(this.scene, state, action);
          }
          break;
        case "help":
          await showManeuver(maneuver);
          break;
        case "roll":
          await rollManeuver(this.scene, state, group, maneuver, this.#manual);
          break;
        case "bump":
          await dispatch(this.scene, state, action, { id, chooser: state.active !== id ? state.active : null });
          break;
        default:
          await dispatch(this.scene, state, action, { id, card, maneuver, entry: data.entry });
      }
    } catch (error) {
      notifyError(error);
    } finally {
      this.#busy = false;
    }
  }
}
