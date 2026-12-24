import { Component, DestroyRef, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CountdownService } from '../../core/countdown.service';
import { SocketService } from '../../core/socket.service';
import { parsePlayerState, type WhoWroteThisPlayerState } from './state';

const MAX_ANSWER_LENGTH = 140;
const DRAFT_SAVE_DELAY_MS = 350;

@Component({
  standalone: true,
  imports: [FormsModule],
  styleUrl: './who-wrote-this.css',
  template: `
    <section class="panel player-game wwt-player">
      <p class="eyebrow">KI ÍRTA EZT?</p>
      @if (state; as current) {
        <p class="game-settings">{{ current.roundNumber }}. kör / {{ current.totalRounds }}</p>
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
            <p class="writing-hint">Nézz a TV-re és írd be a válaszod!</p>
            <label class="field answer-field">
              <span>A piszkozat automatikusan mentésre kerül</span>
              <textarea name="answer" rows="4" maxlength="140"
                [(ngModel)]="draftText" [disabled]="current.isReady"
                (ngModelChange)="scheduleDraftSave($event)"></textarea>
            </label>
            <p class="character-count">{{ draftText.length }} / {{ maxAnswerLength }} karakter</p>
            @if (current.isReady) {
              <div class="notice success">Válasz beküldve!</div>
              <button class="button secondary full-width" type="button" [disabled]="sendingAnswer"
                (click)="editAnswer()">
                Módosítás
              </button>
            } @else {
              <p class="draft-status">{{ draftStatus }}</p>
              <button class="button primary full-width" type="button"
                [disabled]="sendingAnswer || !draftText.trim()"
                (click)="submitAnswer()">
                {{ sendingAnswer ? 'Beküldés…' : 'Beküldés' }}
              </button>
            }
          }
          @case ('GUESSING_SINGLE') {
            @if (current.isOwnAnswer) {
              <div class="pokerface-panel">
                <p class="pokerface-message">Ez a te válaszod! Tarts pókerarcot!</p>
                <p class="muted">Szerinted hányan buktatnak le?</p>
                <div class="pokerface-options">
                  @for (choice of pokerfaceChoices; track choice) {
                    <button class="button secondary" type="button"
                      [class.selected-choice]="pokerfaceChoice === choice"
                      (click)="pokerfaceChoice = choice">
                      {{ choice }}
                    </button>
                  }
                </div>
              </div>
            } @else if (current.hasGuessed) {
              <div class="notice success waiting-message">Tipp elküldve! Várakozás a leleplezésre…</div>
              @if (current.guessedPlayerId) {
                <p class="muted">A tipped: {{ getPlayerName(current.playerOptions, current.guessedPlayerId) }}</p>
              }
            } @else {
              <p class="guessing-hint">Ki írta a TV-n látható választ?</p>
              <div class="guess-player-grid">
                @for (player of current.playerOptions; track player.id) {
                  <button class="guess-player-button" type="button" [disabled]="sendingGuess"
                    (click)="submitGuess(current.currentAnswer.id, player.id)">
                    <span class="guess-player-avatar">{{ player.avatar }}</span>
                    <span>{{ player.name }}</span>
                  </button>
                }
              </div>
              @if (sendingGuess) {
                <p class="muted">Tipp küldése…</p>
              }
            }
          }
          @case ('REVEAL_SINGLE') {
            <p class="answer-position">
              {{ current.currentAnswerIndex }} / {{ current.totalAnswers }} válasz
            </p>
            <article class="answer-card reveal-card">
              <p>„{{ current.answer.text }}”</p>
              <h2>{{ current.answer.playerAvatar }} {{ current.answer.playerName }}</h2>
            </article>
            @if (current.playerPointsEarned > 0) {
              <p class="points-earned">Ebben a leleplezésben +{{ current.playerPointsEarned }} pontot szereztél.</p>
            } @else {
              <p class="muted">Ebben a leleplezésben nem szereztél pontot.</p>
            }
            <div class="vote-reveal-list">
              @for (vote of current.answer.votes; track vote.playerId) {
                <div class="vote-reveal-row" [class.correct-vote]="vote.isCorrect">
                  <span>{{ vote.playerAvatar }} {{ vote.playerName }}</span>
                  <span>{{ vote.isCorrect ? '✓' : '✗' }}</span>
                  <span>{{ vote.guessedPlayerName }}</span>
                  <strong>{{ vote.pointsEarned > 0 ? '+' + vote.pointsEarned : '0' }}</strong>
                </div>
              }
            </div>
            @if (current.isVip) {
              <button class="button secondary full-width" type="button" [disabled]="controlBusy"
                (click)="sendControl('NEXT')">
                Következő válasz
              </button>
            }
          }
          @case ('ROUND_SUMMARY') {
            @if (current.summaryMessage) {
              <p class="notice success">{{ current.summaryMessage }}</p>
            }
            @if (current.isVip) {
              <p class="eyebrow">VIP HÁZIGAZDA</p>
              <button class="button primary full-width" type="button" [disabled]="controlBusy"
                (click)="sendControl('NEXT_ROUND')">
                {{ current.canStartNextRound ? 'Következő kör indítása' : 'Végeredmény mutatása' }}
              </button>
            } @else {
              @if (current.playerStanding; as standing) {
                <div class="player-standing">
                  <span class="standing-rank">{{ standing.rank }}.</span>
                  <span>{{ standing.avatar }}</span>
                  <span>{{ standing.playerName }}</span>
                  <strong>{{ standing.score }} pont</strong>
                </div>
              }
              <p class="muted waiting-message">Várakozás a házigazdára…</p>
            }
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
export class WhoWroteThisPlayerComponent {
  readonly Math = Math;
  readonly maxAnswerLength = MAX_ANSWER_LENGTH;
  readonly pokerfaceChoices = ['Senki', '1–2 fő', 'Majdnem mindenki'];
  draftText = '';
  draftStatus = 'Automatikus mentés bekapcsolva.';
  pokerfaceChoice = '';
  sendingAnswer = false;
  sendingGuess = false;
  controlBusy = false;
  private lastRoundNumber = 0;
  private timerKey = '';
  private draftSaveTimer?: ReturnType<typeof setTimeout>;

  constructor(
    readonly socket: SocketService,
    readonly countdown: CountdownService,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => {
      this.countdown.stop();
      this.clearDraftSaveTimer();
    });
    effect(() => {
      const current = this.state;
      const error = this.socket.error();
      if (current) {
        const answerIndex =
          current.phase === 'GUESSING_SINGLE'
            ? current.currentAnswer.id
            : current.phase === 'REVEAL_SINGLE'
              ? current.currentAnswerIndex
              : 0;
        const key = `${current.roundNumber}:${current.phase}:${answerIndex}`;
        if (key !== this.timerKey) {
          this.timerKey = key;
          if (current.totalDurationMs > 0) {
            this.countdown.start(current.remainingMs, current.totalDurationMs);
          } else {
            this.countdown.stop();
          }
        }
        if (current.roundNumber !== this.lastRoundNumber) {
          this.lastRoundNumber = current.roundNumber;
          if (current.phase === 'WRITING') {
            this.draftText = current.draft;
          }
          this.sendingAnswer = false;
          this.sendingGuess = false;
          this.pokerfaceChoice = '';
        }
        if (current.phase === 'WRITING') {
          if (current.isReady) {
            this.sendingAnswer = false;
            this.draftStatus = 'Válasz beküldve.';
          } else {
            this.sendingAnswer = false;
            if (this.draftStatus === 'Mentés…') {
              this.draftStatus = 'Piszkozat mentve.';
            }
          }
        } else {
          this.clearDraftSaveTimer();
          this.sendingAnswer = false;
        }
        if (current.phase === 'GUESSING_SINGLE' && current.hasGuessed) {
          this.sendingGuess = false;
        }
        if (current.phase !== 'GUESSING_SINGLE') {
          this.sendingGuess = false;
        }
      }
      if (error) {
        this.sendingAnswer = false;
        this.sendingGuess = false;
        this.controlBusy = false;
        this.draftStatus = 'A piszkozat mentése nem sikerült.';
      }
    });
  }

  get state(): WhoWroteThisPlayerState | null {
    return parsePlayerState(this.socket.playerGameState());
  }

  get remainingSeconds(): number {
    return Math.max(0, Math.ceil(this.countdown.remainingMs() / 1000));
  }

  scheduleDraftSave(value: string): void {
    this.socket.clearError();
    this.draftText = value.slice(0, MAX_ANSWER_LENGTH);
    this.draftStatus = 'Mentés…';
    this.clearDraftSaveTimer();
    this.draftSaveTimer = setTimeout(() => {
      this.draftSaveTimer = undefined;
      if (this.state?.phase === 'WRITING' && !this.state.isReady) {
        this.socket.submitAction({ type: 'UPDATE_DRAFT', text: this.draftText });
      }
    }, DRAFT_SAVE_DELAY_MS);
  }

  submitAnswer(): void {
    if (this.sendingAnswer || !this.draftText.trim()) {
      return;
    }
    this.clearDraftSaveTimer();
    this.sendingAnswer = true;
    this.socket.clearError();
    this.socket.submitAction({ type: 'SUBMIT_ANSWER', text: this.draftText });
  }

  editAnswer(): void {
    this.socket.clearError();
    this.sendingAnswer = true;
    this.socket.submitAction({ type: 'EDIT_ANSWER' });
  }

  submitGuess(answerId: string, guessedPlayerId: string): void {
    if (this.sendingGuess) {
      return;
    }
    this.sendingGuess = true;
    this.socket.clearError();
    this.socket.submitAction({ type: 'SUBMIT_GUESS', answerId, guessedPlayerId });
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

  getPlayerName(players: ReadonlyArray<{ id: string; name: string }>, playerId: string): string {
    return players.find((player) => player.id === playerId)?.name ?? 'Játékos';
  }

  private clearDraftSaveTimer(): void {
    if (this.draftSaveTimer) {
      clearTimeout(this.draftSaveTimer);
      this.draftSaveTimer = undefined;
    }
  }
}
