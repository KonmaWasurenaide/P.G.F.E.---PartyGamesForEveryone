import { randomInt, randomUUID } from 'node:crypto';
import type {
  GameResult,
  GameSettings,
  Player,
  SettingSchema,
} from '@partybox/shared/types';
import type { GameEngine, GameEngineHooks } from '../base-game.js';
import { WHO_WROTE_THIS_QUESTIONS } from './questions.js';

type GamePhase = 'answering' | 'guessing' | 'revealing' | 'complete';

interface Answer {
  id: string;
  playerId: string;
  text: string;
}

interface AnonymousAnswer {
  id: string;
  text: string;
}

interface RevealedAnswer extends AnonymousAnswer {
  playerName: string;
  correctGuessers: ReadonlyArray<string>;
}

const settingsSchema: ReadonlyArray<SettingSchema> = [
  {
    id: 'rounds',
    type: 'number',
    label: 'Körök száma',
    min: 1,
    max: 20,
    step: 1,
    default: 3,
  },
  {
    id: 'answerTimeSeconds',
    type: 'number',
    label: 'Válasz- és tippadási idő (másodperc)',
    min: 5,
    max: 120,
    step: 1,
    default: 30,
  },
];

export class WhoWroteThisGame implements GameEngine {
  readonly id = 'who-wrote-this';
  readonly name = 'Ki írta ezt?';
  readonly description = 'Írj névtelen választ, majd találd ki, ki mit írt!';
  readonly minPlayers = 2;
  readonly maxPlayers = 12;
  readonly settingsSchema = settingsSchema;

  private players: Player[] = [];
  private playersById = new Map<string, Player>();
  private questions: ReadonlyArray<string> = [];
  private currentQuestion = '';
  private roundIndex = -1;
  private phase: GamePhase = 'complete';
  private answers: Answer[] = [];
  private guessesByPlayer = new Map<string, Map<string, string>>();
  private submittedPlayerIds = new Set<string>();
  private hooks?: GameEngineHooks;
  private timer?: ReturnType<typeof setTimeout>;
  private deadlineAt = 0;
  private totalDurationMs = 0;
  private answerTimeMs = 30_000;

  init(
    players: ReadonlyArray<Player>,
    settings: GameSettings,
    hooks: GameEngineHooks,
  ): void {
    this.dispose();
    this.hooks = hooks;
    this.players = players.map((player) => ({ ...player, score: 0 }));
    this.playersById = new Map(this.players.map((player) => [player.id, player]));

    const rounds = Number(settings['rounds'] ?? 3);
    this.answerTimeMs = Number(settings['answerTimeSeconds'] ?? 30) * 1000;
    this.questions = shuffle(WHO_WROTE_THIS_QUESTIONS).slice(0, rounds);
    this.roundIndex = -1;
    this.beginNextRound();
  }

  handleAction(playerId: string, action: unknown): void {
    if (!this.playersById.has(playerId)) {
      throw new Error('A játékos nem tartozik ehhez a meccshez.');
    }
    if (!isRecord(action) || typeof action['type'] !== 'string') {
      throw new Error('Érvénytelen játékművelet.');
    }

    if (this.phase === 'answering' && action['type'] === 'submit-answer') {
      this.submitAnswer(playerId, action['text']);
      return;
    }
    if (this.phase === 'guessing' && action['type'] === 'guess') {
      this.submitGuess(playerId, action['answerId'], action['guessedPlayerId']);
      return;
    }
    throw new Error('Ebben a játékszakaszban ez a művelet nem végezhető el.');
  }

  handleControlCommand(command: 'next-round'): void {
    if (command !== 'next-round' || this.phase !== 'revealing') {
      throw new Error('Most nem lehet továbblépni a következő körre.');
    }
    this.beginNextRound();
  }

  getHostState(): unknown {
    const roundNumber = this.roundIndex + 1;
    const base = {
      roundNumber,
      totalRounds: this.questions.length,
      question: this.currentQuestion,
      remainingMs: this.getRemainingMs(),
      totalDurationMs: this.totalDurationMs,
    };

    if (this.phase === 'answering') {
      return {
        ...base,
        phase: this.phase,
        submittedCount: this.submittedPlayerIds.size,
        playerCount: this.players.length,
      };
    }
    if (this.phase === 'guessing') {
      const totalGuesses = this.expectedGuessCount();
      return {
        ...base,
        phase: this.phase,
        answers: this.getAnonymousAnswers(),
        submittedGuessCount: this.submittedGuessCount(),
        totalGuessCount: totalGuesses,
      };
    }
    if (this.phase === 'revealing') {
      return {
        ...base,
        phase: this.phase,
        answers: this.getRevealedAnswers(),
      };
    }
    return { ...base, phase: this.phase };
  }

  getPlayerState(playerId: string): unknown {
    const base = {
      roundNumber: this.roundIndex + 1,
      totalRounds: this.questions.length,
      question: this.currentQuestion,
      remainingMs: this.getRemainingMs(),
      totalDurationMs: this.totalDurationMs,
    };

    if (this.phase === 'answering') {
      const hasSubmitted = this.submittedPlayerIds.has(playerId);
      return {
        ...base,
        phase: this.phase,
        hasSubmitted,
      };
    }
    if (this.phase === 'guessing') {
      const playerGuesses = this.guessesByPlayer.get(playerId) ?? new Map();
      const answers = this.answers
        .filter((answer) => answer.playerId !== playerId)
        .map((answer) => ({
          id: answer.id,
          text: answer.text,
          guessedPlayerId: playerGuesses.get(answer.id),
        }));
      return {
        ...base,
        phase: this.phase,
        answers,
        playerOptions: this.players
          .filter((player) => player.id !== playerId)
          .map(({ id, name, avatar }) => ({ id, name, avatar })),
        submittedGuessCount: answers.filter((answer) => answer.guessedPlayerId).length,
        totalGuessCount: answers.length,
      };
    }
    if (this.phase === 'revealing') {
      return {
        ...base,
        phase: this.phase,
        answers: this.getRevealedAnswers(),
        playerScore: this.playersById.get(playerId)?.score ?? 0,
      };
    }
    return { ...base, phase: this.phase };
  }

  getResults(): ReadonlyArray<GameResult> {
    return [...this.players]
      .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, 'hu'))
      .map((player, index) => ({
        playerId: player.id,
        playerName: player.name,
        score: player.score,
        rank: index + 1,
      }));
  }

  dispose(): void {
    this.clearTimer();
  }

  private submitAnswer(playerId: string, value: unknown): void {
    if (this.submittedPlayerIds.has(playerId)) {
      throw new Error('Erre a kérdésre már beküldted a válaszod.');
    }
    if (typeof value !== 'string') {
      throw new Error('A válasz szövege hiányzik.');
    }
    const text = value.replace(/\s+/g, ' ').trim();
    if (!text || text.length > 280) {
      throw new Error('A válasz 1–280 karakter hosszú lehet.');
    }

    this.answers.push({ id: randomUUID(), playerId, text });
    this.submittedPlayerIds.add(playerId);
    if (this.submittedPlayerIds.size === this.players.length) {
      this.beginGuessing();
    } else {
      this.hooks?.onStateChanged();
    }
  }

  private submitGuess(playerId: string, answerId: unknown, guessedPlayerId: unknown): void {
    if (typeof answerId !== 'string' || typeof guessedPlayerId !== 'string') {
      throw new Error('A tipp adatai hiányoznak.');
    }
    const answer = this.answers.find((item) => item.id === answerId);
    if (!answer) {
      throw new Error('Ez a válasz már nem tippelhető meg.');
    }
    if (answer.playerId === playerId) {
      throw new Error('A saját válaszodra nem adhatsz tippet.');
    }
    if (!this.playersById.has(guessedPlayerId)) {
      throw new Error('A kiválasztott játékos nem található.');
    }

    const playerGuesses = this.guessesByPlayer.get(playerId);
    if (!playerGuesses) {
      throw new Error('Ehhez a játékoshoz nem található tippelési állapot.');
    }
    if (playerGuesses.has(answerId)) {
      throw new Error('Erre a válaszra már tippeltél.');
    }

    playerGuesses.set(answerId, guessedPlayerId);
    if (guessedPlayerId === answer.playerId) {
      const player = this.playersById.get(playerId);
      if (player) {
        player.score += 100;
      }
    }
    if (this.areAllGuessesSubmitted()) {
      this.beginReveal();
    } else {
      this.hooks?.onStateChanged();
    }
  }

  private beginNextRound(): void {
    this.clearTimer();
    this.roundIndex += 1;
    if (this.roundIndex >= this.questions.length) {
      this.phase = 'complete';
      this.deadlineAt = 0;
      this.totalDurationMs = 0;
      this.hooks?.onGameEnded();
      return;
    }

    this.currentQuestion = this.questions[this.roundIndex];
    this.answers = [];
    this.submittedPlayerIds.clear();
    this.guessesByPlayer = new Map(this.players.map((player) => [player.id, new Map()]));
    this.phase = 'answering';
    this.setTimer(this.answerTimeMs, () => this.beginGuessing());
    this.hooks?.onStateChanged();
  }

  private beginGuessing(): void {
    if (this.phase !== 'answering') {
      return;
    }
    this.clearTimer();
    this.answers = shuffle(this.answers);
    this.phase = 'guessing';
    if (this.areAllGuessesSubmitted()) {
      this.beginReveal();
      return;
    }
    this.setTimer(this.answerTimeMs, () => this.beginReveal());
    this.hooks?.onStateChanged();
  }

  private beginReveal(): void {
    if (this.phase !== 'guessing') {
      return;
    }
    this.clearTimer();
    this.phase = 'revealing';
    this.setTimer(5_000, () => this.beginNextRound());
    this.hooks?.onStateChanged();
  }

  private areAllGuessesSubmitted(): boolean {
    return this.players.every((player) => {
      const eligibleAnswers = this.answers.filter((answer) => answer.playerId !== player.id);
      const guesses = this.guessesByPlayer.get(player.id);
      return eligibleAnswers.every((answer) => guesses?.has(answer.id));
    });
  }

  private expectedGuessCount(): number {
    return this.players.reduce(
      (total, player) => total + this.answers.filter((answer) => answer.playerId !== player.id).length,
      0,
    );
  }

  private submittedGuessCount(): number {
    return [...this.guessesByPlayer.values()].reduce((total, guesses) => total + guesses.size, 0);
  }

  private getAnonymousAnswers(): ReadonlyArray<AnonymousAnswer> {
    return this.answers.map(({ id, text }) => ({ id, text }));
  }

  private getRevealedAnswers(): ReadonlyArray<RevealedAnswer> {
    return this.answers.map((answer) => ({
      id: answer.id,
      text: answer.text,
      playerName: this.playersById.get(answer.playerId)?.name ?? 'Ismeretlen játékos',
      correctGuessers: this.players
        .filter((player) => this.guessesByPlayer.get(player.id)?.get(answer.id) === answer.playerId)
        .map((player) => player.name),
    }));
  }

  private setTimer(durationMs: number, callback: () => void): void {
    this.totalDurationMs = durationMs;
    this.deadlineAt = Date.now() + durationMs;
    this.timer = setTimeout(callback, durationMs);
  }

  private getRemainingMs(): number {
    return Math.max(0, this.deadlineAt - Date.now());
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function shuffle<T>(values: ReadonlyArray<T>): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = randomInt(index + 1);
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}
