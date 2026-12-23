import { NgComponentOutlet } from '@angular/common';
import { Component, effect } from '@angular/core';
import { Router } from '@angular/router';
import type { Type } from '@angular/core';
import { SocketService } from '../core/socket.service';
import { getGameUiPlugin } from '../games/game-ui-registry.js';

@Component({
  standalone: true,
  imports: [NgComponentOutlet],
  template: `
    @if (hostComponent; as component) {
      <ng-container *ngComponentOutlet="component" />
    } @else {
      <section class="panel game-screen">
        <h1>A játék felülete nem érhető el</h1>
        <p class="muted">Ehhez a játékhoz nincs regisztrált host komponens.</p>
      </section>
    }
  `,
})
export class HostGameComponent {
  constructor(
    readonly socket: SocketService,
    private readonly router: Router,
  ) {
    effect(() => {
      if (
        this.socket.roomState()?.status === 'results' &&
        this.router.url !== '/host/results'
      ) {
        void this.router.navigateByUrl('/host/results');
      }
    });
  }

  get hostComponent(): Type<unknown> | null {
    const gameId = this.socket.roomState()?.activeGameId;
    return gameId ? getGameUiPlugin(gameId)?.hostComponent ?? null : null;
  }
}
