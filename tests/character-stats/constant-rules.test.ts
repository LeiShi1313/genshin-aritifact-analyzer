import assert from "node:assert/strict";
import test from "node:test";

import artifactSetEffects from "../../src/data/set2pcEffect.json";
import { hasReviewedArtifactSetConstants } from "../../src/utils/characterStats/internal/rules/constantRuleCoverage";
import {
  ARTIFACT_SET_CONSTANT_RULE_SOURCE,
  ARTIFACT_SET_CONSTANT_RULES,
  CHARACTER_CONSTANT_RULES,
  WEAPON_CONSTANT_RULES,
} from "../../src/utils/characterStats/internal/rules/constantRules";

const SHEET_EFFECT_BY_DESCRIPTION = {
  "Gain a 15% Geo DMG Bonus.": { stat: "geoDamageBonus", value: 0.15 },
  "CRIT Rate +12%": { stat: "critRate", value: 0.12 },
  "Cryo DMG Bonus +15%": { stat: "cryoDamageBonus", value: 0.15 },
  "Physical DMG +25%": { stat: "physicalDamageBonus", value: 0.25 },
  "ATK +18%.": { stat: "attackPercent", value: 0.18 },
  "Pyro DMG Bonus +15%": { stat: "pyroDamageBonus", value: 0.15 },
  "Dendro DMG Bonus +15%.": { stat: "dendroDamageBonus", value: 0.15 },
  "DEF +30%": { stat: "defensePercent", value: 0.3 },
  "Anemo DMG Bonus +15%": { stat: "anemoDamageBonus", value: 0.15 },
  "Energy Recharge +20%": { stat: "energyRecharge", value: 0.2 },
  "Increases Elemental Mastery by 80.": {
    stat: "elementalMastery",
    value: 80,
  },
  "Hydro DMG Bonus +15%": { stat: "hydroDamageBonus", value: 0.15 },
  "Character Healing Effectiveness +15%": {
    stat: "healingBonus",
    value: 0.15,
  },
  "Healing Bonus +15%.": { stat: "healingBonus", value: 0.15 },
  "Physical DMG is increased by 25%.": {
    stat: "physicalDamageBonus",
    value: 0.25,
  },
  "Increases Shield Strength by 35%.": {
    stat: "shieldStrength",
    value: 0.35,
  },
  "HP +20%": { stat: "hpPercent", value: 0.2 },
  "Electro DMG Bonus +15%": { stat: "electroDamageBonus", value: 0.15 },
  "Max HP increased by 1,000.": { stat: "hpFlat", value: 1000 },
  "DEF increased by 100.": { stat: "defenseFlat", value: 100 },
  "Energy Recharge +20%.": { stat: "energyRecharge", value: 0.2 },
} as const;

const NON_SHEET_EFFECT_DESCRIPTIONS = [
  "Increases Elemental Skill DMG by 20%.",
  "Pyro RES increased by 40%.",
  "Normal and Charged Attack DMG +15%",
  "Elemental Burst DMG +20%",
  "Electro RES increased by 40%.",
  "All Elemental RES increased by 20%.",
  "Increases incoming healing by 20%.",
  "When a nearby party member triggers a Nightsoul Burst, the equipping character regenerates 6 Elemental Energy.",
  "While the equipping character is in Nightsoul's Blessing and is on the field, their DMG dealt is increased by 15%.",
  "Plunging Attack DMG increased by 25%.",
] as const;

const weaponRule = (weaponKey: string) => {
  const rule = WEAPON_CONSTANT_RULES.find(
    (candidate) => candidate.weaponKey === weaponKey
  );
  assert.ok(rule, `missing constant rule for ${weaponKey}`);
  return rule;
};

const artifactSetRule = (setKey: string) => {
  const rule = ARTIFACT_SET_CONSTANT_RULES.find(
    (candidate) => candidate.setKey === setKey
  );
  assert.ok(rule, `missing constant rule for ${setKey}`);
  return rule;
};

test("the audited ruleset has one entry per supported character and weapon", () => {
  assert.equal(CHARACTER_CONSTANT_RULES.length, 4);
  assert.equal(
    CHARACTER_CONSTANT_RULES.flatMap((rule) => rule.effects).length,
    5
  );
  assert.equal(WEAPON_CONSTANT_RULES.length, 44);
  assert.equal(new Set(WEAPON_CONSTANT_RULES.map((rule) => rule.id)).size, 44);
  assert.equal(
    new Set(WEAPON_CONSTANT_RULES.map((rule) => rule.weaponKey)).size,
    44
  );
});

test("character constants preserve miao values while fixing Xingqiu's A4 eligibility", () => {
  const byCharacter = new Map(
    CHARACTER_CONSTANT_RULES.map((rule) => [rule.characterKey, rule])
  );

  assert.deepEqual(byCharacter.get("sangonomiya_kokomi"), {
    id: "character.sangonomiya_kokomi.flawless_strategy",
    characterKey: "sangonomiya_kokomi",
    minimumAscension: 0,
    effects: [
      { stat: "critRate", value: -1 },
      { stat: "healingBonus", value: 0.25 },
    ],
  });
  assert.deepEqual(byCharacter.get("xingqiu"), {
    id: "character.xingqiu.blades_amidst_raindrops",
    characterKey: "xingqiu",
    minimumAscension: 4,
    effects: [{ stat: "hydroDamageBonus", value: 0.2 }],
  });
  assert.deepEqual(byCharacter.get("lauma")?.effects, [
    { stat: "elementalMastery", value: 200 },
  ]);
  assert.deepEqual(byCharacter.get("nefer")?.effects, [
    { stat: "elementalMastery", value: 100 },
  ]);
});

test("weapon constants cover every audited modifier family", () => {
  const counts = new Map<string, number>();
  for (const effect of WEAPON_CONSTANT_RULES.flatMap((rule) => rule.effects)) {
    counts.set(effect.stat, (counts.get(effect.stat) ?? 0) + 1);
  }

  assert.deepEqual(Object.fromEntries([...counts.entries()].sort()), {
    allElementalDamageBonus: 5,
    attackPercent: 12,
    critDamage: 3,
    critRate: 4,
    defensePercent: 4,
    elementalMastery: 2,
    healingBonus: 2,
    energyRecharge: 1,
    hpPercent: 7,
    shieldStrength: 4,
  });
});

test("weapon refinement values are explicit R1-R5 ratio tuples", () => {
  for (const rule of WEAPON_CONSTANT_RULES) {
    for (const effect of rule.effects) {
      assert.equal(effect.valuesByRefinement.length, 5, rule.id);
      for (const value of effect.valuesByRefinement) {
        assert.equal(Number.isFinite(value), true, rule.id);
      }
    }
  }

  assert.deepEqual(weaponRule("staff_of_homa").effects, [
    {
      stat: "hpPercent",
      valuesByRefinement: [0.2, 0.25, 0.3, 0.35, 0.4],
    },
  ]);
  assert.deepEqual(weaponRule("lumidouce_elegy").effects, [
    {
      stat: "attackPercent",
      valuesByRefinement: [0.15, 0.1875, 0.225, 0.2625, 0.3],
    },
  ]);
  assert.deepEqual(weaponRule("nocturnes_curtain_call").effects, [
    {
      stat: "hpPercent",
      valuesByRefinement: [0.1, 0.12, 0.14, 0.16, 0.18],
    },
  ]);
  assert.deepEqual(weaponRule("starcallers_watch").effects, [
    {
      stat: "elementalMastery",
      valuesByRefinement: [100, 125, 150, 175, 200],
    },
  ]);
});

test("artifact set constants cover every always-active character-sheet bonus", () => {
  assert.equal(
    ARTIFACT_SET_CONSTANT_RULE_SOURCE,
    "game-data-catalog@7.3/artifact-set-two-piece"
  );
  assert.equal(ARTIFACT_SET_CONSTANT_RULES.length, 49);
  assert.equal(
    new Set(ARTIFACT_SET_CONSTANT_RULES.map((rule) => rule.id)).size,
    ARTIFACT_SET_CONSTANT_RULES.length
  );
  assert.equal(
    new Set(ARTIFACT_SET_CONSTANT_RULES.map((rule) => rule.setKey)).size,
    ARTIFACT_SET_CONSTANT_RULES.length
  );

  assert.deepEqual(artifactSetRule("emblem_of_severed_fate").effects, [
    { stat: "energyRecharge", value: 0.2 },
  ]);
  assert.deepEqual(artifactSetRule("gladiators_finale").effects, [
    { stat: "attackPercent", value: 0.18 },
  ]);
  assert.deepEqual(artifactSetRule("adventurer").effects, [
    { stat: "hpFlat", value: 1000 },
  ]);
  assert.deepEqual(artifactSetRule("lucky_dog").effects, [
    { stat: "defenseFlat", value: 100 },
  ]);
});

test("artifact set rules match every reviewed two-piece effect", () => {
  const reviewedEffects = Object.entries(artifactSetEffects)
    .map(
      ([description, keys]) =>
        [description, keys.filter(hasReviewedArtifactSetConstants)] as const
    )
    .filter(([, keys]) => keys.length > 0);
  assert.deepEqual(
    [
      ...Object.keys(SHEET_EFFECT_BY_DESCRIPTION),
      ...NON_SHEET_EFFECT_DESCRIPTIONS,
    ].sort(),
    reviewedEffects.map(([description]) => description).sort()
  );

  const expectedRules = Object.fromEntries(
    reviewedEffects.flatMap(([description, setKeys]) => {
      const effect =
        SHEET_EFFECT_BY_DESCRIPTION[
          description as keyof typeof SHEET_EFFECT_BY_DESCRIPTION
        ];
      return effect ? setKeys.map((setKey) => [setKey, [effect]] as const) : [];
    })
  );
  const actualRules = Object.fromEntries(
    ARTIFACT_SET_CONSTANT_RULES.map((rule) => [rule.setKey, rule.effects])
  );

  assert.deepEqual(actualRules, expectedRules);
});

test("constant rule data is platform-neutral JSON without executable callbacks", () => {
  const serialized = JSON.stringify({
    artifactSets: ARTIFACT_SET_CONSTANT_RULES,
    characters: CHARACTER_CONSTANT_RULES,
    weapons: WEAPON_CONSTANT_RULES,
  });
  const parsed = JSON.parse(serialized);

  assert.deepEqual(parsed.artifactSets, ARTIFACT_SET_CONSTANT_RULES);
  assert.deepEqual(parsed.characters, CHARACTER_CONSTANT_RULES);
  assert.deepEqual(parsed.weapons, WEAPON_CONSTANT_RULES);
  assert.equal(serialized.includes("function"), false);
});

test("7.1 weapon constants include only unconditional bonuses at every refinement", () => {
  assert.deepEqual(weaponRule("hymn_of_the_maelstrom").effects, [
    {
      stat: "healingBonus",
      valuesByRefinement: [0.04, 0.05, 0.06, 0.07, 0.08],
    },
  ]);
  assert.deepEqual(weaponRule("breezeborne_refrain").effects, [
    { stat: "energyRecharge", valuesByRefinement: [0.2, 0.25, 0.3, 0.35, 0.4] },
  ]);
  for (const key of [
    "beyond_the_chrysalis",
    "new_bough",
    "silver_light",
    "winters_heavy_heart",
  ]) {
    assert.equal(
      WEAPON_CONSTANT_RULES.some((rule) => rule.weaponKey === key),
      false
    );
  }
  for (const key of ["vesna", "vodyanitsa"]) {
    assert.equal(
      CHARACTER_CONSTANT_RULES.some((rule) => rule.characterKey === key),
      false
    );
  }
});

test("7.2 constants exclude beacon, shield, and reaction buffs", () => {
  assert.deepEqual(weaponRule("starsealed_edict").effects, [
    { stat: "critDamage", valuesByRefinement: [0.24, 0.3, 0.36, 0.42, 0.48] },
  ]);
  for (const key of ["mitya", "valeriy"]) {
    assert.equal(
      CHARACTER_CONSTANT_RULES.some((rule) => rule.characterKey === key),
      false
    );
  }
});
