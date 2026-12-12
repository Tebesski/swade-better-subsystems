import {t as sbsI18n} from "./i18n.mjs";
import { ID } from "./chase.mjs";
import {
  getChase, sceneChanged, notifyError, registerRequests, playSound, globalSounds, syncSavedChaseTokens, organizeChaseScenes,
  actorDefaults, dispatch, skillFor
} from "./foundry.mjs";
import { operatorFor, participantActor, sceneToken, syncActingToken, tokenInfo } from "./actors.mjs";
import { registerIntegration } from "./integration.mjs";
import { ChaseBoard } from "./board.mjs";
import { subsystemManager, manageChases, ChaseSoundSettings } from "./dialogs.mjs";
import { manageDramaticTasks, registerDramaticTaskBoard } from "./dramatic-board.mjs";

let board;
let opening = false;

async function show(scene) {
  if (!getChase(scene)) return;
  if (board?.scene.id !== scene.id) {
    if (board?.rendered) await board.close();
    board = new ChaseBoard(scene, openChases);
  }
  await board.render({ force: true });
  board.bringToFront();
}

async function openChases() {
  const scene = await manageChases();
  if (!scene) return;
  if (canvas.scene?.id === scene.id) await syncSavedChaseTokens(scene).catch(reportSyncError);
  await scene.view();
  await show(scene);
}

function reportSyncError(error) {
  console.error(ID, error);
  ui.notifications.warn(sbsI18n("swade-better-subsystems.UI.CanvastokenscouldnotsyncThe_22da7bc7d2"));
}

async function open() {
  if (opening) return;
  opening = true;
  try {
    const subsystem = await subsystemManager();
    if (subsystem === "chase") await openChases();
    else if (subsystem === "dramatic") await manageDramaticTasks();
  } catch (error) {
    notifyError(error);
  } finally {
    opening = false;
  }
}

Hooks.once("init", () => {
  game.modules.get(ID).api = {open, openBoard: show,
    chase: Object.freeze({actorDefaults, dispatch, getChase, skillFor, operatorFor, participantActor, sceneToken, tokenInfo})};
  game.settings.register(ID, "sounds", { scope: "world", config: false, type: Object, default: { sounds: {}, volume: .65 } });
  game.settings.registerMenu(ID, "chaseDefaultSounds", {
    name: sbsI18n("swade-better-subsystems.UI.ChaseDefaultSounds_241db80af2"), label: sbsI18n("swade-better-subsystems.UI.ConfigureSounds_f956242270"), icon: "fa-solid fa-volume-high",
    hint: sbsI18n("swade-better-subsystems.UI.WorldsoundsforChasesceneswithout_ac4d1e1c27"), type: ChaseSoundSettings, restricted: true
  });
});

Hooks.once("ready", () => {
  registerRequests();
  registerIntegration();
  registerDramaticTaskBoard();
  void organizeChaseScenes().catch(notifyError);
  if (getChase(canvas.scene)) {
    void show(canvas.scene).catch(notifyError);
    void syncSavedChaseTokens(canvas.scene).catch(reportSyncError);
  }
});

Hooks.on("getSceneControlButtons", controls => {
  if (!controls.tokens) return;
  controls.tokens.tools.sbsChase = {
    name: "sbsChase", title: sbsI18n("swade-better-subsystems.UI.SubsystemManager_5528f7b69a"), icon: "fa-solid fa-layer-group",
    order: Object.keys(controls.tokens.tools).length, button: true, onChange: open
  };
});

Hooks.on("canvasReady", () => {
  const scene = canvas.scene;
  const state = getChase(scene);
  if (state) {
    syncActingToken(scene, state);
    void show(scene).catch(notifyError);
    if (game.ready) void syncSavedChaseTokens(scene).catch(reportSyncError);
  } else if (board?.rendered) void board.close().catch(notifyError);
});

Hooks.on("updateScene", (scene, changes, options) => {
  if (!sceneChanged(changes)) return;
  if (options.sbsActivityOnly) {
    if (board?.scene.id === scene.id && board.rendered) board.refreshActivity();
    return;
  }
  if (board?.scene.id === scene.id && board.rendered) void board.render().catch(notifyError);
  if (canvas.scene?.id !== scene.id) return;
  const state = getChase(scene);
  if (!state) return;
  if (options.sbsRestart) {
    for (const token of [...game.user.targets]) {
      if (tokenInfo(token.document)) token.setTarget(false, { releaseOthers: false });
    }
  }
  syncActingToken(scene, state);
  if (!state.effects?.length) return;
  const defaults = globalSounds();
  for (const event of state.effects) {
    const own = state.sounds[event];
    playSound(own || defaults.sounds[event], own ? state.volume : defaults.volume);
  }
});

let selectionRefreshQueued = false;
for (const action of ["create", "delete"]) {
  Hooks.on(`${action}Token`, token => {
    if (!tokenInfo(token) || canvas.scene?.id !== token.parent?.id || selectionRefreshQueued) return;
    selectionRefreshQueued = true;
    requestAnimationFrame(() => {
      selectionRefreshQueued = false;
      if (canvas.scene?.id !== token.parent?.id) return;
      const state = getChase(token.parent);
      if (state) syncActingToken(token.parent, state);
    });
  });
}

let imageRefreshQueued = false;
function refreshChaseImages(token) {
  if (tokenInfo(token)?.role !== "primary" || !board?.rendered || board.scene.id !== token.parent?.id || imageRefreshQueued) return;
  imageRefreshQueued = true;
  requestAnimationFrame(() => {
    imageRefreshQueued = false;
    if (board?.rendered && board.scene.id === token.parent?.id) void board.render().catch(notifyError);
  });
}

Hooks.on("createToken", refreshChaseImages);
Hooks.on("updateToken", (token, changes) => {
  if (changes.texture?.src !== undefined || "texture.src" in changes) refreshChaseImages(token);
});

Hooks.on("targetToken", (user, token) => {
  if (user !== game.user || !board?.rendered || board.scene.id !== canvas.scene?.id
    || !tokenInfo(token.document)) return;
  board.refreshTargets();
});

Hooks.on("updateActor", actor => {
  if (actor.type !== "vehicle" || !board?.rendered) return;
  const scene = board.scene;
  if (getChase(scene)?.groups.some(group => participantActor(group, scene)?.uuid === actor.uuid)) {
    void board.render().catch(notifyError);
  }
});

Hooks.on("deleteScene", scene => {
  if (board?.scene.id === scene.id && board.rendered) void board.close().catch(notifyError);
});
