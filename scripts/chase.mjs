import {t as sbsI18n} from "./i18n.mjs";
export const ID = "swade-better-subsystems";
export const ROOT = `modules/${ID}`;
export const FLAG = "chase";
export const CARD_BACKS = { get blue() { return sbsI18n("swade-better-subsystems.UI.ClassicBlue_0060dc79c9"); }, get red() { return sbsI18n("swade-better-subsystems.UI.ClassicRed_f33b0dfe7f"); } };
export const DEFAULT_CARD_BACK = "blue";
export const PRESETS = {
  foot: { get label() { return sbsI18n("swade-better-subsystems.UI.FootorBike_4e21fa2857"); }, get skill() { return sbsI18n("swade-better-subsystems.UI.Athletics_ec1345a87f"); }, range: 5 },
  mount: { get label() { return sbsI18n("swade-better-subsystems.UI.MountorWagon_e79a06ec69"); }, get skill() { return sbsI18n("swade-better-subsystems.UI.Riding_e9d7b76127"); }, range: 5 },
  cars: { get label() { return sbsI18n("swade-better-subsystems.UI.Vehicle_a62394ba4a"); }, get skill() { return sbsI18n("swade-better-subsystems.UI.Driving_d61f3033cb"); }, range: 5 },
  airplanes: { get label() { return sbsI18n("swade-better-subsystems.UI.AirplaneorSpaceship_ca67d8a70c"); }, get skill() { return sbsI18n("swade-better-subsystems.UI.Piloting_025fbd244e"); }, range: 25 },
  watercraft: { get label() { return sbsI18n("swade-better-subsystems.UI.Watercraft_ca6e914331"); }, get skill() { return sbsI18n("swade-better-subsystems.UI.Boating_18761524b7"); }, range: 25 }
};
export const EVENTS = {
  get deal() { return sbsI18n("swade-better-subsystems.UI.Dealaninitiativeround_1ba7a05027"); }, get flip() { return sbsI18n("swade-better-subsystems.UI.RevealaChaseCard_d6ac9b8060"); }, get move() { return sbsI18n("swade-better-subsystems.UI.Moveaparticipant_a68893c36e"); },
  get complication() { return sbsI18n("swade-better-subsystems.UI.Triggeracomplication_ba24ac26e2"); }, get impact() { return sbsI18n("swade-better-subsystems.UI.Collisionorcriticalfailure_15c1b3f705"); }, get flee() { return sbsI18n("swade-better-subsystems.UI.Escapethechase_2c7c527535"); }
};
export const SKILLS = [sbsI18n("swade-better-subsystems.UI.Athletics_ec1345a87f"), sbsI18n("swade-better-subsystems.UI.Driving_d61f3033cb"), sbsI18n("swade-better-subsystems.UI.Piloting_025fbd244e"), sbsI18n("swade-better-subsystems.UI.Riding_e9d7b76127"), sbsI18n("swade-better-subsystems.UI.Boating_18761524b7")];
export const SUITS = {
  C: { symbol: "♣", get name() { return sbsI18n("swade-better-subsystems.UI.Clubs_98348a9036"); }, priority: 1, mod: -2, penalty: "critical" },
  D: { symbol: "♦", get name() { return sbsI18n("swade-better-subsystems.UI.Diamonds_dc95f33b58"); }, priority: 2, red: true, mod: -2, penalty: "bump" },
  H: { symbol: "♥", get name() { return sbsI18n("swade-better-subsystems.UI.Hearts_a061d6997c"); }, priority: 3, red: true, mod: 0, penalty: "bump" },
  S: { symbol: "♠", get name() { return sbsI18n("swade-better-subsystems.UI.Spades_5612e4b8ae"); }, priority: 4, mod: 0, penalty: "critical" },
  X: { symbol: "★", get name() { return sbsI18n("swade-better-subsystems.UI.Joker_d7439d3523"); }, priority: 5, mod: 2, penalty: "bump2" }
};
export const LAST_CARD = 54;
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const DECK = [
  ...["C", "D", "H", "S"].flatMap(suit => RANKS.map(rank => rank + suit)), "1X", "2X"
];
export const MOVES = {
  changeFree: { get title() { return sbsI18n("swade-better-subsystems.UI.ChangePosition_40f28e95e9"); }, action: "F", roll: true,
    get detail() { return sbsI18n("swade-better-subsystems.UI.RollamaneuveringTraitonceper_4bc96b28c0"); } },
  changeAction: { get title() { return sbsI18n("swade-better-subsystems.UI.ChangePosition2_6ada0c11eb"); }, action: "A", roll: true, get help() { return sbsI18n("swade-better-subsystems.UI.changeFree_6c4f3132dd"); } },
  drop: { get title() { return sbsI18n("swade-better-subsystems.UI.DropBack_e3c4c63d85"); }, action: "F",
    get detail() { return sbsI18n("swade-better-subsystems.UI.Inalinearchasedropback_d22d4870ad"); } },
  evadeFree: { get title() { return sbsI18n("swade-better-subsystems.UI.Evade_53e75daf07"); }, action: "F",
    get detail() { return sbsI18n("swade-better-subsystems.UI.Untilyournextturnattacksmade_a213d08f5a"); } },
  evadeAction: { get title() { return sbsI18n("swade-better-subsystems.UI.Evade4_c7c6a10998"); }, action: "A", get help() { return sbsI18n("swade-better-subsystems.UI.evadeFree_0b1809317c"); } },
  steady: { get title() { return sbsI18n("swade-better-subsystems.UI.HoldSteady_8923414e94"); }, action: "F",
    get detail() { return sbsI18n("swade-better-subsystems.UI.YouandyourcrewignoreRunning_2ff98cb85a"); } },
  flee: { get title() { return sbsI18n("swade-better-subsystems.UI.Flee_4c629e5d13"); }, action: "A", roll: true,
    get detail() { return sbsI18n("swade-better-subsystems.UI.Attempttoescapewhenyouare_55be77ede4"); } },
  force: { get title() { return sbsI18n("swade-better-subsystems.UI.Force_cfda1755ff"); }, action: "A", roll: true,
    get detail() { return sbsI18n("swade-better-subsystems.UI.Chooseaparticipantonyourcard_448d11dab1"); } },
  ram: { get title() { return sbsI18n("swade-better-subsystems.UI.Ram_76e11af94d"); }, action: "A", roll: true,
    get detail() { return sbsI18n("swade-better-subsystems.UI.Makeanopposedmaneuveringrollagainst_f8d4077f9e"); } },
  board: { get title() { return sbsI18n("swade-better-subsystems.UI.Board_4816cbfd74"); }, action: "A", roll: true,
    get detail() { return sbsI18n("swade-better-subsystems.UI.Makeanopposedmaneuveringrollagainst_685843be8a"); } }
};

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join("-");
export const current = state => state.groups.find(group => group.id === state.active);
export const live = state => state.groups.filter(group => group.status === "chasing");
export const indexOf = (state, id) => state.cards.findIndex(card => card.id === id);
export const backgroundFor = state => state.background || `${ROOT}/assets/${state.preset}.webp`;
export function cardBackFor(state) {
  if (state.cardBack === "custom" && state.customCardBack) return state.customCardBack;
  const style = Object.hasOwn(CARD_BACKS, state.cardBack) ? state.cardBack : DEFAULT_CARD_BACK;
  return `${ROOT}/assets/card-back-${style}.webp`;
}
export const closestFoe = (state, group) => Math.min(...live(state)
  .filter(other => other.id !== group.id)
  .map(other => distance(state, group.card, other.card)));
export const signed = n => n >= 0 ? `+${n}` : `−${-n}`;

export function cardInfo(code) {
  const suit = code?.at(-1);
  const suitInfo = SUITS[suit];
  if (!suitInfo) return null;
  const rank = suit === "X" ? sbsI18n("swade-better-subsystems.UI.Joker_d7439d3523") : code.slice(0, -1);
  return {
    ...suitInfo, rank, suit, red: suit === "X" ? code === "1X" : !!suitInfo.red,
    order: suit === "X" ? 150 : (RANKS.indexOf(rank) + 2) * 10 + suitInfo.priority,
    label: suit === "X" ? sbsI18n("swade-better-subsystems.UI.Joker_d7439d3523") : `${rank} of ${suitInfo.name}`,
    short: suit === "X" ? "★" : `${rank}${suitInfo.symbol}`
  };
}

export function shuffle(cards) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createChase(config) {
  const state = {
    ...config, version: 2, phase: "setup", round: 0, revision: 0, showCards: false,
    cards: [], trackDeal: newId(), trackDeck: shuffle(DECK), actionDeck: shuffle(DECK), reshuffle: false,
    groups: [], order: [], active: null, pending: null, startingTrack: null, log: [], effects: []
  };
  addCards(state, state.layout === "grid" ? 16 : config.length);
  state.effects = [];
  return state;
}

function startingTrack(state) {
  return {
    length: state.cards.length,
    positions: Object.fromEntries(state.groups.map(group => [group.id, indexOf(state, group.card)]))
  };
}

export function restartChase(state) {
  const start = state.startingTrack ?? startingTrack(state);
  const fresh = createChase({ ...state, length: start.length });
  fresh.revision = state.revision;
  for (const { id, name, img, actor, operator, skill, groupRoll, boardingRestraint, card } of state.groups) {
    const position = start.positions[id] ?? indexOf(state, card);
    const destination = fresh.cards[Math.max(0, Math.min(position, fresh.cards.length - 1))];
    addGroup(fresh, { id, name, img, actor, operator, skill, groupRoll, boardingRestraint, card: destination.id });
  }
  return fresh;
}

export function record(state, text, tone = sbsI18n("swade-better-subsystems.UI.normal_317b32c143")) {
  const item = { id: newId(), round: state.round, text, tone };
  state.log.unshift(item);
  state.log.length = Math.min(30, state.log.length);
  return item;
}

export function effect(state, key) {
  if (!state.effects.includes(key)) state.effects.push(key);
}

export function addCards(state, count, side = sbsI18n("swade-better-subsystems.UI.right_27042f4e6e")) {
  if (state.cards.length + count > LAST_CARD) throw new Error(sbsI18n("swade-better-subsystems.UI.Thetrackdeckhasnomore_a2824c505e"));
  if (state.trackDeck.length < count) {
    state.trackDeck = shuffle(DECK.filter(code => !state.cards.some(card => card.code === code)));
  }
  const cards = Array.from({ length: count }, () => ({
    id: newId(), code: state.trackDeck.pop(), revealed: false
  }));
  if (side === "left") state.cards.unshift(...cards);
  else state.cards.push(...cards);
}

export function shuffleTrack(state) {
  if (state.pending) throw new Error(sbsI18n("swade-better-subsystems.UI.Resolvethependingmaneuverbeforeshuffling_33f52c9ce7"));
  const deck = shuffle(DECK);
  for (const card of state.cards) {
    card.code = deck.pop();
    card.revealed = false;
    delete card.manualFaceUp;
  }
  state.trackDeck = deck;
  state.trackDeal = newId();
  state.showCards = false;
  record(state, sbsI18n("swade-better-subsystems.UI.TheGMshuffledtheChaseCards_3452921b8a"));
}

export function cardFaceUp(state, card) {
  return card.manualFaceUp ?? (state.showCards || card.revealed);
}

export function toggleTrackCard(state, card) {
  const wasFaceUp = cardFaceUp(state, card);
  const automatic = state.showCards || card.revealed;
  if (wasFaceUp === automatic) card.manualFaceUp = !wasFaceUp;
  else delete card.manualFaceUp;
  if (!wasFaceUp) effect(state, "flip");
}

export function toggleTrackPreview(state) {
  state.showCards = !state.showCards;
  for (const card of state.cards) delete card.manualFaceUp;
  if (state.showCards) effect(state, "flip");
}

function flip(state, card) {
  const wasFaceUp = cardFaceUp(state, card);
  card.revealed = true;
  delete card.manualFaceUp;
  if (!wasFaceUp) effect(state, "flip");
}

export function distance(state, from, to) {
  const a = indexOf(state, from);
  const b = indexOf(state, to);
  if (a < 0 || b < 0) return Infinity;
  if (state.layout === "grid") return Math.abs(a % 4 - b % 4) + Math.abs(Math.floor(a / 4) - Math.floor(b / 4));
  return Math.abs(a - b);
}

export function place(state, group, destination, announce = true) {
  const card = state.cards.find(entry => entry.id === destination);
  if (!card) throw new Error(sbsI18n("swade-better-subsystems.UI.Chooseacardonthechase_0d719a6206"));
  if (group.card === destination) return;
  const from = group.card;
  group.card = destination;
  if (announce) {
    const item = record(state, `${group.name} moved to card ${indexOf(state, destination) + 1}.`);
    item.move = { group: group.id, from, to: destination, round: state.round, turn: group.turns ?? 0 };
    if (state.pending?.type === "move" && state.pending.id === group.id) item.move.choice = { ...state.pending };
    effect(state, "move");
  }
}

export function undoMove(state, item) {
  const move = item?.move;
  const group = live(state).find(entry => entry.id === move?.group);
  const latest = state.log.find(entry => !entry.undone && entry.move?.group === group?.id && entry.move);
  if (!group || latest !== item || group.card !== move.to || indexOf(state, move.from) < 0) {
    throw new Error(sbsI18n("swade-better-subsystems.UI.Thismovecannolongerbe_644ab90120"));
  }
  group.card = move.from;
  item.undone = true;
  if (move.choice && !state.pending && state.active === group.id && move.round === state.round && move.turn === group.turns) {
    state.pending = move.choice;
  }
  record(state, `${group.name} returned to card ${indexOf(state, move.from) + 1}.`);
  effect(state, "move");
}

export function addGroup(state, group) {
  if (state.groups.length >= 24) throw new Error(sbsI18n("swade-better-subsystems.UI.Achasecanhaveupto_040f79e52e"));
  state.groups.push({
    id: newId(), status: "chasing", card: state.cards[0].id, changed: false,
    evade: 0, evadeRound: 0, steady: false, grappled: null, restrained: false, turns: 0,
    ...group
  });
}

export function dealActionCard(state, traits) {
  const drawn = new Set();
  const draw = () => {
    if (!state.actionDeck.length) {
      const inPlay = new Set(state.order.map(entry => entry.code));
      state.actionDeck = shuffle(DECK.filter(code => !inPlay.has(code) && !drawn.has(code)));
    }
    const code = state.actionDeck.pop();
    drawn.add(code);
    if (code.endsWith("X")) state.reshuffle = true;
    return code;
  };
  const count = traits.hasImpLevelHeaded ? 3 : traits.hasLevelHeaded || traits.hasHesitant ? 2 : 1;
  const choice = Array.from({ length: count }, draw).sort((a, b) => cardInfo(b).order - cardInfo(a).order);
  let code = traits.hasHesitant && !choice[0].endsWith("X") ? choice.at(-1) : choice[0];
  if (traits.hasQuick && !traits.hasHesitant) {
    while (cardInfo(code).order < 60) code = draw();
  }
  return code;
}

export function dealRound(state, initiative = {}) {
  if (state.phase === "ended") throw new Error(sbsI18n("swade-better-subsystems.UI.Thischasehasended_59e469abcf"));
  if (!live(state).length) throw new Error(sbsI18n("swade-better-subsystems.UI.Addatleastoneparticipantbefore_31f88a6bd8"));
  if (state.pending) throw new Error(sbsI18n("swade-better-subsystems.UI.Resolveorclearthecurrentmaneuver_0975f71f49"));
  if (state.phase === "setup") state.startingTrack = startingTrack(state);
  const held = new Set(state.order.filter(entry => entry.status === "held").map(entry => entry.id));
  if (state.reshuffle) state.actionDeck = shuffle(DECK);
  state.reshuffle = false;
  state.active = null;
  state.phase = "running";
  state.round++;
  state.order = [];
  for (const group of live(state)) {
    const onHold = held.has(group.id);
    state.order.push({
      id: group.id, status: onHold ? "held" : "ready",
      code: onHold ? null : dealActionCard(state, initiative[group.id] ?? {})
    });
  }
  sortOrder(state);
  record(state, `Round ${state.round} dealt.`, "gold");
  effect(state, "deal");
  startNext(state);
}

export function sortOrder(state) {
  state.order.sort((a, b) => (cardInfo(b.code)?.order ?? -1) - (cardInfo(a.code)?.order ?? -1));
}

export function startTurn(state, id) {
  if (state.pending) throw new Error(sbsI18n("swade-better-subsystems.UI.Resolveorclearthecurrentmaneuver_eda1a7b716"));
  const entry = state.order.find(turn => turn.id === id);
  if (!entry || !["ready", "held"].includes(entry.status)) throw new Error(sbsI18n("swade-better-subsystems.UI.Thisturnisunavailable_eb4c398aee"));
  const interrupted = state.order.find(turn => turn.id === state.active);
  if (interrupted?.status === "active") interrupted.status = "ready";
  const actor = live(state).find(group => group.id === id);
  if (!actor) throw new Error(sbsI18n("swade-better-subsystems.UI.Thisparticipanthasleftthechase_e1f06f12a0"));
  state.active = id;
  entry.status = "active";
  if (entry.started) return;
  entry.started = true;
  actor.changed = false;
  actor.lostTurn = false;
  actor.bumped = [];
  actor.evade = 0;
  actor.steady = false;
  actor.turns = (actor.turns ?? 0) + 1;
  triggerComplication(state, entry, actor);
}

function triggerComplication(state, entry, actor) {
  if (entry.code?.endsWith("C") && !entry.complicationResolved) {
    const card = state.cards.find(card => card.id === actor.card);
    flip(state, card);
    const suit = cardInfo(card.code);
    state.pending = { type: "complication", id: actor.id, mod: suit.mod, penalty: suit.penalty, suit: suit.name };
    record(state, `${actor.name} faces a ${suit.name} complication.`, "danger");
    effect(state, "complication");
  }
}

export function redraw(state, group) {
  const turn = state.order.find(entry => entry.id === group.id);
  if (!turn?.code || !["ready", "active"].includes(turn.status) ||
      (turn.status === "active" && state.pending && state.pending.type !== "complication")) {
    throw new Error(sbsI18n("swade-better-subsystems.UI.ThisActionCardcannotberedrawn_9b68d6ad1f"));
  }
  if (state.pending?.type === "complication" && state.pending.id === group.id) state.pending = null;
  turn.code = dealActionCard(state, {});
  sortOrder(state);
  record(state, `${group.name} drew ${cardInfo(turn.code).label}.`);
  effect(state, "deal");
  if (turn.status === "active") triggerComplication(state, turn, group);
}

function startNext(state) {
  const next = state.order.find(entry => entry.status === "ready");
  if (next) startTurn(state, next.id);
}

export function finishTurn(state, hold = false) {
  if (state.pending) throw new Error(sbsI18n("swade-better-subsystems.UI.Resolveorclearthecurrentmaneuver_eda1a7b716"));
  const entry = state.order.find(turn => turn.id === state.active);
  if (!entry) throw new Error(sbsI18n("swade-better-subsystems.UI.Thereisnoactiveturn_7dbf83a33f"));
  if (hold && entry.heldOnce) throw new Error(sbsI18n("swade-better-subsystems.UI.ThisparticipantalreadywentonHold_d490aa78d9"));
  entry.status = hold ? "held" : "done";
  if (hold) {
    entry.heldOnce = true;
    record(state, `${current(state).name} goes on Hold.`);
  }
  state.active = null;
  startNext(state);
}

export function leave(state, group, status) {
  group.status = status;
  group.grappled = null;
  for (const other of state.groups) if (other.grappled === group.id) other.grappled = null;
  const entry = state.order.find(turn => turn.id === group.id);
  if (entry) entry.status = "done";
  if (state.pending?.id === group.id || state.pending?.target === group.id || state.pending?.chooser === group.id) state.pending = null;
  if (state.active === group.id) {
    state.active = null;
    if (state.phase === "running") startNext(state);
  }
}

export function available(state, group, maneuver) {
  if (state.phase !== "running" || state.active !== group?.id || state.pending || !group || group.status !== "chasing" || group.lostTurn) return false;
  if (group.grappled && ![sbsI18n("swade-better-subsystems.UI.changeFree_6c4f3132dd"), sbsI18n("swade-better-subsystems.UI.changeAction_12d42311f3")].includes(maneuver)) return false;
  if (maneuver === "changeFree" || maneuver === "changeAction") return !group.changed;
  if (maneuver === "drop") return !group.changed && state.layout === "line";
  if (maneuver.startsWith("evade")) return group.evadeRound !== state.round;
  if (maneuver === "steady") return !group.steady;
  if (maneuver === "flee") {
    const range = closestFoe(state, group);
    return Number.isFinite(range) && range >= 4;
  }
  return foesOnCard(state, group).length > 0;
}

export function foesOnCard(state, group) {
  return live(state).filter(other => other.id !== group.id && other.card === group.card);
}

function maneuverBonus(state, group) {
  const rivals = live(state).filter(other => other.id !== group.id);
  if (!rivals.length || !group.speed || rivals.some(other => !other.speed)) return 0;
  const speed = Math.max(...rivals.map(other => other.speed));
  if (group.speed >= speed * 2) return 2;
  return group.speed > speed ? 1 : 0;
}

export function rollSpec(state, group, maneuver, target) {
  const mods = [];
  const add = (label, value) => { if (value) mods.push({ label, value }); };
  add("Handling", group.handling);
  const action = state.order.find(entry => entry.id === group.id);
  if (action?.code?.endsWith("X")) add(sbsI18n("swade-better-subsystems.UI.ChaseJoker_b74eeac446"), 2);
  if (maneuver === "complication") {
    if (state.pending?.type !== maneuver || state.pending.id !== group.id) return null;
    add(state.pending.suit + " complication", state.pending.mod);
    return { label: sbsI18n("swade-better-subsystems.UI.Complication_de3b942e7a"), mods };
  }
  if (maneuver === "defend") {
    if (state.pending?.type !== "oppose" || state.pending.target !== group.id) return null;
    return { label: sbsI18n("swade-better-subsystems.UI.Defendagainst_ef93db6cd4", {p0: (MOVES[state.pending.maneuver].title)}), mods };
  }
  if (!MOVES[maneuver] || !available(state, group, maneuver)) return null;
  if (["drop", sbsI18n("swade-better-subsystems.UI.evadeFree_0b1809317c"), sbsI18n("swade-better-subsystems.UI.evadeAction_65ca4443e8"), "steady"].includes(maneuver)) return null;
  if (["force", "ram", "board"].includes(maneuver) && !foesOnCard(state, group).some(other => other.id === target)) return null;
  if (maneuver.startsWith("change")) {
    if (maneuver === "changeAction") add(sbsI18n("swade-better-subsystems.UI.ChangePositionasanaction_3aba46c8e5"), 2);
    add(sbsI18n("swade-better-subsystems.UI.Speedadvantage_c9c730ca43"), maneuverBonus(state, group));
    if (group.grappled && group.restrained) add("Restrained", -4);
  }
  if (maneuver === "flee") add(sbsI18n("swade-better-subsystems.UI.Escapedistance_5234bc0ca4"), Math.min(0, (closestFoe(state, group) - 6) * 2));
  return { label: MOVES[maneuver].title, mods };
}

export function unrolledManeuver(state, group, maneuver) {
  if (!available(state, group, maneuver)) throw new Error(sbsI18n("swade-better-subsystems.UI.Thismaneuverisunavailable_132b0d0c71"));
  if (maneuver === "drop") {
    group.changed = true;
    state.pending = { type: "move", id: group.id, limit: 2, backOnly: true };
  } else if (maneuver === "steady") {
    group.steady = true;
    record(state, `${group.name} holds steady. Ignore Running and Unstable Platform. Incoming attacks gain +2.`);
  } else if (maneuver === "evadeFree" || maneuver === "evadeAction") {
    group.evade = maneuver === "evadeFree" ? -2 : -4;
    group.evadeRound = state.round;
    record(state, `${group.name} evades. Attacks in either direction take ${signed(group.evade)}.`);
  } else throw new Error(sbsI18n("swade-better-subsystems.UI.Thismaneuverrequiresaroll_c8b1150108"));
}

export function resolveRoll(state, group, maneuver, target, result, consequence) {
  const spec = rollSpec(state, group, maneuver, target);
  if (!spec) throw new Error(sbsI18n("swade-better-subsystems.UI.Thisrollisnolongeravailable_43b63f949b"));
  if (!Number.isFinite(result?.total) || Math.abs(result.total) > 10000 || typeof result.critical !== "boolean") {
    throw new Error(sbsI18n("swade-better-subsystems.UI.Enteravalidrolltotal_494a36027d"));
  }
  const { total, critical } = result;
  const success = !critical && total >= 4;
  if (maneuver === "defend") {
    const pending = state.pending;
    const attacker = state.groups.find(other => other.id === pending.id);
    state.pending = null;
    if (critical) consequence(group);
    const margin = pending.total - (critical ? 4 : total);
    const win = pending.total >= 4 && (critical || pending.total > total);
    record(state, `${group.name} rolled ${total}. ${attacker.name} ${win ? "won" : "lost"} the opposed roll.`, win ? "gold" : "normal");
    if (!win) return;
    if (pending.maneuver === "force") {
      if (!attacker.bumped?.includes(group.id)) state.pending = { type: "bump", id: group.id, chooser: attacker.id, limit: 1 };
      if (margin >= 4 && !critical) consequence(group);
    }
    if (pending.maneuver === "board") {
      group.grappled = attacker.id;
      group.restrained = !!group.boardingRestraint;
      record(state, `${attacker.name} boarded ${group.name}.${margin >= 4 ? sbsI18n("swade-better-subsystems.UI.Thedefendersdonotstarton_0217593146") : sbsI18n("swade-better-subsystems.UI.DesignateddefendersmaystartonHold_7fd7b93f1e")}`, "gold");
    }
    if (pending.maneuver === "ram") {
      effect(state, "impact");
      const speedDice = attacker.speed > 120 ? 2 : attacker.speed >= 60 ? 1 : 0;
      const dice = (first, second) => (first.scale || 2) + speedDice
        + (first.toughness && second.toughness && first.toughness > second.toughness
          ? (first.toughness >= 2 * second.toughness ? 2 : 1) : 0);
      state.pending = {
        type: "damage", id: attacker.id, target: group.id,
        attackDice: dice(attacker, group) + (margin >= 4 ? 1 : 0),
        defendDice: dice(group, attacker)
      };
      record(state, `${attacker.name} rammed ${group.name}.`, "danger");
    }
    return;
  }
  if (maneuver.startsWith("change")) group.changed = true;
  record(state, `${group.name} · ${spec.label} · ${total} · ${critical ? sbsI18n("swade-better-subsystems.UI.Criticalfailure_bbdaf0a2a4") : success ? total >= 8 ? sbsI18n("swade-better-subsystems.UI.Raise_0fd3685adc") : sbsI18n("swade-better-subsystems.UI.Success_c88a0b9074") : sbsI18n("swade-better-subsystems.UI.Failure_7031edbcf9")}.`, critical ? "danger" : "normal");
  if (maneuver === "complication") {
    const pending = state.pending;
    state.order.find(turn => turn.id === group.id).complicationResolved = true;
    state.pending = null;
    if (critical || (!success && pending.penalty === "critical")) consequence(group);
    else if (!success) state.pending = {
      type: "bump", id: group.id,
      limit: pending.penalty === "bump2" ? 2 : 1
    };
  } else if (critical) consequence(group);
  else if (success && maneuver.startsWith("change")) {
    const limit = total >= 8 ? 2 : 1;
    if (group.grappled) {
      group.grappled = null;
      group.restrained = false;
      record(state, `${group.name} broke free.`, "gold");
      if (limit === 2) state.pending = { type: "move", id: group.id, limit: 1 };
    } else state.pending = { type: "move", id: group.id, limit };
  } else if (success && maneuver === "flee") {
    record(state, `${group.name} escaped the chase.`, "gold");
    effect(state, "flee");
    leave(state, group, "escaped");
  } else if (success && ["force", "ram", "board"].includes(maneuver)) {
    state.pending = { type: "oppose", id: group.id, target, total, maneuver };
  }
}

export function destinations(state) {
  const pending = state.pending;
  if (!["move", "bump"].includes(pending?.type)) return [];
  const group = state.groups.find(entry => entry.id === pending.id);
  const start = indexOf(state, group.card);
  const spaces = state.cards.flatMap((card, i) => {
    if (i === start || (pending.backOnly && i > start) || distance(state, group.card, card.id) > pending.limit) return [];
    return [{ id: card.id, index: i }];
  });
  if (state.layout === "line") {
    const remaining = LAST_CARD - state.cards.length;
    for (let i = 1; i <= Math.min(remaining, pending.limit); i++) {
      if (start - i < 0) spaces.push({ id: `extend:${start - i}`, index: start - i });
      if (!pending.backOnly && start + i >= state.cards.length) spaces.push({ id: `extend:${start + i}`, index: start + i });
    }
  }
  return spaces;
}

export function resolveMove(state, destination) {
  const option = destinations(state).find(space => space.id === destination);
  if (!option) throw new Error(sbsI18n("swade-better-subsystems.UI.Thatcardisoutofreach_57892a47ef"));
  const group = state.groups.find(entry => entry.id === state.pending.id);
  let index = option.index;
  if (index < 0) {
    addCards(state, -index, "left");
    index = 0;
  } else if (index >= state.cards.length) addCards(state, index - state.cards.length + 1);
  place(state, group, state.cards[index].id);
  const attacker = state.groups.find(entry => entry.id === state.pending.chooser);
  if (attacker) (attacker.bumped ??= []).push(group.id);
  state.pending = null;
}
