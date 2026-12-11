// Milestone 6: auto-fights. A fight resolves instantly and costs HP and ink by enemy type.
// (Milestone 7 terrain card combat is NOT built — waiting on Playtest 1.)
import { CONFIG } from './config.js';

export function pickMonsterType() {
  const pool = CONFIG.monsterPool;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Mutates run.hp / run.ink. Returns a result record for the message log and run log.
export function autoFight(run, enemyType) {
  const e = CONFIG.autoFight.enemies[enemyType];
  const inkSpent = Math.min(run.ink, e.inkCost);
  const missingInk = e.inkCost - inkSpent;
  const hpLost = e.hpCost + missingInk * CONFIG.autoFight.hpPerMissingInk;
  run.ink -= inkSpent;
  run.hp = Math.max(0, run.hp - hpLost);
  return { enemy: enemyType, label: e.label, hpLost, inkSpent, missingInk, won: run.hp > 0 };
}
