import { z } from 'zod';
import {
  ACCOUNT_MESSAGES,
  EMAIL_PATTERN,
  USERNAME_PATTERN,
  checkNewPassword,
} from '../shared/accountRules.js';
import { COLLECTIBLE_DEFS, GAME_LIMITS, PUZZLE_DEFS } from '../shared/gameData.js';
import { EXITS, STORY_SCENES } from '../shared/storyRules.js';
import { ApiError } from './errors.js';
import { MAX_SEED } from './services/puzzleService.js';

const email = z.string(ACCOUNT_MESSAGES.email).trim().toLowerCase().max(254).regex(EMAIL_PATTERN, ACCOUNT_MESSAGES.email);

const username = z.string(ACCOUNT_MESSAGES.username).trim().regex(USERNAME_PATTERN, ACCOUNT_MESSAGES.username);
const newPassword = z
  .string(ACCOUNT_MESSAGES.password)
  .max(200, ACCOUNT_MESSAGES.passwordTooLong)
  .superRefine((value, ctx) => {
    const problem = checkNewPassword(value);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });
const role = z.enum(['player', 'admin'], 'Role must be player or admin.');

// PostgreSQL's integer column holds up to 2,147,483,647, so larger ids are rejected here, not by the database.
const MAX_ID = 2_147_483_647;

const idList = (max) => z.array(z.string().regex(/^[a-z0-9_]{1,40}$/i)).max(max);
const collectibleIds = z
  .array(z.enum(COLLECTIBLE_DEFS.map((c) => c.id)))
  .max(COLLECTIBLE_DEFS.length)
  .transform((ids) => [...new Set(ids)]);
const minutes = z.number().min(0).max(GAME_LIMITS.maxMinutes);
const battery = z.number().min(0).max(GAME_LIMITS.maxBattery);
const coordinate = z.number().min(-150).max(150);
const height = z.number().min(0).max(10); // the Library and Lecture Hall have a second floor

export const schemas = {
  register: z.object({ username, email, password: newPassword }),
  login: z.object({
    email,
    password: z.string('Please enter your password.').min(1, 'Please enter your password.').max(200),
  }),

  id: z.object({ id: z.coerce.number().int().positive().max(MAX_ID) }),
  puzzleId: z.object({ puzzleId: z.enum(PUZZLE_DEFS.map((p) => p.id), 'Unknown puzzle.') }),
  // A recorded game uses the seed stored with its run. Guests send theirs.
  puzzleAttempt: z
    .object({
      runId: z.number().int().positive().max(MAX_ID).nullish(),
      seed: z.number().int().min(0).max(MAX_SEED).nullish(),
      answer: z.union([
        z.string().max(40),
        z.array(z.object({ wire: z.string().max(20), socket: z.string().max(20) })).max(4),
      ]),
    })
    .refine((v) => v.runId != null || v.seed != null, 'This page is out of date. Refresh it and start a new game.'),

  // Unknown keys are dropped, so only these fields can ever be stored.
  savedState: z.object({
    minutesElapsed: minutes,
    battery,
    torchOn: z.boolean(),
    powerBankCollected: z.boolean(),
    hasKeycard: z.boolean(),
    voiceEventTriggered: z.boolean(),
    collectibles: collectibleIds,
    position: z.tuple([coordinate, height, coordinate]),
    checkpoint: z.tuple([coordinate, z.literal(0), coordinate]),
    triggeredSmsIds: idList(40),
    triggeredZoneIds: idList(40),
    triggeredPaIds: idList(40),
    discoveredClues: idList(40),
    usedChargerIds: idList(10).default([]),
  }),
  storyChoice: z
    .object({ sceneId: z.enum(Object.keys(STORY_SCENES), 'Unknown conversation.'), choiceId: z.string().max(20) })
    .refine((v) => STORY_SCENES[v.sceneId].includes(v.choiceId), 'Unknown choice.'),
  // The browser says how the player left; the server works out the ending.
  finishRun: z.object({
    exit: z.enum(EXITS, 'Unknown exit.'),
    escapeMinutes: minutes,
    batteryLeft: battery,
    collectibles: collectibleIds,
    finalChoice: z.enum(['submit', 'purge']).nullish(),
  }),

  // Admin panel: the same rules as registration, plus the role.
  createUser: z.object({ username, email, password: newPassword, role: role.default('player') }),
  updateUser: z
    .object({ username: username.optional(), email: email.optional(), role: role.optional(), isActive: z.boolean().optional() })
    .refine((v) => Object.values(v).some((value) => value !== undefined), 'Nothing to update.'),
};

/** Returns the cleaned value, or throws a 400 error with the first problem found. */
export function validate(schema, value) {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.path.join('.');
  const isOwnMessage = !/^Invalid|^Too |^Unrecognized/.test(issue.message);
  throw new ApiError(400, isOwnMessage || !field ? issue.message : `Invalid value for "${field}".`);
}
