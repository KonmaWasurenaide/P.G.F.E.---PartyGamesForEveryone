import { HttpClient } from '@angular/common/http';
import { Component, OnInit, signal } from '@angular/core';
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
      @if (selectedGame; as game) {
        <button class="button secondary" type="button" (click)="backToGames()">
          ← Vissza a játékokhoz
        </button>
        <h1>{{ game.name }} beállításai</h1>
        <p class="muted">Állítsd be a játékot, majd hozd létre a szobát.</p>
      } @else {
        <h1>Válassz játékot</h1>
        <p class="muted">Válassz egy játékot, amelyet együtt játszhattok a TV előtt.</p>
      }
    </section>

    @if (loadError()) {
      <div class="notice error">
        {{ loadError() }}
        <button class="button secondary" type="button" (click)="loadGames()">Újrapróbálom</button>
      </div>
    }
    @if (error()) {
      <div class="notice error">{{ error() }}</div>
    }

    @if (selectedGame; as game) {
      <section class="panel settings-panel">
        <div>
          <p class="eyebrow">JÁTÉKBEÁLLÍTÁSOK</p>
          <p class="muted">{{ game.description }}</p>
          <p class="game-meta">{{ game.minPlayers }}–{{ game.maxPlayers }} játékos</p>
        </div>
        @for (setting of game.settingsSchema; track setting.id) {
          <label class="field">
            @if (setting.type === 'boolean') {
              <span class="check-field">
                <input
                  type="checkbox"
                  [ngModel]="settings()[setting.id]"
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
                  [ngModel]="settings()[setting.id]"
                  (ngModelChange)="updateSetting(setting.id, $event)"
                >
              } @else if (setting.type === 'select') {
                <select
                  [ngModel]="settings()[setting.id]"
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
          [disabled]="creating()"
          (click)="createRoom()"
        >
          {{ creating() ? 'Szoba létrehozása…' : 'Szoba létrehozása' }}
        </button>
      </section>
    } @else if (loading()) {
      <div class="panel">Játékok betöltése…</div>
    } @else {
      <section class="game-grid" aria-label="Elérhető játékok">
        @for (game of games(); track game.id) {
          <button
            type="button"
            class="game-card"
            (click)="selectGame(game)"
            [attr.aria-label]="game.name + ', ' + game.minPlayers + '–' + game.maxPlayers + ' játékos'"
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
  `,
})
export class HostHomeComponent implements OnInit {
  readonly games = signal<ReadonlyArray<GamePluginMetadata>>([]);
  readonly selectedGameId = signal('');
  readonly settings = signal<Record<string, string | number | boolean>>({});
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly loadError = signal('');
  readonly error = signal('');

  constructor(
    private readonly http: HttpClient,
    private readonly socket: SocketService,
    private readonly router: Router,
  ) {}

  get selectedGame(): GamePluginMetadata | undefined {
    return this.games().find((game) => game.id === this.selectedGameId());
  }

  ngOnInit(): void {
    this.loadGames();
  }

  loadGames(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.http.get<ReadonlyArray<GamePluginMetadata>>('/api/games').subscribe({
      next: (games) => {
        this.games.set(games);
        this.loading.set(false);
        if (!games.some((game) => game.id === this.selectedGameId())) {
          this.selectedGameId.set('');
          this.settings.set({});
        }
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set('Nem sikerült betölteni a játékokat. Ellenőrizd, hogy fut-e a backend.');
      },
    });
  }

  selectGame(game: GamePluginMetadata): void {
    this.selectedGameId.set(game.id);
    const settings: Record<string, string | number | boolean> = {};
    for (const setting of game.settingsSchema) {
      if (setting.default !== undefined) {
        settings[setting.id] = setting.default;
      }
    }
    this.settings.set(settings);
    this.error.set('');
  }

  backToGames(): void {
    this.selectedGameId.set('');
    this.settings.set({});
    this.error.set('');
  }

  updateSetting(id: string, value: string | number | boolean): void {
    this.settings.update((settings) => ({ ...settings, [id]: value }));
  }

  async createRoom(): Promise<void> {
    const gameId = this.selectedGameId();
    if (!gameId) {
      return;
    }
    this.creating.set(true);
    this.error.set('');
    try {
      await this.socket.createRoom(gameId, this.settings());
      await this.router.navigateByUrl('/host/lobby');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Nem sikerült létrehozni a szobát.');
    } finally {
      this.creating.set(false);
    }
  }
}
