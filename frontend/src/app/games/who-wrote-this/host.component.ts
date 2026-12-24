import { Component, DestroyRef, effect } from '@angular/core';
import { AudioService } from '../../core/audio.service';
import { CountdownService } from '../../core/countdown.service';
import { SocketService } from '../../core/socket.service';
import { parseHostState, type WhoWroteThisHostState } from './state';

@Component({
  standalone: true,
  styleUrl: './who-wrote-this.css',
  template: `
    <section class="panel game-screen wwt-host">
      <p class="eyebrow">A JÁTÉK FOLYAMATBAN</p>
      <h1>Ki írta ezt?</h1>
      @if (state; as current) {
        <p class="game-settings">
          {{ current.roundNumber }}. kör / {{ current.totalRounds }}
        </p>
        <h2 class="question">{{ current.question }}</h2>
        @if (current.totalDurationMs > 0) {
          <div class="countdown-block">
            <p class="timer">Hátralévő idő: <strong>{{ remainingSeconds }}</strong> mp</p>
            <div class="countdown-track" role="progressbar"
              [attr.aria-valuenow]="remainingSeconds"
              [attr.aria-valuemax]="Math.ceil(current.totalDurationMs / 1000)">
              <span [style.width.%]="countdown.progress() * 100"></span>
            </div>
          </div>
        }

        @switch (current.phase) {
          @case ('WRITING') {
            <p class="muted">
              Beküldve: {{ current.submittedCount }} / {{ current.playerCount }}
            </p>
            <div class="writing-player-list">
              @for (player of current.players; track player.id) {
                <div class="writing-player" [class.ready]="player.isReady">
                  <span class="player-avatar">{{ player.avatar }}</span>
                  <span>{{ player.name }}</span>
                  <span class="ready-indicator" [attr.aria-label]="player.isReady ? 'Kész' : 'Ír'">
                    {{ player.isReady ? '✓' : '…' }}
                  </span>
                </div>
              }
            </div>
            <p class="muted">A játékosok a telefonjukon írják be a válaszaikat.</p>
          }
          @case ('GUESSING_SINGLE') {
            <p class="answer-position">
              {{ current.currentAnswerIndex }} / {{ current.totalAnswers }} válasz
            </p>
            <article class="answer-card answer-card-large">
              <p>„{{ current.answer.text }}”</p>
            </article>
            <p class="muted">
              Tippek: {{ current.submittedGuessCount }} / {{ current.totalGuessCount }}
            </p>
            <p class="muted">Ki írta ezt? Szavazzatok a telefonotokon!</p>
          }
          @case ('REVEAL_SINGLE') {
            <p class="answer-position">
              {{ current.currentAnswerIndex }} / {{ current.totalAnswers }} válasz
            </p>
            <article class="answer-card answer-card-large reveal-card">
              <p>„{{ current.answer.text }}”</p>
              <h2>{{ current.answer.playerAvatar }} {{ current.answer.playerName }}</h2>
              @if (current.answer.authorBonus > 0) {
                <p class="points-earned">Álcázásért +{{ current.answer.authorBonus }} pont</p>
              }
            </article>
            <div class="vote-reveal-list">
              @for (vote of current.answer.votes; track vote.playerId) {
                <div class="vote-reveal-row" [class.correct-vote]="vote.isCorrect">
                  <span>{{ vote.playerAvatar }} {{ vote.playerName }}</span>
                  <span>{{ vote.isCorrect ? '✓' : '✗' }}</span>
                  <span>{{ vote.guessedPlayerName }}</span>
                  <strong>{{ vote.pointsEarned > 0 ? '+' + vote.pointsEarned : '0' }}</strong>
                </div>
              } @empty {
                <p class="muted">Erre a válaszra senki sem szavazott.</p>
              }
            </div>
            <button class="button secondary" type="button" [disabled]="controlBusy"
              (click)="sendControl('NEXT')">
              Következő válasz
            </button>
          }
          @case ('ROUND_SUMMARY') {
            @if (current.summaryMessage) {
              <p class="notice success">{{ current.summaryMessage }}</p>
            }
            <h2>Kör végi eredmény</h2>
            <ol class="round-standings">
              @for (standing of current.standings; track standing.playerId) {
                <li class="standing-row">
                  <span class="result-rank">{{ standing.rank }}.</span>
                  <span class="standing-avatar">{{ standing.avatar }}</span>
                  <span class="standing-name">{{ standing.playerName }}</span>
                  <span class="standing-round-score">
                    {{ standing.roundScore > 0 ? '+' : '' }}{{ standing.roundScore }}
                  </span>
                  <strong>{{ standing.score }} pont</strong>
                </li>
              }
            </ol>
            <p class="muted">A következő kört a házigazda vagy a VIP indítja.</p>
            <button class="button primary full-width" type="button" [disabled]="controlBusy"
              (click)="sendControl('NEXT_ROUND')">
              {{ current.canStartNextRound ? 'Következő kör' : 'Végeredmény mutatása' }}
            </button>
          }
        }
      } @else {
        <p class="muted">A játékadatok betöltése…</p>
      }
      @if (socket.error()) {
        <div class="notice error">{{ socket.error() }}</div>
      }
    </section>
  `,
})
export class WhoWroteThisHostComponent {
  readonly Math = Math;
  controlBusy = false;
  private timerKey = '';
  private lastTickSecond = -1;
  private previousPhase = '';
  private previousAnswerIndex = 0;
  private previousSubmissionCount = 0;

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

      const answerIndex =
        current.phase === 'GUESSING_SINGLE' || current.phase === 'REVEAL_SINGLE'
          ? current.currentAnswerIndex
          : 0;
      const key = `${current.roundNumber}:${current.phase}:${answerIndex}`;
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
        current.totalDurationMs > 0 &&
        seconds > 0 &&
        seconds <= 5 &&
        seconds !== this.lastTickSecond
      ) {
        this.lastTickSecond = seconds;
        this.audio.playEffect('tick');
      }
      if (
        current.phase === 'REVEAL_SINGLE' &&
        (this.previousPhase !== current.phase || this.previousAnswerIndex !== answerIndex)
      ) {
        this.audio.playEffect('reveal');
      }
      const submittedCount =
        current.phase === 'WRITING'
          ? current.submittedCount
          : current.phase === 'GUESSING_SINGLE'
            ? current.submittedGuessCount
            : 0;
      if (
        current.phase === this.previousPhase &&
        (current.phase === 'WRITING' || current.phase === 'GUESSING_SINGLE') &&
        submittedCount > this.previousSubmissionCount
      ) {
        this.audio.playEffect('submit');
      }
      this.previousPhase = current.phase;
      this.previousAnswerIndex = answerIndex;
      this.previousSubmissionCount = submittedCount;
    });
  }

  get state(): WhoWroteThisHostState | null {
    return parseHostState(this.socket.hostGameState());
  }

  get remainingSeconds(): number {
    return Math.max(0, Math.ceil(this.countdown.remainingMs() / 1000));
  }

  async sendControl(command: 'NEXT' | 'NEXT_ROUND'): Promise<void> {
    if (this.controlBusy) {
      return;
    }
    this.controlBusy = true;
    this.socket.clearError();
    try {
      await this.socket.controlGame(command);
    } catch {
      // SocketService exposes the server's message through its error signal.
    } finally {
      this.controlBusy = false;
    }
  }
}
