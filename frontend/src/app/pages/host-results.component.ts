import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { SocketService } from '../core/socket.service';
import { ResultsBoardComponent } from './results-board.component';

@Component({
  standalone: true,
  imports: [ResultsBoardComponent],
  template: `
    <section class="panel results-panel">
      <app-results-board
        [results]="socket.results() ?? []"
        [isHost]="true"
        (replay)="replay()"
        (home)="backToMenu()"
      />
      @if (error) {
        <div class="notice error">{{ error }}</div>
      }
    </section>
  `,
})
export class HostResultsComponent {
  error = '';

  constructor(
    readonly socket: SocketService,
    private readonly router: Router,
  ) {}

  async replay(): Promise<void> {
    this.error = '';
    try {
      await this.socket.startGame();
      await this.router.navigateByUrl('/host/game');
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Nem sikerült újraindítani a játékot.';
    }
  }

  backToMenu(): void {
    this.socket.closeRoom();
    void this.router.navigateByUrl('/');
  }
}
