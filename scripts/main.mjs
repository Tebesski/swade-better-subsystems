import { ID } from "./chase.mjs";
import {
  getChase, sceneChanged, notifyError, registerRequests, playSound, globalSounds, syncSavedChaseTokens, organizeChaseScenes
} from "./foundry.mjs";
import { participantActor, syncActingToken, tokenInfo } from "./actors.mjs";
import { registerIntegration } from "./integration.mjs";
import { ChaseBoard } from "./board.mjs";
import { subsystemManager, manageChases, ChaseSoundSettings } from "./dialogs.mjs";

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
  await syncSavedChaseTokens(scene).catch(reportSyncError);
  await scene.view();
  await show(scene);
}

function reportSyncError(error) {
  console.error(ID, error);
  ui.notifications.warn("Canvas tokens could not sync. The chase board is still available.");
}

async function open() {
  if (opening) return;
  opening = true;
  try {
    if (await subsystemManager() === "chase") await openChases();
  } catch (error) {
    notifyError(error);
  } finally {
    opening = false;
  }
}

Hooks.once("init", () => {
  game.settings.register(ID, "sounds", { scope: "world", config: false, type: Object, default: { sounds: {}, volume: .65 } });
  game.settings.registerMenu(ID, "chaseDefaultSounds", {
    name: "Chase Default Sounds", label: "Configure Sounds", icon: "fa-solid fa-volume-high",
    hint: "World sounds for Chase scenes without an override.", type: ChaseSoundSettings, restricted: true
  });
});

Hooks.once("ready", () => {
  game.modules.get(ID).api = { open };
  registerRequests();
  registerIntegration();
  void organizeChaseScenes().catch(notifyError);
  if (getChase(canvas.scene)) {
    void show(canvas.scene).catch(notifyError);
    void syncSavedChaseTokens(canvas.scene).catch(reportSyncError);
  }
});

Hooks.on("getSceneControlButtons", controls => {
  if (!controls.tokens) return;
  controls.tokens.tools.sbsChase = {
    name: "sbsChase", title: "Subsystem Manager", icon: "fa-solid fa-layer-group",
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
  const defaults = globalSounds();
  for (const event of state.effects) {
    const own = state.sounds[event];
    playSound(own || defaults.sounds[event], own ? state.volume : defaults.volume);
  }
});

for (const action of ["create", "update", "delete"]) {
  Hooks.on(`${action}Token`, token => {
    if (!tokenInfo(token) || canvas.scene?.id !== token.parent?.id) return;
    const state = getChase(token.parent);
    if (state) syncActingToken(token.parent, state);
  });
}

Hooks.on("targetToken", user => {
  if (user === game.user && board?.scene.id === canvas.scene?.id && board.rendered) void board.render().catch(notifyError);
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
