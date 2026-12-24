import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AudioService } from './audio.service';

@Component({
  selector: 'app-host-audio-controls',
  standalone: true,
  imports: [FormsModule],
  template: `
    <aside class="host-audio-controls" aria-label="TV hangbeállítások"
      (pointerdown)="audio.unlock()">
      <button class="button secondary" type="button"
        (click)="audio.unlocked() ? audio.toggleMuted() : audio.unlock()">
        @if (audio.unlocked()) {
          {{ audio.muted() ? 'Hang bekapcsolása' : 'Némítás' }}
        } @else {
          Hang bekapcsolása
        }
      </button>
      <label>
        Hangerő
        <input type="range" min="0" max="1" step="0.05"
          [ngModel]="audio.volume()" (ngModelChange)="audio.setVolume($event)">
      </label>
    </aside>
  `,
})
export class HostAudioControlsComponent {
  constructor(readonly audio: AudioService) {}
}
