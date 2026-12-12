import { ID, live } from "./chase.mjs";

export const TOKEN_FLAG = "participant";
export const tokenInfo = token => token?.getFlag(ID, TOKEN_FLAG);

export function concreteImage(...paths) {
  return paths.find(path => typeof path === "string" && path.trim() && !path.includes("*")) ?? "";
}

export function sourceDocument(uuid) {
  if (!uuid) return null;
  try {
    return fromUuidSync(uuid);
  } catch {
    return null;
  }
}

function asActor(document) {
  return document?.documentName === "Token" ? document.actor : document;
}

export function sceneToken(scene, group, role = "primary") {
  if (!group) return null;
  return scene?.tokens.find(token => {
    const info = tokenInfo(token);
    return info?.group === group?.id && info.role === role && info.source === group.actor;
  });
}

export function participantActor(group, scene) {
  return sceneToken(scene, group)?.actor ?? asActor(sourceDocument(group?.actor));
}

export function participantImage(group, scene) {
  const override = concreteImage(group.img);
  if (override) return override;
  const token = sceneToken(scene, group);
  const texture = concreteImage(token?.texture.src);
  if (texture) return texture;
  const source = sourceDocument(group.actor);
  const actor = token?.actor ?? asActor(source);
  return concreteImage(source?.texture?.src, actor?.prototypeToken?.texture.src, actor?.img);
}

export async function resolveTokenImage(actor, scene) {
  if (actor.prototypeToken?.randomImg) {
    const token = await actor.getTokenDocument({}, { parent: scene });
    return concreteImage(token.texture.src, actor.img);
  }
  return concreteImage(actor.prototypeToken?.texture.src, actor.img);
}

export function vehicleCrew(actor) {
  return actor?.type === "vehicle" ? [...new Map(actor.system.crew.members
    .filter(member => member.actor)
    .map(member => [member.actor.uuid, member.actor])).values()] : [];
}

export function operatorFor(group, scene, primary = participantActor(group, scene)) {
  const assigned = asActor(sourceDocument(group?.operator));
  if (primary?.type === "vehicle") return assigned ?? primary.system.operator;
  if (primary?.type === "group") return assigned;
  return assigned ?? primary;
}

export function participantStats(group, scene) {
  const actor = participantActor(group, scene);
  const vehicle = actor?.type === "vehicle";
  const data = actor?.system;
  const scale = vehicle ? data.scale : data?.stats?.scale;
  const unit = data?.topspeed?.unit ?? "";
  const toMph = /km|kph/i.test(unit) ? 0.621371 : /knot|^kt/i.test(unit) ? 1.15078 : 1;
  return {
    handling: vehicle ? Math.max(-4, data.handling + (actor.calcWoundPenalties?.() ?? 0)) : 0,
    speed: vehicle ? (data.topspeed?.value || 0) * toMph : (data?.stats?.speed?.value ?? 0),
    scale: scale < 0 ? 1 : Math.min(5, Math.floor((scale || 0) / 2) + 2),
    toughness: vehicle ? data.toughness?.total ?? 0 : data?.stats?.toughness?.value ?? 0
  };
}

export function belongsTo(group, actor, scene) {
  if (!actor) return false;
  const primary = participantActor(group, scene);
  const original = asActor(sourceDocument(group.actor));
  return [primary, original, operatorFor(group, scene, primary), ...vehicleCrew(primary)]
    .some(candidate => candidate?.uuid === actor.uuid || (candidate?.id === actor.id && !candidate.isToken && !actor.isToken));
}

export async function syncChaseTokens(scene, state) {
  const level = scene.initialLevel.id;
  const existing = [...scene.tokens].filter(token => tokenInfo(token));
  const tokensByGroup = Map.groupBy(existing, token => tokenInfo(token).group);
  const stale = new Set(existing.map(token => token.id));
  const changes = [];
  const creates = [];
  const entries = [];
  for (const group of live(state)) {
    const rosterTokens = new Map((tokensByGroup.get(group.id) ?? [])
      .filter(token => tokenInfo(token).source === group.actor)
      .map(token => [tokenInfo(token).role, token]));
    const primary = rosterTokens.get("primary");
    const source = sourceDocument(group.actor);
    // An unlinked token copied into the chase can outlive its source scene token.
    const actor = asActor(source) ?? primary?.actor;
    if (!actor) continue;
    const chaseActor = primary?.actor ?? actor;
    const operator = operatorFor(group, scene, chaseActor);
    const crew = new Map([operator, ...vehicleCrew(chaseActor)]
      .filter(member => member && member.uuid !== actor.uuid && member.uuid !== chaseActor.uuid)
      .map(member => [member.uuid, member]));
    const roster = [["primary", actor], ...crew];
    for (const [seat, [role, member]] of roster.entries()) {
      const old = rosterTokens.get(role);
      const copied = role === "primary" && source?.documentName === "Token" && !source.actorLink;
      const sourceImage = role === "primary" ? concreteImage(source?.texture?.src) : "";
      const texture = sourceImage ? { texture: { src: sourceImage } } : {};
      const template = old ?? (copied ? source : await member.getTokenDocument(texture, { parent: scene }));
      const image = concreteImage(template.texture.src, sourceImage) || await resolveTokenImage(member, scene) || CONST.DEFAULT_TOKEN;
      const name = seat ? member.name : group.name;
      entries.push({ group, role, member, old, copied, template, image, name, source });
    }
  }
  const size = scene.grid.size;
  const columnWidth = Math.max(1, ...entries.map(entry => Math.ceil(entry.template.width)));
  const rows = new Map();
  for (const entry of entries) {
    entry.row = rows.get(entry.group.card) ?? 0;
    rows.set(entry.group.card, entry.row + Math.ceil(entry.template.height));
  }
  const blockHeight = Math.max(1, ...rows.values()) + 1;
  const columns = state.layout === "grid" ? 4 : state.cards.length;
  const rowBlocks = state.layout === "grid" ? 4 : 1;
  const gridless = scene.grid.type === CONST.GRID_TYPES.GRIDLESS;
  const sceneChanges = {};
  if (gridless) sceneChanges["grid.type"] = CONST.GRID_TYPES.SQUARE;
  const width = (columns * columnWidth + 2) * size;
  const height = (rowBlocks * blockHeight + 2) * size;
  if (scene.width < width) sceneChanges.width = width;
  if (scene.height < height) sceneChanges.height = height;
  if (Object.keys(sceneChanges).length) await scene.update(sceneChanges);
  const cardIndexes = new Map(state.cards.map((card, index) => [card.id, index]));
  for (const { group, role, member, old, copied, template, image, name, source, row } of entries) {
    const index = cardIndexes.get(group.card) ?? 0;
    const column = state.layout === "grid" ? index % 4 : index;
    const block = state.layout === "grid" ? Math.floor(index / 4) : 0;
    const point = { x: (1 + column * columnWidth) * size, y: (1 + block * blockHeight + row) * size };
    const placement = `${group.card}:${index}:${columnWidth}:${block}:${blockHeight}:${row}`;
    if (old) {
      stale.delete(old.id);
      const needsLevel = !scene.levels.has(old.level);
      const reposition = gridless || tokenInfo(old)?.placement !== placement;
      const repairImage = old.texture.src !== image;
      if (reposition || needsLevel || repairImage || old.name !== name) {
        changes.push({ _id: old.id, ...(reposition ? point : {}), name, ...(needsLevel ? { level } : {}),
          ...(repairImage ? { "texture.src": image } : {}),
          [`flags.${ID}.${TOKEN_FLAG}.placement`]: placement });
      }
    } else {
      const data = template.toObject();
      delete data._id;
      if (!copied) delete data.delta;
      creates.push({
        ...data, ...point, name, actorId: copied ? source.actorId : member.id,
        texture: { ...data.texture, src: image },
        actorLink: !copied, hidden: false, sight: { ...data.sight, enabled: false },
        disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
        level,
        flags: { ...data.flags, [ID]: { ...data.flags?.[ID], [TOKEN_FLAG]: { group: group.id, role, source: group.actor, placement } } }
      });
    }
  }
  if (stale.size) await scene.deleteEmbeddedDocuments("Token", [...stale], { sbsInternal: true });
  if (creates.length) await scene.createEmbeddedDocuments("Token", creates);
  if (changes.length) await scene.updateEmbeddedDocuments("Token", changes);
}

export function syncActingToken(scene, state) {
  if (!canvas.ready || canvas.scene?.id !== scene.id) return;
  const group = state.groups.find(entry => entry.id === state.active);
  const tokens = group ? canvas.tokens.placeables.filter(token => tokenInfo(token.document)?.group === group.id && token.actor?.isOwner) : [];
  if (tokens.some(token => token.controlled)) return;
  const primary = sceneToken(scene, group)?.object;
  const selected = tokens.find(token => token === primary) ?? tokens[0];
  if (selected) selected.control({ releaseOthers: true });
  else for (const token of canvas.tokens.controlled) if (tokenInfo(token.document)) token.release();
}
