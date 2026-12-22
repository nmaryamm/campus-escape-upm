/**
 * How conversations change the story. Used by BOTH the browser and the server,
 * so the ending a player sees is always the ending the server records.
 */

/** Every conversation, and the choices that can end it. */
export const STORY_SCENES = {
  aina_call: ['meet_fence', 'research', 'alone'],
  pak_mat: ['truth', 'ask_1998', 'lie'],
  daniel_terminal: ['promise', 'refuse', 'forgive'],
};

/** The puzzle that must be solved before each conversation can happen. */
export const SCENE_PUZZLE = {
  aina_call: 'lab_pc',
  pak_mat: 'lab_pc',
  daniel_terminal: 'server_keypad',
};

export const EXITS = ['main_gate', 'back_fence', 'clock_tower', 'lockdown'];

export const AINA_STOPS_CALLING = 150; // 2:30 AM
export const AINA_ARRIVES = 180; // 3:00 AM

/** Some choices only appear after the player has learned something. */
export function isChoiceUnlocked(choiceId, choices, hasStudentId) {
  if (choiceId === 'ask_1998') return hasStudentId || choices.aina_call === 'research';
  if (choiceId === 'forgive') return choices.pak_mat === 'ask_1998';
  return true;
}

export const isPakMatFriendly = (choices) => ['truth', 'ask_1998'].includes(choices.pak_mat);
export const isDanielCalm = (choices) => ['promise', 'forgive'].includes(choices.daniel_terminal);
export const isAinaWaiting = (choices, minutes) =>
  choices.aina_call === 'meet_fence' && minutes >= AINA_ARRIVES;

/** Decides the ending from the way out, the choices made and the time. */
export function decideEnding(exit, choices, minutes) {
  if (exit === 'lockdown') return 'locked_in';
  if (exit === 'clock_tower') return 'the_lost_batch';

  // Leaving campus before finishing Daniel's project breaks the promise.
  if (choices.daniel_terminal === 'promise') return 'who_was_that';
  if (choices.daniel_terminal === 'forgive') return 'morning_light';

  if (exit === 'main_gate') return 'morning_light';
  return isAinaWaiting(choices, minutes) ? 'morning_light' : 'who_was_that';
}
