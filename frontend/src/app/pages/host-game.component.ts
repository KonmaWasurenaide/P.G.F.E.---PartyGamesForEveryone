import { Component, effect } from '@angular/core';
import { Router } from '@angular/router';
import { SocketService } from '../core/socket.service';

@Component({
  standalone: true,
  template: `
    <section class="panel game-screen">
      <p class="eyebrow">A JÁTÉK FOLYAMATBAN</p>
      <h1>Demo / Teszt</h1>
      <p class="muted">A játékosok telefonon jelezhetik, ha készen állnak.</p>

      @if (gameState(); as state) {
        <div class="ready-count">{{ state.readyCount }} / {{ state.playerCount }}</div>
        <p class="muted">játékos készen áll</p>
        <p class="game-settings">Körök: {{ state.rounds }}</p>
      }

      @if (gameState()?.showScoreboard) {
        <div class="player-grid">
          @for (player of socket.roomState()?.players ?? []; track player.id) {
            <div class="player-chip">
              <span>{{ player.avatar }}</span>
              <span>{{ player.name }}</span>
              <span class="connection-dot" [class.offline]="!player.isConnected"></span>
            </div>
          }
        </div>
      }
      @if (socket.error()) {
        <div class="notice error">{{ socket.error() }}</div>
      }
      <button class="button primary" type="button" [disabled]="finishing" (click)="finishGame()">
        {{ finishing ? 'Eredmények számítása…' : 'Játék befejezése' }}
      </button>
    </section>
  `,
})
export class HostGameComponent {
  finishing = false;

  constructor(
    readonly socket: SocketService,
    private readonly router: Router,
  ) {
    effect(() => {
      if (this.socket.roomState()?.status === 'results') {
        void this.router.navigateByUrl('/host/results');
      }
    });
  }

  gameState(): {
    readyCount: number;
    playerCount: number;
    rounds: number;
    showScoreboard: boolean;
  } | null {
    const value = this.socket.hostGameState();
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const state = value as Record<string, unknown>;
    if (
      typeof state['readyCount'] !== 'number' ||
      typeof state['playerCount'] !== 'number' ||
      typeof state['rounds'] !== 'number' ||
      typeof state['showScoreboard'] !== 'boolean'
    ) {
      return null;
    }
    return {
      readyCount: state['readyCount'],
      playerCount: state['playerCount'],
      rounds: state['rounds'],
      showScoreboard: state['showScoreboard'],
    };
  }

  async finishGame(): Promise<void> {
    this.finishing = true;
    try {
      await this.socket.finishGame();
    } catch {
      // SocketService exposes the server's error in its error signal.
    } finally {
      this.finishing = false;
    }
  }
}
