import { Platform } from 'react-native';
import { fetchTtsAudioBuffer } from './api';

export interface PlayableItem {
  key: string;
  text: string;
}

export interface PlaybackStatusSnapshot {
  isPlaying: boolean;
  isLoading: boolean;
  activeKey: string | null;
}

/**
 * Plays a single audio clip using Studio Neural MP3 from `/api/tts`.
 * Resolves when playback completes naturally or returns false if cancelled/errored.
 */
export class KhutbahAudioController {
  private playToken = 0;
  private abortController: AbortController | null = null;
  private nativePlayer: {
    play: () => void;
    pause: () => void;
    remove: () => void;
    addListener: (
      event: 'playbackStatusUpdate',
      cb: (status: { didJustFinish?: boolean; error?: string | null }) => void
    ) => { remove: () => void };
  } | null = null;
  private webAudio: HTMLAudioElement | null = null;
  private webObjectUrl: string | null = null;
  private tempNativeFile: { delete: () => void } | null = null;
  private onStateChange: (state: PlaybackStatusSnapshot) => void;

  constructor(onStateChange: (state: PlaybackStatusSnapshot) => void) {
    this.onStateChange = onStateChange;
  }

  public stop(): void {
    this.playToken += 1;
    this.cleanupActivePlayback();
    this.onStateChange({ isPlaying: false, isLoading: false, activeKey: null });
  }

  private cleanupActivePlayback(): void {
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.abortController = null;
    }

    if (this.nativePlayer) {
      try {
        this.nativePlayer.pause();
        this.nativePlayer.remove();
      } catch {
        // Ignore cleanup errors
      }
      this.nativePlayer = null;
    }

    if (this.webAudio) {
      try {
        this.webAudio.pause();
        this.webAudio.src = '';
      } catch {
        // Ignore cleanup errors
      }
      this.webAudio = null;
    }

    if (this.webObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(this.webObjectUrl);
      } catch {
        // Ignore
      }
      this.webObjectUrl = null;
    }

    if (this.tempNativeFile) {
      try {
        this.tempNativeFile.delete();
      } catch {
        // Ignore
      }
      this.tempNativeFile = null;
    }
  }

  public async playClip(
    serverUrl: string,
    text: string,
    language: string,
    activeKey: string
  ): Promise<'finished' | 'cancelled' | 'error'> {
    const clean = (text || '').trim();
    if (!clean) return 'finished';

    const myToken = ++this.playToken;
    this.cleanupActivePlayback();
    const controller = new AbortController();
    this.abortController = controller;

    this.onStateChange({ isPlaying: true, isLoading: true, activeKey });

    try {
      const arrayBuffer = await fetchTtsAudioBuffer(serverUrl, clean, language, controller.signal);
      if (myToken !== this.playToken) return 'cancelled';

      if (Platform.OS === 'web') {
        return await this.playOnWeb(arrayBuffer, myToken, activeKey);
      }
      return await this.playOnNative(arrayBuffer, myToken, activeKey);
    } catch (err) {
      if (myToken !== this.playToken) return 'cancelled';
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
      return 'error';
    }
  }

  public async playRemoteUrl(
    url: string,
    activeKey: string
  ): Promise<'finished' | 'cancelled' | 'error'> {
    const clean = (url || '').trim();
    if (!clean) return 'error';
    const myToken = ++this.playToken;
    this.cleanupActivePlayback();
    this.onStateChange({ isPlaying: true, isLoading: true, activeKey });

    try {
      if (Platform.OS === 'web') {
        if (typeof Audio === 'undefined') return 'error';
        return await new Promise((resolve) => {
          if (myToken !== this.playToken) {
            resolve('cancelled');
            return;
          }
          const audio = new Audio(clean);
          this.webAudio = audio;
          this.onStateChange({ isPlaying: true, isLoading: false, activeKey });
          const finish = (outcome: 'finished' | 'error') => {
            audio.onended = null;
            audio.onerror = null;
            resolve(myToken !== this.playToken ? 'cancelled' : outcome);
          };
          audio.onended = () => finish('finished');
          audio.onerror = () => finish('error');
          audio.play().catch(() => finish('error'));
        });
      }

      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createAudioPlayer, setAudioModeAsync } = require('expo-audio');
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'duckOthers',
        });
      } catch {}
      if (myToken !== this.playToken) return 'cancelled';

      return await new Promise((resolve) => {
        const player = createAudioPlayer({ uri: clean }, { updateInterval: 200 });
        this.nativePlayer = player;
        this.onStateChange({ isPlaying: true, isLoading: false, activeKey });

        let settled = false;
        const sub = player.addListener(
          'playbackStatusUpdate',
          (status: { didJustFinish?: boolean; error?: string | null }) => {
            if (settled) return;
            if (status.error) {
              settled = true;
              sub.remove();
              resolve(myToken !== this.playToken ? 'cancelled' : 'error');
            } else if (status.didJustFinish) {
              settled = true;
              sub.remove();
              resolve(myToken !== this.playToken ? 'cancelled' : 'finished');
            }
          }
        );
        player.play();
      });
    } catch {
      return myToken !== this.playToken ? 'cancelled' : 'error';
    }
  }

  private async playOnWeb(
    buffer: ArrayBuffer,
    token: number,
    activeKey: string
  ): Promise<'finished' | 'cancelled' | 'error'> {
    if (typeof Blob === 'undefined' || typeof Audio === 'undefined') return 'error';
    const blob = new Blob([buffer], { type: 'audio/mpeg' });
    const objUrl = URL.createObjectURL(blob);
    this.webObjectUrl = objUrl;

    return new Promise((resolve) => {
      if (token !== this.playToken) {
        resolve('cancelled');
        return;
      }
      const audio = new Audio(objUrl);
      this.webAudio = audio;
      this.onStateChange({ isPlaying: true, isLoading: false, activeKey });

      const finish = (outcome: 'finished' | 'error') => {
        audio.onended = null;
        audio.onerror = null;
        if (this.webObjectUrl === objUrl) {
          URL.revokeObjectURL(objUrl);
          this.webObjectUrl = null;
        }
        resolve(token !== this.playToken ? 'cancelled' : outcome);
      };

      audio.onended = () => finish('finished');
      audio.onerror = () => finish('error');
      audio.play().catch(() => finish('error'));
    });
  }

  private async playOnNative(
    buffer: ArrayBuffer,
    token: number,
    activeKey: string
  ): Promise<'finished' | 'cancelled' | 'error'> {
    // Lazy-require native-only modules so Expo Web & Node unit tests remain isolated
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createAudioPlayer, setAudioModeAsync } = require('expo-audio');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { File, Paths } = require('expo-file-system');

    // Always restore playback audio session so iOS routes TTS through main speaker
    // even after microphone recording (NoorPath Live Translate) used allowsRecording: true.
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'duckOthers',
      });
    } catch {
      // Proceed even if audio mode configuration is rejected
    }

    if (token !== this.playToken) return 'cancelled';

    const file = new File(Paths.cache, `noorpath_tts_${token}.mp3`);
    file.create({ overwrite: true });
    await file.write(new Uint8Array(buffer));
    this.tempNativeFile = file;

    if (token !== this.playToken) return 'cancelled';

    return new Promise((resolve) => {
      const player = createAudioPlayer({ uri: file.uri }, { updateInterval: 150 });
      this.nativePlayer = player;
      this.onStateChange({ isPlaying: true, isLoading: false, activeKey });

      let settled = false;
      const sub = player.addListener(
        'playbackStatusUpdate',
        (status: { didJustFinish?: boolean; error?: string | null }) => {
          if (settled) return;
          if (status.error) {
            settled = true;
            sub.remove();
            resolve(token !== this.playToken ? 'cancelled' : 'error');
          } else if (status.didJustFinish) {
            settled = true;
            sub.remove();
            resolve(token !== this.playToken ? 'cancelled' : 'finished');
          }
        }
      );

      player.play();
    });
  }
}
