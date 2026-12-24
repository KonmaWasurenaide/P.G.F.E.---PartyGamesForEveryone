import { HttpClient } from '@angular/common/http';
import { Component, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import QRCode from 'qrcode';
import { AudioService } from '../core/audio.service';
import { HostAudioControlsComponent } from '../core/host-audio-controls.component';
import { SocketService } from '../core/socket.service';

@Component({
  standalone: true,
  template: `
    <app-host-audio-controls />
    <section class="lobby-layout">
      <div class="panel lobby-main">
        <div class="lobby-heading">
          <div>
            <p class="eyebrow">CSATLAKOZZATOK A JÁTÉKHOZ</p>
            <h1>Szobakód: <span class="room-code">{{ socket.roomState()?.code ?? '…' }}</span></h1>
          </div>
          <button class="icon-button" type="button" aria-label="QR-kód cím beállítása"
            (click)="settingsOpen = !settingsOpen">⚙</button>
        </div>
        <p class="muted">Olvasd be a QR-kódot, vagy nyisd meg a címet, és írd be a szobakódot.</p>

        @if (settingsOpen) {
          <form class="host-url-form" (ngSubmit)="saveHostUrl()">
            <label class="field">
              <span>Elérési cím telefonokhoz</span>
              <input
                name="hostUrl"
                type="url"
                placeholder="http://123.456.7.89:4200"
                [(ngModel)]="hostUrlInput"
              >
            </label>
            <button class="button secondary" type="submit">QR-kód frissítése</button>
          </form>
        }
        @if (error()) {
          <div class="notice error">{{ error() }}</div>
        }
        @if (qrDataUrl()) {
          <img class="qr-code" [src]="qrDataUrl()" alt="Csatlakozási QR-kód">
          <a class="join-link" [href]="joinUrl">{{ joinUrl }}</a>
        } @else {
          <div class="qr-placeholder">QR-kód készítése…</div>
        }
      </div>

      <div class="panel player-list">
        <div class="lobby-heading">
          <div>
            <p class="eyebrow">JÁTÉKOSOK</p>
            <h2>{{ socket.roomState()?.players?.length ?? 0 }} csatlakozott</h2>
          </div>
        </div>
        @for (player of socket.roomState()?.players ?? []; track player.id) {
          <div class="player-row">
            <span class="player-avatar">{{ player.avatar }}</span>
            <span class="player-name">{{ player.name }}</span>
            @if (player.isVip) {
              <span class="vip-crown" aria-label="VIP házigazda">👑</span>
            }
            <span class="connection-dot" [class.offline]="!player.isConnected"
              [attr.aria-label]="player.isConnected ? 'Csatlakozva' : 'Kapcsolat megszakadt'"></span>
            <button class="remove-player-button" type="button"
              [disabled]="removingPlayerIds.has(player.id)"
              [attr.aria-label]="player.name + ' eltávolítása a szobából'"
              (click)="removePlayer(player.id)">
              {{ removingPlayerIds.has(player.id) ? '…' : '×' }}
            </button>
          </div>
        } @empty {
          <p class="empty-state">Még senki sem csatlakozott. Nyisd meg a linket egy másik eszközön!</p>
        }
        <div class="lobby-actions">
          @if (socket.error()) {
            <div class="notice error">{{ socket.error() }}</div>
          }
          <button class="button primary full-width" type="button" [disabled]="!canStart" (click)="startGame()">
            Játék indítása
          </button>
          <button class="button text-button" type="button" (click)="backToMenu()">Vissza a főmenübe</button>
        </div>
      </div>
    </section>
  `,
  imports: [FormsModule, HostAudioControlsComponent],
})
export class HostLobbyComponent {
  readonly qrDataUrl = signal('');
  readonly error = signal('');
  settingsOpen = false;
  hostUrlInput = '';
  removingPlayerIds = new Set<string>();
  private publicHostUrl = '';

  constructor(
    private readonly http: HttpClient,
    readonly socket: SocketService,
    private readonly router: Router,
    private readonly audio: AudioService,
  ) {
    this.audio.setMusic('lobby');
    effect(() => {
      const status = this.socket.roomState()?.status;
      if (status === 'playing' && this.router.url !== '/host/game') {
        void this.router.navigateByUrl('/host/game');
      } else if (status === 'results' && this.router.url !== '/host/results') {
        void this.router.navigateByUrl('/host/results');
      }
      const code = this.socket.roomState()?.code;
      if (code && this.publicHostUrl) {
        void this.updateQrCode();
      }
    });

    const savedUrl = localStorage.getItem('partybox.publicHostUrl') ?? '';
    this.http.get<{ publicHostUrl: string }>('/api/config').subscribe({
      next: ({ publicHostUrl }) => {
        this.publicHostUrl = savedUrl || publicHostUrl || window.location.origin;
        this.hostUrlInput = this.publicHostUrl;
        void this.updateQrCode();
      },
      error: () => {
        this.publicHostUrl = savedUrl || window.location.origin;
        this.hostUrlInput = this.publicHostUrl;
        void this.updateQrCode();
      },
    });
  }

  get joinUrl(): string {
    const code = this.socket.roomState()?.code;
    return code ? `${this.normalizeHostUrl(this.publicHostUrl)}/play?code=${code}` : '';
  }

  get canStart(): boolean {
    const state = this.socket.roomState();
    const connectedCount = state?.players.filter((player) => player.isConnected).length ?? 0;
    return Boolean(state && connectedCount >= state.minPlayers);
  }

  async startGame(): Promise<void> {
    this.socket.clearError();
    try {
      await this.socket.startGame();
      await this.router.navigateByUrl('/host/game');
    } catch {
      // SocketService exposes the server's error in its error signal.
    }
  }

  async removePlayer(playerId: string): Promise<void> {
    if (this.removingPlayerIds.has(playerId)) {
      return;
    }
    const player = this.socket.roomState()?.players.find((item) => item.id === playerId);
    if (!player || !window.confirm(`Eltávolítod ${player.name} játékost a szobából?`)) {
      return;
    }
    this.socket.clearError();
    this.removingPlayerIds.add(playerId);
    try {
      await this.socket.removePlayer(playerId);
    } catch {
      // SocketService exposes the server's message in its error signal.
    } finally {
      this.removingPlayerIds.delete(playerId);
    }
  }

  saveHostUrl(): void {
    try {
      const normalized = this.normalizeHostUrl(this.hostUrlInput);
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Csak HTTP- vagy HTTPS-cím használható.');
      }
      this.publicHostUrl = parsed.origin;
      this.hostUrlInput = parsed.origin;
      localStorage.setItem('partybox.publicHostUrl', parsed.origin);
      this.error.set('');
      void this.updateQrCode();
    } catch {
      this.error.set('Adj meg egy érvényes címet, például: http://123.456.7.10:4200');
    }
  }

  backToMenu(): void {
    this.socket.closeRoom();
    void this.router.navigateByUrl('/');
  }

  private normalizeHostUrl(value: string): string {
    const trimmed = value.trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  }

  private async updateQrCode(): Promise<void> {
    if (!this.joinUrl) {
      return;
    }
    try {
      this.qrDataUrl.set(await QRCode.toDataURL(this.joinUrl, { width: 240, margin: 1 }));
    } catch {
      this.error.set('Nem sikerült elkészíteni a QR-kódot.');
    }
  }
}
