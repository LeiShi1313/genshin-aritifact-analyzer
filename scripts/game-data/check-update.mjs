// Check the staged update using only the trusted base checkout and Node builtins.
// The publishing job never runs code or installs packages from the patch.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { renderVersion } from "../generate-version.mjs";
import { artifactSetKey, characterKey, weaponKey } from "./keys.mjs";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
const read = (path, ref = "") => git("show", `${ref}:${path}`);
const json = (path, ref) => JSON.parse(read(path, ref));

const allowed = [
  /^package(-lock)?\.json$/,
  /^scripts\/(characters|weapon|sets)$/,
  /^proto\/(character|weapon|set)\.proto$/,
  /^(src\/)?genshin\/(character|weapon|set)\.ts$/,
  /^public\/locales\/(de|en|es|fr|ja|ko|zh|zh-Hant)\/(characters|weapons|sets)\.json$/,
  /^src\/assets\/(characters|weapons|artifacts)\/[a-z0-9_]+\.png$/,
  /^src\/data\/(characters|weapons|sets|set2pcEffect|game-data-fallback\.generated)\.json$/,
  /^src\/data\/characterStats\/(manifest|characters|weapons|shards\/(characters|weapons)-\d\d)\.generated\.json$/,
  /^src\/data\/version\.ts$/,
];

const diff = git("diff", "--cached", "--raw", "-z", "--no-renames").split("\0");
for (let i = 0; i < diff.length - 1; i += 2) {
  const [change, path] = [diff[i], diff[i + 1]];
  const [, mode, , , status] = change.split(" ");
  assert.ok(
    mode === "100644" &&
      ["A", "M"].includes(status) &&
      allowed.some((pattern) => pattern.test(path)),
    `Unexpected game-data change: ${change} ${path}`
  );
}

// Limit automatic dependency changes to the two releases resolved before install.
// New transitive dependencies or lifecycle scripts need a separate review.
const pkg = json("package.json", "HEAD");
const lock = json("package-lock.json", "HEAD");
const next = json("package-lock.json");
for (const [name, expected] of [
  ["genshin-db", process.env.GENSHIN_DB_VERSION],
  ["genshin-data", process.env.GENSHIN_DATA_VERSION],
]) {
  const path = `node_modules/${name}`;
  const previous = lock.packages[path];
  const { version, resolved, integrity } = next.packages[path];
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(version, expected, `Unexpected ${name} version`);
  if (version === previous.version) continue;
  assert.ok(
    version.localeCompare(previous.version, "en", { numeric: true }) > 0,
    `Refusing to downgrade ${name}`
  );
  assert.equal(
    resolved,
    `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`
  );
  assert.equal(
    integrity,
    execFileSync("npm", ["view", `${name}@${version}`, "dist.integrity"], {
      encoding: "utf8",
    }).trim()
  );
  Object.assign(previous, { version, resolved, integrity });
  const range = name === "genshin-db" ? `^${version}` : version;
  pkg.devDependencies[name] = range;
  lock.packages[""].devDependencies[name] = range;
}
assert.deepEqual(json("package.json"), pkg, "Unexpected package.json changes");
assert.deepEqual(next, lock, "Unexpected package-lock.json changes");

// Saved builds and imports depend on the numeric IDs remaining append-only.
for (const [list, kind, keyFor] of [
  ["characters", "character", characterKey],
  ["weapon", "weapon", weaponKey],
  ["sets", "set", artifactSetKey],
]) {
  const names = read(`scripts/${list}`);
  const before = read(`scripts/${list}`, "HEAD");
  assert.ok(names.startsWith(before), `Reordered ${kind} IDs`);
  const proto = `proto/${kind}.proto`;
  const oldCount = before.trimEnd().split("\n").length;
  const extra = names
    .trimEnd()
    .split("\n")
    .slice(oldCount)
    .map((name, i) => {
      const key = keyFor(name).toUpperCase();
      assert.match(key, /^[A-Z][A-Z0-9_]*$/);
      return `    ${key} = ${oldCount + i + 1};\n`;
    });
  assert.equal(
    read(proto),
    read(proto, "HEAD").replace(/}\n$/, extra.join("") + "}\n"),
    `Unexpected ${kind} protocol change`
  );
}

const manifestPath = "src/data/characterStats/manifest.generated.json";
const manifest = json(manifestPath);
const fallback = json("src/data/game-data-fallback.generated.json");
const { gameVersion, sources } = manifest;
assert.match(gameVersion, /^\d+\.\d+$/);
assert.ok(
  gameVersion.localeCompare(json(manifestPath, "HEAD").gameVersion, "en", {
    numeric: true,
  }) >= 0,
  "Game version regressed"
);
assert.equal(gameVersion, fallback.gameVersion);
assert.equal(manifest.genshinDbVersion, process.env.GENSHIN_DB_VERSION);
assert.equal(sources[0].version, manifest.genshinDbVersion);
assert.deepEqual(sources.slice(1), fallback.sources);
assert.equal(
  sources.find((s) => s.id === "genshin-data").version,
  process.env.GENSHIN_DATA_VERSION
);
assert.equal(
  sources.find((s) => s.id === "enka-network").revision,
  process.env.ENKA_FALLBACK_REVISION
);
const versionFile = read("src/data/version.ts");
const declared = JSON.parse(
  versionFile.match(/GENSHIN_DATA_SOURCES = (\[[\s\S]*\]) as const;/)[1]
);
assert.deepEqual(declared, sources);
assert.equal(versionFile, renderVersion({ gameVersion, sources: declared }));
console.log(`Validated Genshin ${gameVersion} metadata and provider versions.`);
