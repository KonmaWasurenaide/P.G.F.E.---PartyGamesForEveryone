import { randomInt, randomUUID } from 'node:crypto';
import type {
  GameResult,
  GameSettings,
  Player,
  SettingSchema,
} from '@partybox/shared/types';
import type { GameEngine, GameEngineHooks } from '../base-game.js';
import { WHO_WROTE_THIS_QUESTIONS } from './questions.js';

type GamePhase =
  | 'WRITING'
  | 'GUESSING_SINGLE'
  | 'REVEAL_SINGLE'
  | 'ROUND_SUMMARY'
  | 'COMPLETE';

interface Answer {
  id: string;
  playerId: string;
  text: string;
}

interface GuessVote {
  playerId: string;
  guessedPlayerId: string;
}

interface PublicPlayerOption {
  id: string;
  name: string;
  avatar: string;
}

interface RevealedVote extends GuessVote {
  playerName: string;
  playerAvatar: string;
  guessedPlayerName: string;
  isCorrect: boolean;
  pointsEarned: number;
}

interface RevealedAnswer {
  id: string;
  text: string;
  authorPlayerId: string;
  playerName: string;
  playerAvatar: string;
  votes: ReadonlyArray<RevealedVote>;
  correctGuessers: ReadonlyArray<string>;
  authorBonus: number;
}

interface Standing {
  playerId: string;
  playerName: string;
  avatar: string;
  score: number;
  roundScore: number;
  rank: number;
}

const WRITING_READY_DELAY_MS = 1_500;
const REVEAL_DURATION_MS = 6_000;
const MAX_ANSWER_LENGTH = 140;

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
    label: 'Írási idő (másodperc)',
    min: 5,
    max: 120,
    step: 1,
    default: 30,
  },
  {
    id: 'guessTimeSeconds',
    type: 'number',
    label: 'Tippelési idő válaszonként (másodperc)',
    min: 5,
    max: 60,
    step: 1,
    default: 15,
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
  private phase: GamePhase = 'COMPLETE';
  private draftsByPlayer = new Map<string, string>();
  private readyPlayerIds = new Set<string>();
  private answers: Answer[] = [];
  private currentAnswerIndex = 0;
  private guessesByPlayer = new Map<string, string>();
  private roundScores = new Map<string, number>();
  private currentReveal?: RevealedAnswer;
  private revealPointsByPlayer = new Map<string, number>();
  private summaryMessage?: string;
  private hooks?: GameEngineHooks;
  private timer?: ReturnType<typeof setTimeout>;
  private readyAdvanceTimer?: ReturnType<typeof setTimeout>;
  private deadlineAt = 0;
  private totalDurationMs = 0;
  private writingDurationMs = 30_000;
  private guessDurationMs = 15_000;

  init(
    players: ReadonlyArray<Player>,
    settings: GameSettings,
    hooks: GameEngineHooks,
  ): void {
    this.dispose();
    this.hooks = hooks;
    this.players = players.map((player) => ({ ...player, score: 0 }));
    this.playersById = new Map(this.players.map((player) => [player.id, player]));
    this.writingDurationMs = Number(settings['answerTimeSeconds'] ?? 30) * 1000;
    this.guessDurationMs = Number(settings['guessTimeSeconds'] ?? 15) * 1000;
    this.questions = shuffle(WHO_WROTE_THIS_QUESTIONS).slice(
      0,
      Number(settings['rounds'] ?? 3),
    );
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

    switch (action['type']) {
      case 'UPDATE_DRAFT':
        this.updateDraft(playerId, action['text']);
        return;
      case 'SUBMIT_ANSWER':
        this.submitAnswer(playerId, action['text']);
        return;
      case 'EDIT_ANSWER':
        this.editAnswer(playerId);
        return;
      case 'SUBMIT_GUESS':
        this.submitGuess(playerId, action['answerId'], action['guessedPlayerId']);
        return;
      default:
        throw new Error('Ebben a játékszakaszban ez a művelet nem végezhető el.');
    }
  }

  handleControlCommand(command: 'NEXT' | 'NEXT_ROUND'): void {
    if (command === 'NEXT' && this.phase === 'REVEAL_SINGLE') {
      this.advanceAnswer();
      return;
    }
    if (command === 'NEXT_ROUND' && this.phase === 'ROUND_SUMMARY') {
      this.beginNextRound();
      return;
    }
    throw new Error('Most nem végezhető el ez a továbblépés.');
  }

  getHostState(): unknown {
    const base = {
      roundNumber: this.roundIndex + 1,
      totalRounds: this.questions.length,
      question: this.currentQuestion,
      remainingMs: this.getRemainingMs(),
      totalDurationMs: this.totalDurationMs,
    };

    if (this.phase === 'WRITING') {
      return {
        ...base,
        phase: this.phase,
        submittedCount: this.readyPlayerIds.size,
        playerCount: this.players.length,
        players: this.players.map(({ id, name, avatar }) => ({
          id,
          name,
          avatar,
          isReady: this.readyPlayerIds.has(id),
        })),
      };
    }
    if (this.phase === 'GUESSING_SINGLE') {
      const answer = this.getCurrentAnswer();
      return {
        ...base,
        phase: this.phase,
        answer: { id: answer.id, text: answer.text },
        currentAnswerIndex: this.currentAnswerIndex + 1,
        totalAnswers: this.answers.length,
        submittedGuessCount: this.guessesByPlayer.size,
        totalGuessCount: this.getEligibleGuessCount(answer),
      };
    }
    if (this.phase === 'REVEAL_SINGLE' && this.currentReveal) {
      return {
        ...base,
        phase: this.phase,
        answer: this.currentReveal,
        currentAnswerIndex: this.currentAnswerIndex + 1,
        totalAnswers: this.answers.length,
        playerScore: this.playersById.get(this.currentReveal.authorPlayerId)?.score ?? 0,
      };
    }
    if (this.phase === 'ROUND_SUMMARY') {
      return {
        ...base,
        phase: this.phase,
        summaryMessage: this.summaryMessage,
        standings: this.getStandings(),
        canStartNextRound: this.roundIndex + 1 < this.questions.length,
      };
    }
    return { ...base, phase: this.phase };
  }

  getPlayerState(playerId: string): unknown {
    if (!this.playersById.has(playerId)) {
      throw new Error('A játékos nem tartozik ehhez a meccshez.');
    }
    const base = {
      roundNumber: this.roundIndex + 1,
      totalRounds: this.questions.length,
      remainingMs: this.getRemainingMs(),
      totalDurationMs: this.totalDurationMs,
      isVip: this.playersById.get(playerId)?.isVip ?? false,
    };

    if (this.phase === 'WRITING') {
      return {
        ...base,
        phase: this.phase,
        draft: this.draftsByPlayer.get(playerId) ?? '',
        isReady: this.readyPlayerIds.has(playerId),
      };
    }
    if (this.phase === 'GUESSING_SINGLE') {
      const answer = this.getCurrentAnswer();
      return {
        ...base,
        phase: this.phase,
        currentAnswer: { id: answer.id, text: answer.text },
        isOwnAnswer: answer.playerId === playerId,
        playerOptions: this.players
          .filter((player) => player.id !== playerId)
          .map(({ id, name, avatar }) => ({ id, name, avatar })),
        hasGuessed: this.guessesByPlayer.has(playerId),
        guessedPlayerId: this.guessesByPlayer.get(playerId),
        submittedGuessCount: this.guessesByPlayer.size,
        totalGuessCount: this.getEligibleGuessCount(answer),
      };
    }
    if (this.phase === 'REVEAL_SINGLE' && this.currentReveal) {
      return {
        ...base,
        phase: this.phase,
        answer: this.currentReveal,
        currentAnswerIndex: this.currentAnswerIndex + 1,
        totalAnswers: this.answers.length,
        playerScore: this.playersById.get(playerId)?.score ?? 0,
        playerPointsEarned: this.revealPointsByPlayer.get(playerId) ?? 0,
      };
    }
    if (this.phase === 'ROUND_SUMMARY') {
      const standings = this.getStandings();
      return {
        ...base,
        phase: this.phase,
        summaryMessage: this.summaryMessage,
        standings,
        playerStanding: standings.find((standing) => standing.playerId === playerId),
        canStartNextRound: this.roundIndex + 1 < this.questions.length,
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
    this.clearReadyAdvanceTimer();
  }

  private updateDraft(playerId: string, value: unknown): void {
    if (this.phase !== 'WRITING') {
      throw new Error('A piszkozat csak az írási szakaszban módosítható.');
    }
    if (this.readyPlayerIds.has(playerId)) {
      throw new Error('Beküldés után előbb válaszd a módosítást.');
    }
    this.draftsByPlayer.set(playerId, normalizeDraft(value));
    this.hooks?.onStateChanged();
  }

  private submitAnswer(playerId: string, value: unknown): void {
    if (this.phase !== 'WRITING') {
      throw new Error('A válaszbeküldés csak az írási szakaszban lehetséges.');
    }
    if (this.readyPlayerIds.has(playerId)) {
      throw new Error('A válaszod már be van küldve.');
    }
    const text = normalizeDraft(value);
    if (!text) {
      throw new Error('A válasz nem lehet üres.');
    }
    this.draftsByPlayer.set(playerId, text);
    this.readyPlayerIds.add(playerId);
    this.updateWritingProgress();
  }

  private editAnswer(playerId: string): void {
    if (this.phase !== 'WRITING' || !this.readyPlayerIds.has(playerId)) {
      throw new Error('Most nem módosítható beküldött válasz.');
    }
    this.readyPlayerIds.delete(playerId);
    this.clearReadyAdvanceTimer();
    this.hooks?.onStateChanged();
  }

  private updateWritingProgress(): void {
    if (this.allPlayersReady()) {
      this.scheduleReadyAdvance();
    }
    this.hooks?.onStateChanged();
  }

  private allPlayersReady(): boolean {
    return (
      this.players.length > 0 &&
      this.players.every(
        (player) =>
          this.readyPlayerIds.has(player.id) &&
          Boolean(this.draftsByPlayer.get(player.id)?.trim()),
      )
    );
  }

  private scheduleReadyAdvance(): void {
    if (this.readyAdvanceTimer) {
      return;
    }
    this.readyAdvanceTimer = setTimeout(() => {
      this.readyAdvanceTimer = undefined;
      if (this.phase === 'WRITING' && this.allPlayersReady()) {
        this.finishWriting();
      }
    }, WRITING_READY_DELAY_MS);
  }

  private finishWriting(): void {
    if (this.phase !== 'WRITING') {
      return;
    }
    this.clearTimer();
    this.clearReadyAdvanceTimer();
    this.answers = this.players
      .map((player) => ({
        id: randomUUID(),
        playerId: player.id,
        text: this.draftsByPlayer.get(player.id) ?? '',
      }))
      .filter((answer) => Boolean(answer.text));
    this.answers = shuffle(this.answers);
    this.currentAnswerIndex = 0;
    this.summaryMessage = undefined;

    if (this.answers.length <= 1) {
      this.beginRoundSummary('Nem érkezett elég válasz a tippeléshez; ezt a részt átugorjuk.');
      return;
    }
    this.beginGuessingSingle();
  }

  private beginGuessingSingle(): void {
    this.clearTimer();
    this.guessesByPlayer.clear();
    this.currentReveal = undefined;
    this.revealPointsByPlayer.clear();
    this.phase = 'GUESSING_SINGLE';
    const answer = this.getCurrentAnswer();
    this.setTimer(this.guessDurationMs, () => this.beginRevealSingle());
    if (this.getEligibleGuessCount(answer) === 0) {
      this.beginRevealSingle();
      return;
    }
    this.hooks?.onStateChanged();
  }

  private submitGuess(playerId: string, answerId: unknown, guessedPlayerId: unknown): void {
    if (this.phase !== 'GUESSING_SINGLE') {
      throw new Error('Tippelni csak az egyesével tippelési szakaszban lehet.');
    }
    const answer = this.getCurrentAnswer();
    if (answerId !== answer.id || typeof guessedPlayerId !== 'string') {
      throw new Error('A tipp adatai érvénytelenek.');
    }
    if (answer.playerId === playerId) {
      throw new Error('A saját válaszodra nem adhatsz tippet.');
    }
    if (!this.playersById.has(guessedPlayerId) || guessedPlayerId === playerId) {
      throw new Error('A kiválasztott játékos nem található.');
    }
    if (this.guessesByPlayer.has(playerId)) {
      throw new Error('Erre a válaszra már tippeltél.');
    }

    this.guessesByPlayer.set(playerId, guessedPlayerId);
    if (this.guessesByPlayer.size >= this.getEligibleGuessCount(answer)) {
      this.beginRevealSingle();
      return;
    }
    this.hooks?.onStateChanged();
  }

  private beginRevealSingle(): void {
    if (this.phase !== 'GUESSING_SINGLE') {
      return;
    }
    this.clearTimer();
    const answer = this.getCurrentAnswer();
    const votes: RevealedVote[] = [];
    this.revealPointsByPlayer.clear();

    for (const [playerId, guessedPlayerId] of this.guessesByPlayer) {
      const voter = this.playersById.get(playerId);
      const guessedPlayer = this.playersById.get(guessedPlayerId);
      if (!voter || !guessedPlayer) {
        continue;
      }
      const isCorrect = guessedPlayerId === answer.playerId;
      const pointsEarned = isCorrect ? 100 : 0;
      votes.push({
        playerId,
        guessedPlayerId,
        playerName: voter.name,
        playerAvatar: voter.avatar,
        guessedPlayerName: guessedPlayer.name,
        isCorrect,
        pointsEarned,
      });
      if (isCorrect) {
        voter.score += pointsEarned;
        this.addRoundScore(playerId, pointsEarned);
        this.revealPointsByPlayer.set(playerId, pointsEarned);
      }
    }

    const author = this.playersById.get(answer.playerId);
    if (!author) {
      throw new Error('A válasz szerzője nem található.');
    }
    const incorrectGuessCount = votes.filter((vote) => !vote.isCorrect).length;
    const authorBonus = incorrectGuessCount * 50;
    author.score += authorBonus;
    this.addRoundScore(author.id, authorBonus);
    this.revealPointsByPlayer.set(
      author.id,
      (this.revealPointsByPlayer.get(author.id) ?? 0) + authorBonus,
    );
    this.currentReveal = {
      id: answer.id,
      text: answer.text,
      authorPlayerId: author.id,
      playerName: author.name,
      playerAvatar: author.avatar,
      votes,
      correctGuessers: votes.filter((vote) => vote.isCorrect).map((vote) => vote.playerName),
      authorBonus,
    };
    this.phase = 'REVEAL_SINGLE';
    this.setTimer(REVEAL_DURATION_MS, () => this.advanceAnswer());
    this.hooks?.onStateChanged();
  }

  private advanceAnswer(): void {
    if (this.phase !== 'REVEAL_SINGLE') {
      return;
    }
    this.clearTimer();
    this.currentAnswerIndex += 1;
    if (this.currentAnswerIndex >= this.answers.length) {
      this.beginRoundSummary();
      return;
    }
    this.beginGuessingSingle();
  }

  private beginNextRound(): void {
    this.clearTimer();
    this.clearReadyAdvanceTimer();
    this.roundIndex += 1;
    if (this.roundIndex >= this.questions.length) {
      this.phase = 'COMPLETE';
      this.deadlineAt = 0;
      this.totalDurationMs = 0;
      this.hooks?.onGameEnded();
      return;
    }

    this.currentQuestion = this.questions[this.roundIndex];
    this.draftsByPlayer = new Map(this.players.map((player) => [player.id, '']));
    this.readyPlayerIds.clear();
    this.answers = [];
    this.currentAnswerIndex = 0;
    this.guessesByPlayer.clear();
    this.currentReveal = undefined;
    this.revealPointsByPlayer.clear();
    this.roundScores = new Map(this.players.map((player) => [player.id, 0]));
    this.summaryMessage = undefined;
    this.phase = 'WRITING';
    this.setTimer(this.writingDurationMs, () => this.finishWriting());
    this.hooks?.onStateChanged();
  }

  private beginRoundSummary(message?: string): void {
    this.clearTimer();
    this.clearReadyAdvanceTimer();
    this.phase = 'ROUND_SUMMARY';
    this.summaryMessage = message;
    this.hooks?.onStateChanged();
  }

  private getCurrentAnswer(): Answer {
    const answer = this.answers[this.currentAnswerIndex];
    if (!answer) {
      throw new Error('Nincs aktuális válasz.');
    }
    return answer;
  }

  private getEligibleGuessCount(answer: Answer): number {
    return this.players.filter((player) => player.id !== answer.playerId).length;
  }

  private getStandings(): ReadonlyArray<Standing> {
    return [...this.players]
      .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, 'hu'))
      .map((player, index) => ({
        playerId: player.id,
        playerName: player.name,
        avatar: player.avatar,
        score: player.score,
        roundScore: this.roundScores.get(player.id) ?? 0,
        rank: index + 1,
      }));
  }

  private addRoundScore(playerId: string, points: number): void {
    this.roundScores.set(
      playerId,
      (this.roundScores.get(playerId) ?? 0) + points,
    );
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
    this.deadlineAt = 0;
    this.totalDurationMs = 0;
  }

  private clearReadyAdvanceTimer(): void {
    if (this.readyAdvanceTimer) {
      clearTimeout(this.readyAdvanceTimer);
      this.readyAdvanceTimer = undefined;
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeDraft(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('A válasz szövege hiányzik.');
  }
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_ANSWER_LENGTH);
}

function shuffle<T>(values: ReadonlyArray<T>): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = randomInt(index + 1);
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}
