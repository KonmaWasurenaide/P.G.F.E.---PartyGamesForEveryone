import { Component, DestroyRef, effect } from '@angular/core';
import { AudioService } from '../../core/audio.service';
import { CountdownService } from '../../core/countdown.service';
import { SocketService } from '../../core/socket.service';
import type {
  AnonymousAnswer,
  RevealedAnswer,
  WhoWroteThisHostState,
} from './state';

@Component({
  standalone: true,
  styleUrl: './who-wrote-this.css',
  template: `
    <section class="panel game-screen">
      <p class="eyebrow">A JÁTÉK FOLYAMATBAN</p>
      <h1>Ki írta ezt?</h1>
      @if (socket.error()) {
        <div class="notice error">{{ socket.error() }}</div>
      }

      @if (state; as current) {
        <p class="game-settings">{{ current.roundNumber }}. kör / {{ current.totalRounds }}</p>
        <h2 class="question">{{ current.question }}</h2>
        @if (current.phase !== 'revealing') {
          <p class="timer">Hátralévő idő: <strong>{{ remainingSeconds }}</strong> mp</p>
        }

        @switch (current.phase) {
          @case ('answering') {
            <p class="muted">
              Válaszok beküldve: {{ current.submittedCount }} / {{ current.playerCount }}
            </p>
            <p class="muted">A játékosok névtelenül válaszolnak a telefonjukon.</p>
          }
          @case ('guessing') {
            <p class="muted">
              Tippek beküldve: {{ current.submittedGuessCount }} / {{ current.totalGuessCount }}
            </p>
            <div class="answer-list">
              @for (answer of current.answers; track answer.id) {
                <article class="answer-card">{{ answer.text }}</article>
              }
            </div>
          }
          @case ('revealing') {
            <p class="muted">Kiderül, ki írta az egyes válaszokat.</p>
            <div class="answer-list">
              @for (answer of current.answers; track answer.id) {
                <article class="answer-card reveal-card">
                  <p>„{{ answer.text }}”</p>
                  <strong>{{ answer.playerName }}</strong>
                  @if (answer.correctGuessers.length > 0) {
                    <small>Jól tippelt: {{ answer.correctGuessers.join(', ') }}</small>
                  } @else {
                    <small>Még senki sem találta el.</small>
                  }
                </article>
              }
            </div>
            <p class="muted">A következő kör néhány másodperc múlva indul.</p>
          }
        }
      } @else {
        <p class="muted">A játékadatok betöltése…</p>
      }
    </section>
  `,
})
export class WhoWroteThisHostComponent {
  private timerKey = '';
  private lastTickSecond = -1;
  private previousPhase = '';
  private previousSubmittedCount = 0;

  constructor(
    readonly socket: SocketService,
    readonly countdown: CountdownService,
    private readonly audio: AudioService,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.countdown.stop());
    effect(() => {
      const current = this.state;
      if (!current) {
        return;
      }

      const key = `${current.roundNumber}:${current.phase}`;
      if (key !== this.timerKey) {
        this.timerKey = key;
        this.lastTickSecond = -1;
        if (current.totalDurationMs > 0) {
          this.countdown.start(current.remainingMs, current.totalDurationMs);
        } else {
          this.countdown.stop();
        }
      }

      const seconds = this.remainingSeconds;
      if (
        (current.phase === 'answering' || current.phase === 'guessing') &&
        seconds > 0 &&
        seconds <= 5 &&
        seconds !== this.lastTickSecond
      ) {
        this.lastTickSecond = seconds;
        this.audio.playEffect('tick');
      }
      if (current.phase === 'revealing' && this.previousPhase !== 'revealing') {
        this.audio.playEffect('reveal');
      }
      if (
        current.phase === 'answering' &&
        current.submittedCount > this.previousSubmittedCount
      ) {
        this.audio.playEffect('submit');
      }
      this.previousPhase = current.phase;
      this.previousSubmittedCount =
        current.phase === 'answering' ? current.submittedCount : 0;
    });
  }

  get state(): WhoWroteThisHostState | null {
    return parseHostState(this.socket.hostGameState());
  }

  get remainingSeconds(): number {
    return Math.max(0, Math.ceil(this.countdown.remainingMs() / 1000));
  }
}

function parseHostState(value: unknown): WhoWroteThisHostState | null {
  if (!isRecord(value) || !hasGameStateBase(value)) {
    return null;
  }
  if (
    value['phase'] === 'answering' &&
    isNumber(value['submittedCount']) &&
    isNumber(value['playerCount'])
  ) {
    return {
      ...getGameStateBase(value),
      phase: 'answering',
      submittedCount: value['submittedCount'],
      playerCount: value['playerCount'],
    };
  }
  if (
    value['phase'] === 'guessing' &&
    isNumber(value['submittedGuessCount']) &&
    isNumber(value['totalGuessCount'])
  ) {
    const answers = parseAnonymousAnswers(value['answers']);
    return answers
      ? {
          ...getGameStateBase(value),
          phase: 'guessing',
          answers,
          submittedGuessCount: value['submittedGuessCount'],
          totalGuessCount: value['totalGuessCount'],
        }
      : null;
  }
  if (value['phase'] === 'revealing') {
    const answers = parseRevealedAnswers(value['answers']);
    return answers
      ? { ...getGameStateBase(value), phase: 'revealing', answers }
      : null;
  }
  return null;
}

function parseAnonymousAnswers(value: unknown): ReadonlyArray<AnonymousAnswer> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const answers: AnonymousAnswer[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item['id'] !== 'string' || typeof item['text'] !== 'string') {
      return null;
    }
    answers.push({ id: item['id'], text: item['text'] });
  }
  return answers;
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
  WhoWroteThisHostState,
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
