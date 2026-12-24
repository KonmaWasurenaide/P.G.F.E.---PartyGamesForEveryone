import { Injectable, signal } from '@angular/core';

export type AudioEffect = 'tick' | 'submit' | 'reveal' | 'fanfare';
export type MusicTrack = 'lobby' | 'game';

const VOLUME_STORAGE_KEY = 'partybox.audio.volume';
const MUTED_STORAGE_KEY = 'partybox.audio.muted';
const DEFAULT_VOLUME = 0.35;
const MUSIC_FILES: Readonly<Record<MusicTrack, string>> = {
  lobby: '/audio/Ready_For_Round_One.mp3',
  game: '/audio/Clockwork_Game_Face.mp3',
};

@Injectable({ providedIn: 'root' })
export class AudioService {
  readonly unlocked = signal(false);
  readonly muted = signal(localStorage.getItem(MUTED_STORAGE_KEY) === 'true');
  readonly volume = signal(this.readVolume());

  private context?: AudioContext;
  private musicAudio?: HTMLAudioElement;
  private musicTrack?: MusicTrack;

  setMusic(track: MusicTrack): void {
    if (this.musicTrack === track && this.musicAudio) {
      return;
    }
    this.musicAudio?.pause();
    this.musicTrack = track;
    const audio = new Audio(MUSIC_FILES[track]);
    audio.loop = true;
    audio.preload = 'none';
    audio.addEventListener('error', () => {
      if (this.musicAudio === audio) {
        this.musicAudio = undefined;
      }
    });
    this.musicAudio = audio;
    this.updateMusicVolume();
    this.playMusic();
  }

  async unlock(): Promise<void> {
    const context = this.getAudioContext();
    if (!context) {
      return;
    }
    try {
      await context.resume();
      this.unlocked.set(context.state === 'running');
      this.playMusic();
    } catch {
      this.unlocked.set(false);
    }
  }

  toggleMuted(): void {
    const muted = !this.muted();
    this.muted.set(muted);
    localStorage.setItem(MUTED_STORAGE_KEY, String(muted));
    this.updateMusicVolume();
  }

  setVolume(value: number): void {
    if (!Number.isFinite(value)) {
      throw new RangeError('Érvénytelen hangerőérték.');
    }
    const volume = Math.min(1, Math.max(0, value));
    this.volume.set(volume);
    localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    this.updateMusicVolume();
  }

  playEffect(effect: AudioEffect): void {
    if (!this.unlocked() || this.muted()) {
      return;
    }
    const context = this.context;
    if (!context || context.state !== 'running') {
      return;
    }

    const sounds: Readonly<Record<AudioEffect, ReadonlyArray<number>>> = {
      tick: [740],
      submit: [880, 1175],
      reveal: [523, 784, 1047],
      fanfare: [523, 659, 784, 1047],
    };
    const notes = sounds[effect];
    notes.forEach((frequency, index) => {
      const startAt = context.currentTime + index * (effect === 'tick' ? 0 : 0.12);
      const duration = effect === 'tick' ? 0.09 : 0.16;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = effect === 'tick' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(this.volume() * 0.18, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + duration);
    });
  }

  private getAudioContext(): AudioContext | undefined {
    if (this.context) {
      return this.context;
    }
    if (typeof window.AudioContext === 'undefined') {
      return undefined;
    }
    this.context = new window.AudioContext();
    return this.context;
  }

  private playMusic(): void {
    if (!this.unlocked() || !this.musicAudio || this.muted()) {
      return;
    }
    void this.musicAudio.play().catch(() => undefined);
  }

  private updateMusicVolume(): void {
    if (this.musicAudio) {
      this.musicAudio.volume = this.muted() ? 0 : this.volume();
    }
  }

  private readVolume(): number {
    const stored = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored === null) {
      return DEFAULT_VOLUME;
    }
    const saved = Number(stored);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : DEFAULT_VOLUME;
  }
}
