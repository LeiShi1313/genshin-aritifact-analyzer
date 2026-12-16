// Capture only a reviewed live release delta. Normal builds replay the checked-in
// data, even after Nanoka removes an older version from its rolling archive.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const fetchJson = async (path) => {
  const response = await fetch(`https://static.nanoka.cc/${path}.json`, {
    headers: { "user-agent": "genshin-artifact-builds-data-generator" },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Nanoka ${path}: HTTP ${response.status}`);
  return response.json();
};

const phaseLevels = [1, 20, 40, 50, 60, 70, 80, 90];
const checkpoints = (valuesAt) =>
  phaseLevels.slice(1).flatMap((end, phase) =>
    [phaseLevels[phase], end].map((level) => [
      level,
      phase,
      ...valuesAt(level, phase).map((value) => {
        if (!Number.isFinite(value)) throw new Error("Incomplete Nanoka stats");
        return Number(value.toFixed(6));
      }),
    ])
  );

export async function snapshotNanoka(previous, target, get = fetchJson) {
  const { gi } = await get("manifest");
  if (
    ![previous, target].every(
      (v) => /^\d+\.\d+$/.test(v) && gi.available.includes(v)
    ) ||
    target !== gi.live ||
    previous.localeCompare(target, "en", { numeric: true }) >= 0
  ) {
    throw new Error(
      "Expected an available prior release and the live Nanoka version"
    );
  }
  const added = async (kind) => {
    const [prior, current] = await Promise.all(
      [previous, target].map((v) => get(`gi/${v}/${kind}`))
    );
    if (!Object.keys(prior).length || !Object.keys(current).length) {
      throw new Error(`Missing Nanoka ${kind} catalog`);
    }
    return Object.entries(current).filter(([id]) => !Object.hasOwn(prior, id));
  };
  const result = {
    gameVersion: target,
    characters: [],
    weapons: [],
    artifactSets: [],
  };
  for (const [id, entry] of await added("character")) {
    const d = await get(`gi/${target}/en/character/${id}`);
    if (d.name !== entry.en || !/^\d+$/.test(id) || d.name === "Traveler") {
      throw new Error(`Ambiguous Nanoka character ${id}`);
    }
    const m = d.stats_modifier;
    result.characters.push({
      gameId: Number(id),
      name: d.name,
      checkpoints: checkpoints((level, phase) => {
        const p = phase ? m.ascension[phase - 1] : null;
        return [
          d.base_hp * m.hp[level] + (phase ? p.fight_prop_base_hp : 0),
          d.base_atk * m.atk[level] + (phase ? p.fight_prop_base_attack : 0),
          d.base_def * m.def[level] + (phase ? p.fight_prop_base_defense : 0),
        ];
      }),
    });
  }
  for (const [id, entry] of await added("weapon")) {
    const d = await get(`gi/${target}/en/weapon/${id}`);
    if (d.name !== entry.en)
      throw new Error(`Inconsistent Nanoka weapon ${id}`);
    const { atk, ...rest } = d.stats_modifier;
    const secondary = rest[entry.sub.toLowerCase()];
    result.weapons.push({
      gameId: Number(id),
      name: d.name,
      checkpoints: checkpoints((level, phase) => [
        atk.base * atk.levels[level] +
          (phase ? d.ascension[phase].fight_prop_base_attack : 0),
        secondary.base * secondary.levels[level],
      ]),
    });
  }
  for (const [id, entry] of await added("artifact")) {
    const [two, four] = Object.values(entry.set);
    result.artifactSets.push({
      gameId: Number(id),
      name: two.name.en,
      twoPiece: two.desc.en,
      fourPiece: four.desc.en.replaceAll("\\n", "\n"),
    });
  }
  return result;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const snapshot = await snapshotNanoka(process.argv[2], process.argv[3]);
  console.log(
    "Review these IDs against the official release before committing:"
  );
  for (const entries of [
    snapshot.characters,
    snapshot.weapons,
    snapshot.artifactSets,
  ]) {
    console.log(entries.map(({ gameId, name }) => [gameId, name]));
  }
  writeFileSync(
    new URL("./nanoka-release.json", import.meta.url),
    JSON.stringify(snapshot) + "\n"
  );
}
