import { createHash, randomInt } from 'node:crypto';

/**
 * Every game gets its own puzzles, worked out from one random number (the seed).
 * The same seed always gives the same puzzles, so a saved game can be continued.
 *
 * The browser receives only the clues. Answers are checked here and never sent.
 */
const WIRES = ['LIVE-A', 'AUX-B', 'HALL-C', 'EXIT-D'];
const CODE_LETTERS = 'BCDFGHJKLMNPRSTVWXYZ'; // no vowels, so it never spells a word by accident
export const MAX_SEED = 2 ** 32 - 1;

export const newPuzzleSeed = () => randomInt(1, MAX_SEED);

/** The clues a player can find in the game. */
export function createClues(seed) {
  const bytes = createHash('sha256').update(`campus-puzzles:${seed}`).digest();
  let used = 0;
  const pick = (max) => bytes.readUInt16BE(2 * used++) % max;
  const shuffle = (list) => {
    const items = [...list];
    for (let i = items.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };

  const labCode = Array.from({ length: 3 }, () => CODE_LETTERS[pick(CODE_LETTERS.length)]).join('');
  const lockNumber = String(1000 + pick(9000));
  const racks = [1 + pick(15), 1 + pick(15)];
  const wires = shuffle(WIRES);
  const terminals = shuffle(WIRES);
  // Four straight lines would not be much of a puzzle.
  if (terminals.every((id, i) => id === wires[i])) terminals.push(terminals.shift());
  return { labCode, lockNumber, racks, wires, terminals };
}

/** What the browser needs to show a game's puzzles. */
export const describePuzzles = (seed) => ({ seed, ...createClues(seed) });

const normalise = (answer) => String(answer).toUpperCase().replace(/\s+/g, '');
const toBits = (number) => number.toString(2).padStart(4, '0');

const PUZZLES = {
  lab_pc: {
    check: (answer, { labCode, lockNumber }) =>
      typeof answer === 'string' && normalise(answer) === labCode + lockNumber,
    right: 'Override accepted. Lab exit door unlocked!',
    wrong: 'Incorrect password. Examine the whiteboard clues inside the lab.',
  },
  fuse_box: {
    check: (answer) =>
      Array.isArray(answer) &&
      new Set(answer.map((p) => p.wire)).size === WIRES.length &&
      answer.every((p) => WIRES.includes(p.wire) && p.wire === p.socket),
    right: 'Breaker grid online! Campus lights restored.',
    wrong: 'Short circuit! Connect each wire to its matching terminal.',
  },
  server_keypad: {
    // For example, racks 10 and 5 -> 1010 and 0101
    check: (answer, { racks }) => typeof answer === 'string' && normalise(answer) === racks.map(toBits).join(''),
    right: 'Binary key accepted. Server Room door unsealed.',
    wrong: 'Invalid 8-bit sequence. Check the two decimal rack counters.',
  },
};

export function checkPuzzle(puzzleId, answer, seed) {
  const puzzle = PUZZLES[puzzleId];
  const correct = puzzle.check(answer, createClues(seed));
  return { correct, message: correct ? puzzle.right : puzzle.wrong };
}
