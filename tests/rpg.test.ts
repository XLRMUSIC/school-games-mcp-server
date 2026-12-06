import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createRpgCharacter,
  rollDiceExpression,
  rollSkillCheck,
  startRpgCombat,
  actRpgCombat,
  updateRpgCharacter,
  renderRpgSheet,
} from "../src/games/rpg.js";

describe("Pocket D&D RPG", () => {
  it("creates hero with class stats and renders sheet", () => {
    const hero = createRpgCharacter({ name: "Альтаир", heroClass: "rogue" });
    assert.equal(hero.level, 1);
    assert.equal(hero.stats.dex, 16);
    assert.ok(hero.inventory.includes("Зелье лечения"));
    assert.ok(renderRpgSheet(hero).includes("Альтаир"));
  });

  it("parses dice expressions and performs DC checks", () => {
    const r = rollDiceExpression("2d6+3");
    assert.equal(r.rolls.length, 2);
    assert.equal(r.modifier, 3);
    assert.ok(r.total >= 5 && r.total <= 15);
    assert.throws(() => rollDiceExpression("invalid"), /Формат кубика/i);

    const hero = createRpgCharacter({ name: "Маг", heroClass: "mage" });
    const chk = rollSkillCheck(hero, { stat: "int", dc: 12 });
    assert.equal(chk.rolls.length, 1);
    assert.equal(typeof chk.passed, "boolean");
  });

  it("runs combat turns, potion healing, victory XP/level-up, and DM updates", () => {
    const hero = createRpgCharacter({ name: "Боец", heroClass: "warrior" });
    hero.hp = 15;
    startRpgCombat(hero, { preset: "goblin" });
    assert.equal(hero.combat.active, true);

    actRpgCombat(hero, "potion");
    assert.ok(hero.hp > 15);

    // Finish combat with guaranteed high-damage enemy HP test
    if (hero.combat.active && hero.combat.enemy) {
      hero.combat.enemy.hp = 1;
      hero.combat.enemy.ac = 1; // Guarantee hit on next attack unless nat 1
      for (let i = 0; i < 5 && hero.combat.active; i++) {
        actRpgCombat(hero, "attack");
      }
      assert.equal(hero.combat.active, false);
    }

    updateRpgCharacter(hero, {
      xpDelta: 150,
      goldDelta: 25,
      addItem: "Ключ от склепа",
      location: "Забытые катакомбы",
    });
    assert.ok(hero.level >= 2);
    assert.ok(hero.inventory.includes("Ключ от склепа"));
    assert.equal(hero.location, "Забытые катакомбы");
  });
});
