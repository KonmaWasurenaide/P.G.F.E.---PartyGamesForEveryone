import { Component, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { SocketService } from '../core/socket.service';
import { ResultsBoardComponent } from './results-board.component';

interface SavedPlayerSession {
  name: string;
  avatar: string;
  playerToken: string;
}

const AVATARS = ['🐱', '🐸', '🦊', '🐼', '🐙', '🦄', '🐵', '🐧'];

@Component({
  standalone: true,
  imports: [FormsModule, ResultsBoardComponent],
  template: `
    <section class="player-page">
      @if (socket.roomState()?.status === 'results') {
        <div class="panel results-panel">
          <app-results-board [results]="socket.results() ?? []" />
        </div>
      } @else if (socket.roomState()?.status === 'playing') {
        <div class="panel player-game">
          <p class="eyebrow">JÁTÉK FOLYAMATBAN</p>
          <h1>Demo / Teszt</h1>
          @if (playerState(); as state) {
            <p class="muted">{{ state.message }}</p>
            <p class="game-settings">Körök: {{ state.rounds }}</p>
            @if (state.isReady) {
              <div class="notice success">Készen állsz, várd meg az eredményt!</div>
            } @else {
              <button class="button primary full-width" type="button" (click)="markReady()">
                Készen vagyok
              </button>
            }
          } @else {
            <p class="muted">Játékadatok betöltése…</p>
          }
        </div>
      } @else if (joined()) {
        <div class="panel waiting-card">
          <div class="player-avatar large">{{ avatar }}</div>
          <p class="eyebrow">SIKERES CSATLAKOZÁS</p>
          <h1>Szia, {{ name }}!</h1>
          <p class="muted">Várd meg, amíg a házigazda elindítja a játékot.</p>
          <div class="room-code">{{ roomCode }}</div>
          @if (!socket.connected()) {
            <p class="notice error">Kapcsolat megszakadt. Újracsatlakozás…</p>
          }
        </div>
      } @else {
        <form class="panel join-form" (ngSubmit)="join()">
          <p class="eyebrow">CSATLAKOZÁS A JÁTÉKHOZ</p>
          <h1>Írd be a szobakódot</h1>
          <label class="field">
            <span>Szobakód</span>
            <input name="roomCode" required maxlength="4" autocomplete="off"
              [(ngModel)]="roomCode" (ngModelChange)="roomCode = $event.toUpperCase()">
          </label>
          <label class="field">
            <span>Játékosnév</span>
            <input name="name" required maxlength="24" autocomplete="nickname" [(ngModel)]="name">
          </label>
          <fieldset class="avatar-picker">
            <legend>Válassz avatart</legend>
            <div class="avatar-list">
              @for (option of avatars; track option) {
                <button type="button" class="avatar-option" [class.chosen]="avatar === option"
                  [attr.aria-label]="'Avatar: ' + option" (click)="avatar = option">{{ option }}</button>
              }
            </div>
          </fieldset>
          @if (error()) {
            <div class="notice error">{{ error() }}</div>
          }
          <button class="button primary full-width" type="submit" [disabled]="joining">
            {{ joining ? 'Csatlakozás…' : 'Csatlakozás' }}
          </button>
        </form>
      }
    </section>
  `,
})
export class PlayerClientComponent {
  readonly avatars = AVATARS;
  readonly joined = signal(false);
  readonly error = signal('');
  readonly reconnectAutomatically = signal(false);
  roomCode = '';
  name = '';
  avatar = AVATARS[0];
  joining = false;
  private playerToken = '';

  constructor(
    readonly socket: SocketService,
    private readonly route: ActivatedRoute,
  ) {
    effect(() => {
      if (this.socket.connected() && this.reconnectAutomatically() && !this.joining) {
        void this.join();
      }
    });

    this.route.queryParamMap.subscribe((params) => {
      const code = params.get('code');
      if (code) {
        this.roomCode = code.trim().toUpperCase();
      }
      const saved = this.readSavedSession();
      if (saved) {
        this.name = saved.name;
        this.avatar = saved.avatar;
        this.playerToken = saved.playerToken;
        this.reconnectAutomatically.set(true);
      }
    });
  }

  playerState(): { isReady: boolean; message: string; rounds: number } | null {
    const value = this.socket.playerGameState();
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const state = value as Record<string, unknown>;
    if (
      typeof state['isReady'] !== 'boolean' ||
      typeof state['message'] !== 'string' ||
      typeof state['rounds'] !== 'number'
    ) {
      return null;
    }
    return {
      isReady: state['isReady'],
      message: state['message'],
      rounds: state['rounds'],
    };
  }

  async join(): Promise<void> {
    if (this.joining) {
      return;
    }
    this.joining = true;
    this.error.set('');
    try {
      const session = await this.socket.joinRoom({
        roomCode: this.roomCode,
        name: this.name,
        avatar: this.avatar,
        playerToken: this.playerToken || undefined,
      });
      this.playerToken = session.playerToken;
      this.saveSession();
      this.joined.set(true);
      this.reconnectAutomatically.set(true);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Nem sikerült csatlakozni.');
    } finally {
      this.joining = false;
    }
  }

  markReady(): void {
    this.socket.clearError();
    this.socket.submitAction({ type: 'ready' });
  }

  private readSavedSession(): SavedPlayerSession | null {
    if (!this.roomCode) {
      return null;
    }
    const value = localStorage.getItem(this.storageKey());
    if (!value) {
      return null;
    }
    try {
      const session: unknown = JSON.parse(value);
      if (
        typeof session === 'object' &&
        session !== null &&
        'name' in session &&
        typeof session.name === 'string' &&
        'avatar' in session &&
        typeof session.avatar === 'string' &&
        'playerToken' in session &&
        typeof session.playerToken === 'string'
      ) {
        return {
          name: session.name,
          avatar: session.avatar,
          playerToken: session.playerToken,
        };
      }
    } catch {
      localStorage.removeItem(this.storageKey());
    }
    return null;
  }

  private saveSession(): void {
    const session: SavedPlayerSession = {
      name: this.name,
      avatar: this.avatar,
      playerToken: this.playerToken,
    };
    localStorage.setItem(this.storageKey(), JSON.stringify(session));
  }

  private storageKey(): string {
    return `partybox.playerSession:${this.roomCode}`;
  }
}
