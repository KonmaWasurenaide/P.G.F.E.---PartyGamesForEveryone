import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { GamePluginMetadata } from '@partybox/shared/types';
import { SocketService } from '../core/socket.service';

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="hero">
      <p class="eyebrow">HÁZIGAZDAI NÉZET</p>
      <h1>Indulhat a játék?</h1>
      <p class="muted">Válassz egy játékot, állítsd be, és vetítsd ki a szobát a TV-re.</p>
    </section>

    @if (loadError) {
      <div class="notice error">
        {{ loadError }}
        <button class="button secondary" type="button" (click)="loadGames()">Újrapróbálom</button>
      </div>
    }
    @if (error) {
      <div class="notice error">{{ error }}</div>
    }

    @if (loading) {
      <div class="panel">Játékok betöltése…</div>
    } @else {
      <section class="game-grid" aria-label="Elérhető játékok">
        @for (game of games; track game.id) {
          <button
            type="button"
            class="game-card"
            [class.selected]="selectedGameId === game.id"
            (click)="selectGame(game)"
          >
            <span class="game-icon">🎲</span>
            <span class="game-title">{{ game.name }}</span>
            <span class="muted">{{ game.description }}</span>
            <span class="game-meta">{{ game.minPlayers }}–{{ game.maxPlayers }} játékos</span>
          </button>
        } @empty {
          <div class="panel">Jelenleg nincs elérhető játék.</div>
        }
      </section>
    }

    @if (selectedGame; as game) {
      <section class="panel settings-panel">
        <div>
          <p class="eyebrow">JÁTÉKBEÁLLÍTÁSOK</p>
          <h2>{{ game.name }}</h2>
        </div>
        @for (setting of game.settingsSchema; track setting.id) {
          <label class="field">
            @if (setting.type === 'boolean') {
              <span class="check-field">
                <input
                  type="checkbox"
                  [ngModel]="settings[setting.id]"
                  (ngModelChange)="updateSetting(setting.id, $event)"
                >
                <span>{{ setting.label }}</span>
              </span>
            } @else {
              <span>{{ setting.label }}</span>
              @if (setting.description) {
                <small class="muted">{{ setting.description }}</small>
              }
              @if (setting.type === 'number') {
                <input
                  type="number"
                  [min]="setting.min ?? null"
                  [max]="setting.max ?? null"
                  [step]="setting.step ?? 1"
                  [ngModel]="settings[setting.id]"
                  (ngModelChange)="updateSetting(setting.id, $event)"
                >
              } @else if (setting.type === 'select') {
                <select
                  [ngModel]="settings[setting.id]"
                  (ngModelChange)="updateSetting(setting.id, $event)"
                >
                  @for (option of setting.options; track option.value) {
                    <option [ngValue]="option.value">{{ option.label }}</option>
                  }
                </select>
              }
            }
          </label>
        } @empty {
          <p class="muted">Ehhez a játékhoz nincs külön beállítás.</p>
        }
        <button
          class="button primary full-width"
          type="button"
          [disabled]="creating"
          (click)="createRoom()"
        >
          {{ creating ? 'Szoba létrehozása…' : 'Szoba létrehozása' }}
        </button>
      </section>
    }
  `,
})
export class HostHomeComponent implements OnInit {
  games: ReadonlyArray<GamePluginMetadata> = [];
  selectedGameId = '';
  settings: Record<string, string | number | boolean> = {};
  loading = true;
  creating = false;
  loadError = '';
  error = '';

  constructor(
    private readonly http: HttpClient,
    private readonly socket: SocketService,
    private readonly router: Router,
  ) {}

  get selectedGame(): GamePluginMetadata | undefined {
    return this.games.find((game) => game.id === this.selectedGameId);
  }

  ngOnInit(): void {
    this.loadGames();
  }

  loadGames(): void {
    this.loading = true;
    this.loadError = '';
    this.http.get<ReadonlyArray<GamePluginMetadata>>('/api/games').subscribe({
      next: (games) => {
        this.games = games;
        this.loading = false;
        if (!this.selectedGameId && games.length > 0) {
          this.selectGame(games[0]);
        }
      },
      error: () => {
        this.loading = false;
        this.loadError = 'Nem sikerült betölteni a játékokat. Ellenőrizd, hogy fut-e a backend.';
      },
    });
  }

  selectGame(game: GamePluginMetadata): void {
    this.selectedGameId = game.id;
    this.settings = {};
    for (const setting of game.settingsSchema) {
      if (setting.default !== undefined) {
        this.settings[setting.id] = setting.default;
      }
    }
    this.error = '';
  }

  updateSetting(id: string, value: string | number | boolean): void {
    this.settings[id] = value;
  }

  async createRoom(): Promise<void> {
    if (!this.selectedGameId) {
      return;
    }
    this.creating = true;
    this.error = '';
    try {
      await this.socket.createRoom(this.selectedGameId, this.settings);
      await this.router.navigateByUrl('/host/lobby');
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Nem sikerült létrehozni a szobát.';
    } finally {
      this.creating = false;
    }
  }
}
