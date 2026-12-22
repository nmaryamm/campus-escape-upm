import { Router } from 'express';
import { limiter } from '../middleware/security.js';
import { requireLogin } from '../middleware/session.js';
import { schemas, validate } from '../validation.js';

export function gameRoutes(game, config) {
  const router = Router();

  // Stops a script from trying all 256 keypad codes.
  const puzzleLimit = limiter({
    minutes: 5,
    limit: config.limits.puzzleAttempts,
    message: 'Too many attempts. Wait a few minutes and try again.',
  });

  // Open to guests
  router.get('/leaderboard', (_req, res) => res.json({ entries: game.getLeaderboard() }));
  router.post('/puzzles', (_req, res) => res.status(201).json({ puzzles: game.createGuestPuzzles() }));
  router.post('/puzzles/:puzzleId/attempts', puzzleLimit, (req, res) => {
    const { puzzleId } = validate(schemas.puzzleId, req.params);
    res.json(game.attemptPuzzle(req.user, puzzleId, validate(schemas.puzzleAttempt, req.body)));
  });

  // Signed-in players only
  router.get('/progress', requireLogin, (req, res) => res.json(game.getProgress(req.user.id)));

  router.post('/runs', requireLogin, (req, res) => {
    res.status(201).json(game.startRun(req.user.id));
  });
  router.put('/runs/:id/save', requireLogin, (req, res) => {
    const { id } = validate(schemas.id, req.params);
    game.writeSave(req.user.id, id, validate(schemas.savedState, req.body));
    res.status(204).end();
  });
  router.post('/runs/:id/choices', requireLogin, (req, res) => {
    const { id } = validate(schemas.id, req.params);
    res.json(game.recordChoice(req.user.id, id, validate(schemas.storyChoice, req.body)));
  });
  router.post('/runs/:id/finish', requireLogin, (req, res) => {
    const { id } = validate(schemas.id, req.params);
    res.json(game.finishRun(req.user.id, id, validate(schemas.finishRun, req.body)));
  });

  router.get('/save', requireLogin, (req, res) => res.json({ save: game.getSave(req.user.id) }));
  router.delete('/save', requireLogin, (req, res) => {
    game.deleteSave(req.user.id);
    res.status(204).end();
  });

  return router;
}
