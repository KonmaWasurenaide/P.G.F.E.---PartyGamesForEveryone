import { Component, DestroyRef, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CountdownService } from '../../core/countdown.service';
import { SocketService } from '../../core/socket.service';
import type {
  PlayerOption,
  RevealedAnswer,
  WhoWroteThisPlayerState,
} from './state';

@Component({
  standalone: true,
  imports: [FormsModule],
  styleUrl: './who-wrote-this.css',
  template: `
    <section class="panel player-game">
      <p class="eyebrow">KI ÍRTA EZT?</p>
      @if (state; as current) {
        <p class="game-settings">{{ current.roundNumber }}. kör / {{ current.totalRounds }}</p>
        <h1>{{ current.question }}</h1>
        @if (current.phase !== 'revealing') {
          <p class="timer">Hátralévő idő: <strong>{{ remainingSeconds }}</strong> mp</p>
        }
        @if (socket.error()) {
          <div class="notice error">{{ socket.error() }}</div>
        }

        @switch (current.phase) {
          @case ('answering') {
            @if (current.hasSubmitted) {
              <div class="notice success waiting-message">
                Beküldve! Várakozás a többiekre...
              </div>
            } @else {
              <form class="answer-form" (ngSubmit)="submitAnswer()">
                <label class="field">
                  <span>Írd le a válaszod névtelenül</span>
                  <textarea name="answer" required maxlength="280" rows="4"
                    [(ngModel)]="answerText"></textarea>
                </label>
                <button class="button primary full-width" type="submit"
                  [disabled]="sendingAnswer || !answerText.trim()">
                  Válasz beküldése
                </button>
              </form>
            }
          }
          @case ('guessing') {
            @if (current.totalGuessCount === 0) {
              <div class="notice success waiting-message">
                Nincs tippelhető válasz. Várakozás a következő körre...
              </div>
            } @else if (current.submittedGuessCount === current.totalGuessCount) {
              <div class="notice success waiting-message">
                Beküldve! Várakozás a többiekre...
              </div>
            } @else {
              <p class="muted">Párosítsd a válaszokat a játékosokkal!</p>
              <div class="answer-list">
                @for (answer of current.answers; track answer.id) {
                  <article class="answer-card">
                    <p>{{ answer.text }}</p>
                    @if (answer.guessedPlayerId) {
                      <div class="notice success">
                        Tipp beküldve: {{ getPlayerName(current.playerOptions, answer.guessedPlayerId) }}
                      </div>
                    } @else {
                      <label class="field">
                        <span>Ki írta?</span>
                        <select [name]="'guess-' + answer.id"
                          [(ngModel)]="selectedPlayerIds[answer.id]">
                          <option value="">Válassz játékost</option>
                          @for (player of current.playerOptions; track player.id) {
                            <option [value]="player.id">{{ player.avatar }} {{ player.name }}</option>
                          }
                        </select>
                      </label>
                      <button class="button secondary full-width" type="button"
                        [disabled]="!selectedPlayerIds[answer.id] || sendingAnswerIds.has(answer.id)"
                        (click)="submitGuess(answer.id)">
                        Tipp beküldése
                      </button>
                    }
                  </article>
                }
              </div>
            }
          }
          @case ('revealing') {
            <div class="notice success">Ebben a körben {{ current.playerScore }} pontod van.</div>
            <div class="answer-list">
              @for (answer of current.answers; track answer.id) {
                <article class="answer-card reveal-card">
                  <p>„{{ answer.text }}”</p>
                  <strong>{{ answer.playerName }}</strong>
                  @if (answer.correctGuessers.length > 0) {
                    <small>Jól tippelt: {{ answer.correctGuessers.join(', ') }}</small>
                  }
                </article>
              }
            </div>
            <p class="muted">A következő kör hamarosan indul.</p>
          }
        }
      } @else {
        <p class="muted">A játékadatok betöltése…</p>
      }
    </section>
  `,
})
export class WhoWroteThisPlayerComponent {
  answerText = '';
  selectedPlayerIds: Record<string, string> = {};
  sendingAnswer = false;
  sendingAnswerIds = new Set<string>();
  private lastRoundNumber = 0;
  private timerKey = '';

  constructor(
    readonly socket: SocketService,
    readonly countdown: CountdownService,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.countdown.stop());
    effect(() => {
      const state = this.state;
      const error = this.socket.error();
      if (state) {
        const key = `${state.roundNumber}:${state.phase}`;
        if (key !== this.timerKey) {
          this.timerKey = key;
          if (state.totalDurationMs > 0) {
            this.countdown.start(state.remainingMs, state.totalDurationMs);
          } else {
            this.countdown.stop();
          }
        }
      }
      if (state && state.roundNumber !== this.lastRoundNumber) {
        this.lastRoundNumber = state.roundNumber;
        this.sendingAnswer = false;
        this.sendingAnswerIds.clear();
      }
      if (state?.phase === 'answering' && state.hasSubmitted) {
        this.sendingAnswer = false;
      }
      if (state?.phase === 'guessing') {
        this.sendingAnswer = false;
        for (const answerId of this.sendingAnswerIds) {
          if (state.answers.some((answer) => answer.id === answerId && answer.guessedPlayerId)) {
            this.sendingAnswerIds.delete(answerId);
          }
        }
      }
      if (state?.phase === 'revealing' || error) {
        this.sendingAnswer = false;
        this.sendingAnswerIds.clear();
      }
    });
  }

  get state(): WhoWroteThisPlayerState | null {
    return parsePlayerState(this.socket.playerGameState());
  }

  get remainingSeconds(): number {
    return Math.max(0, Math.ceil(this.countdown.remainingMs() / 1000));
  }

  submitAnswer(): void {
    if (this.sendingAnswer || !this.answerText.trim()) {
      return;
    }
    this.sendingAnswer = true;
    this.socket.clearError();
    this.socket.submitAction({ type: 'submit-answer', text: this.answerText });
  }

  submitGuess(answerId: string): void {
    const guessedPlayerId = this.selectedPlayerIds[answerId];
    if (!guessedPlayerId || this.sendingAnswerIds.has(answerId)) {
      return;
    }
    this.sendingAnswerIds.add(answerId);
    this.socket.clearError();
    this.socket.submitAction({ type: 'guess', answerId, guessedPlayerId });
  }

  getPlayerName(players: ReadonlyArray<PlayerOption>, playerId: string): string {
    return players.find((player) => player.id === playerId)?.name ?? 'Játékos';
  }

}

function parsePlayerState(value: unknown): WhoWroteThisPlayerState | null {
  if (!isRecord(value) || !hasGameStateBase(value)) {
    return null;
  }
  if (value['phase'] === 'answering' && typeof value['hasSubmitted'] === 'boolean') {
    return {
      ...getGameStateBase(value),
      phase: 'answering',
      hasSubmitted: value['hasSubmitted'],
    };
  }
  if (
    value['phase'] === 'guessing' &&
    isNumber(value['submittedGuessCount']) &&
    isNumber(value['totalGuessCount'])
  ) {
    const answers = parseGuessAnswers(value['answers']);
    const playerOptions = parsePlayerOptions(value['playerOptions']);
    return answers && playerOptions
      ? {
          ...getGameStateBase(value),
          phase: 'guessing',
          answers,
          playerOptions,
          submittedGuessCount: value['submittedGuessCount'],
          totalGuessCount: value['totalGuessCount'],
        }
      : null;
  }
  if (value['phase'] === 'revealing' && isNumber(value['playerScore'])) {
    const answers = parseRevealedAnswers(value['answers']);
    return answers
      ? {
          ...getGameStateBase(value),
          phase: 'revealing',
          answers,
          playerScore: value['playerScore'],
        }
      : null;
  }
  return null;
}

function parseGuessAnswers(
  value: unknown,
): ReadonlyArray<{ id: string; text: string; guessedPlayerId?: string }> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const answers: Array<{ id: string; text: string; guessedPlayerId?: string }> = [];
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item['id'] !== 'string' ||
      typeof item['text'] !== 'string' ||
      (item['guessedPlayerId'] !== undefined && typeof item['guessedPlayerId'] !== 'string')
    ) {
      return null;
    }
    answers.push({
      id: item['id'],
      text: item['text'],
      guessedPlayerId: item['guessedPlayerId'],
    });
  }
  return answers;
}

function parsePlayerOptions(value: unknown): ReadonlyArray<PlayerOption> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const players: PlayerOption[] = [];
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item['id'] !== 'string' ||
      typeof item['name'] !== 'string' ||
      typeof item['avatar'] !== 'string'
    ) {
      return null;
    }
    players.push({ id: item['id'], name: item['name'], avatar: item['avatar'] });
  }
  return players;
}

function parseRevealedAnswers(value: unknown): ReadonlyArray<RevealedAnswer> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const answers: RevealedAnswer[] = [];
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item['id'] !== 'string' ||
      typeof item['text'] !== 'string' ||
      typeof item['playerName'] !== 'string' ||
      !Array.isArray(item['correctGuessers']) ||
      !item['correctGuessers'].every((name) => typeof name === 'string')
    ) {
      return null;
    }
    answers.push({
      id: item['id'],
      text: item['text'],
      playerName: item['playerName'],
      correctGuessers: item['correctGuessers'],
    });
  }
  return answers;
}

function hasGameStateBase(
  value: Record<string, unknown>,
): value is Record<string, unknown> & {
  roundNumber: number;
  totalRounds: number;
  question: string;
  remainingMs: number;
  totalDurationMs: number;
} {
  return (
    isNumber(value['roundNumber']) &&
    isNumber(value['totalRounds']) &&
    typeof value['question'] === 'string' &&
    isNumber(value['remainingMs']) &&
    isNumber(value['totalDurationMs'])
  );
}

function getGameStateBase(value: {
  roundNumber: number;
  totalRounds: number;
  question: string;
  remainingMs: number;
  totalDurationMs: number;
}): Pick<
  WhoWroteThisPlayerState,
  'roundNumber' | 'totalRounds' | 'question' | 'remainingMs' | 'totalDurationMs'
> {
  return {
    roundNumber: value.roundNumber,
    totalRounds: value.totalRounds,
    question: value.question,
    remainingMs: value.remainingMs,
    totalDurationMs: value.totalDurationMs,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
