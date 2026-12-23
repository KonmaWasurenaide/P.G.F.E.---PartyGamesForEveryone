import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { GameResult } from '@partybox/shared/types';

@Component({
  selector: 'app-results-board',
  standalone: true,
  template: `
    <p class="eyebrow">JÁTÉK VÉGE</p>
    <h1>Eredményhirdetés</h1>
    @if (results.length > 0) {
      <ol class="results-list">
        @for (result of results; track result.playerId) {
          <li class="result-row">
            <span class="result-rank">{{ result.rank }}.</span>
            <span class="result-name">{{ result.playerName }}</span>
            <span class="result-score">{{ result.score }} pont</span>
          </li>
        }
      </ol>
    } @else {
      <p class="muted">Még nincs megjeleníthető eredmény.</p>
    }
    @if (isHost) {
      <div class="actions-row">
        <button class="button primary" type="button" (click)="replay.emit()">Újra</button>
        <button class="button secondary" type="button" (click)="home.emit()">Vissza a főmenübe</button>
      </div>
    } @else {
      <p class="muted">Köszönjük a játékot! A házigazda új kört indíthat.</p>
    }
  `,
})
export class ResultsBoardComponent {
  @Input() results: ReadonlyArray<GameResult> = [];
  @Input() isHost = false;
  @Output() replay = new EventEmitter<void>();
  @Output() home = new EventEmitter<void>();
}
