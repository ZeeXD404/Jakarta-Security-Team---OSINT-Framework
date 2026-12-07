/**
 * Tactical Audio Player - Official "Who Am I" Hacker Soundtrack
 * Plays Boys Noize - "Alarm" (WHO AM I - Kein System ist sicher O.S.T.)
 * Features smooth fade-in/fade-out, loop control, and subscriber pattern.
 */

type AudioStateListener = (isPlaying: boolean, volume: number) => void;

class TacticalAudioEngine {
  private audioElement: HTMLAudioElement | null = null;
  private isPlaying = false;
  private volume = 0.55; // 0.0 - 1.0 default
  private listeners: Set<AudioStateListener> = new Set();
  private fadeInterval: number | null = null;

  private getAudio(): HTMLAudioElement {
    if (!this.audioElement) {
      const baseUrl = import.meta.env.BASE_URL || '/';
      const cleanBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
      const audioUrl = `${cleanBase}assets/audio/who_am_i_alarm.mp3`;

      this.audioElement = new Audio(audioUrl);
      this.audioElement.loop = true;
      this.audioElement.volume = this.volume;
      this.audioElement.preload = 'auto';

      this.audioElement.addEventListener('ended', () => {
        if (this.isPlaying && this.audioElement) {
          this.audioElement.currentTime = 0;
          this.audioElement.play().catch(() => {});
        }
      });

      this.audioElement.addEventListener('error', (err) => {
        console.warn('Audio notice:', err);
      });
    }
    return this.audioElement;
  }

  public async start(): Promise<boolean> {
    try {
      const audio = this.getAudio();
      if (this.fadeInterval) {
        clearInterval(this.fadeInterval);
        this.fadeInterval = null;
      }

      audio.volume = 0.05;
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        await playPromise;
      }

      this.isPlaying = true;
      this.notifyListeners();

      // Smooth fade-in
      const targetVol = this.volume;
      let cur = 0.05;
      this.fadeInterval = window.setInterval(() => {
        cur += 0.05;
        if (cur >= targetVol) {
          cur = targetVol;
          if (this.fadeInterval) {
            clearInterval(this.fadeInterval);
            this.fadeInterval = null;
          }
        }
        if (this.audioElement) {
          this.audioElement.volume = cur;
        }
      }, 50);

      return true;
    } catch (e) {
      console.warn('Autoplay error:', e);
      this.isPlaying = false;
      this.notifyListeners();
      return false;
    }
  }

  public stop(): void {
    if (!this.audioElement || !this.isPlaying) {
      this.isPlaying = false;
      this.notifyListeners();
      return;
    }

    if (this.fadeInterval) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }

    let cur = this.audioElement.volume;
    this.fadeInterval = window.setInterval(() => {
      cur -= 0.08;
      if (cur <= 0.02) {
        cur = 0;
        if (this.fadeInterval) {
          clearInterval(this.fadeInterval);
          this.fadeInterval = null;
        }
        if (this.audioElement) {
          this.audioElement.pause();
          this.audioElement.volume = this.volume;
        }
        this.isPlaying = false;
        this.notifyListeners();
      } else if (this.audioElement) {
        this.audioElement.volume = cur;
      }
    }, 40);
  }

  public toggle(): Promise<boolean> | void {
    if (this.isPlaying) {
      this.stop();
      return;
    }
    return this.start();
  }

  public setVolume(newVolume: number): void {
    this.volume = Math.max(0, Math.min(1, newVolume));
    if (this.audioElement && this.isPlaying) {
      this.audioElement.volume = this.volume;
    }
    this.notifyListeners();
  }

  public getVolume(): number {
    return this.volume;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public subscribe(listener: AudioStateListener): () => void {
    this.listeners.add(listener);
    listener(this.isPlaying, this.volume);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    this.listeners.forEach((fn) => {
      try {
        fn(this.isPlaying, this.volume);
      } catch {
        // ignore
      }
    });
  }
}

export const tacticalAudio = new TacticalAudioEngine();
