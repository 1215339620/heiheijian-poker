import { isBigJoker, isBlackAce, isSmallJoker, RANK_LABELS, SUIT_NAMES } from '@shared/rules';
import type { EvaluatedCombo } from '@shared/types';

/**
 * 欢乐斗地主风格音频引擎（专为手机浏览器 + 桌面端优化）：
 * 1. 全局捕获首次 touchstart / pointerdown / click 自动解锁 iOS Safari / Android Chrome / 微信 AudioContext
 * 2. 87 条预录制普通话牌面语音（/voices/*.m4a），全部走 Web Audio API 解码播放，100% 兼容手机局域网 http:// 与微信浏览器
 * 3. 内置 DynamicsCompressor 总线 + 手机扬声器中高频增强，拍牌/炸弹与报牌语音清晰不互相掩盖
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private voiceCache = new Map<string, AudioBuffer>();
  private voiceLoading = new Map<string, Promise<AudioBuffer | null>>();
  private currentVoiceSource: AudioBufferSourceNode | null = null;
  private zhVoices: SpeechSynthesisVoice[] = [];
  private unlockListeners = new Set<(unlocked: boolean) => void>();
  public sfxMuted = false;
  public voiceMuted = false;

  constructor() {
    if (typeof window === 'undefined') return;

    if ('speechSynthesis' in window) {
      const loadVoices = () => {
        const all = window.speechSynthesis.getVoices();
        this.zhVoices = all.filter(
          (v) => v.lang.toLowerCase().startsWith('zh') || v.name.includes('Chinese')
        );
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // 在用户点击/触摸页面时自动解锁（切后台回来后再次点击也能自动恢复），已解锁时零开销跳过
    const handleGestureUnlock = () => {
      if (this.isUnlocked()) return;
      this.unlock();
    };
    window.addEventListener('touchstart', handleGestureUnlock, { capture: true, passive: true });
    window.addEventListener('pointerdown', handleGestureUnlock, { capture: true, passive: true });
    window.addEventListener('click', handleGestureUnlock, { capture: true, passive: true });
  }

  onUnlockChange(listener: (unlocked: boolean) => void): () => void {
    this.unlockListeners.add(listener);
    return () => this.unlockListeners.delete(listener);
  }

  private notifyUnlockState() {
    const unlocked = this.isUnlocked();
    for (const fn of this.unlockListeners) {
      fn(unlocked);
    }
  }

  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  private initContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // 动态压缩器 + 主音量总线：让手机外放更响亮清晰且不破音
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      const gain = this.ctx.createGain();
      gain.gain.value = 1.45;
      gain.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.masterGain = gain;

      // 独立语音通道，略微提亮确保手机外放报牌清晰
      const vGain = this.ctx.createGain();
      vGain.gain.value = 1.75;
      vGain.connect(compressor);
      this.voiceGain = vGain;

      this.ctx.onstatechange = () => {
        this.notifyUnlockState();
      };
    }

    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.5);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  /**
   * 必须在用户手势事件内调用，用于永久解锁 iOS Safari / 微信 / Android Chrome 音频上下文
   */
  unlock() {
    const ctx = this.initContext();
    if (!ctx) return;

    try {
      // iOS Safari 必须通过播放 1 采样静默 buffer 才能真正激活硬件音频会话
      const silentBuf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => this.notifyUnlockState())
        .catch(() => {});
    } else {
      this.notifyUnlockState();
    }
  }

  private withReadyContext(fn: (ctx: AudioContext, dest: AudioNode) => void) {
    if (this.sfxMuted) return;
    const ctx = this.initContext();
    if (!ctx || !this.masterGain) return;
    const dest = this.masterGain;

    if (ctx.state === 'running') {
      fn(ctx, dest);
    } else if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.notifyUnlockState();
          if (!this.sfxMuted && ctx.state === 'running') {
            fn(ctx, dest);
          }
        })
        .catch(() => {});
    }
  }

  /** 播放带滤波的噪声脉冲（模拟纸牌摩擦、拍桌、爆炸冲击波） */
  private playNoise(options: {
    duration: number;
    delay?: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    volume: number;
  }) {
    this.withReadyContext((ctx, dest) => {
      if (!this.noiseBuffer) return;
      const now = ctx.currentTime + (options.delay ?? 0);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = options.filterType ?? 'bandpass';
      filter.frequency.setValueAtTime(options.freqStart, now);
      if (options.freqEnd) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(40, options.freqEnd),
          now + options.duration
        );
      }
      filter.Q.value = options.q ?? 1.1;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(
        options.volume,
        now + Math.min(0.01, options.duration * 0.2)
      );
      gain.gain.exponentialRampToValueAtTime(0.0008, now + options.duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);

      src.start(now);
      src.stop(now + options.duration + 0.02);
    });
  }

  /** 播放带音高包络的振荡器 */
  private playTone(options: {
    type?: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    duration: number;
    delay?: number;
    volume: number;
  }) {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime + (options.delay ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = options.type ?? 'triangle';
      osc.frequency.setValueAtTime(options.freqStart, now);
      if (options.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, options.freqEnd),
          now + options.duration
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(
        options.volume,
        now + Math.min(0.008, options.duration * 0.25)
      );
      gain.gain.exponentialRampToValueAtTime(0.0008, now + options.duration);

      osc.connect(gain);
      gain.connect(dest);

      osc.start(now);
      osc.stop(now + options.duration + 0.02);
    });
  }

  /** 清脆纸牌点击选中 */
  playSelect() {
    this.playNoise({
      duration: 0.036,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 4200,
      volume: 0.24,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 980,
      freqEnd: 1460,
      duration: 0.04,
      volume: 0.1,
    });
  }

  /** 取消选牌 */
  playDeselect() {
    this.playNoise({
      duration: 0.032,
      filterType: 'bandpass',
      freqStart: 1600,
      freqEnd: 950,
      volume: 0.18,
    });
    this.playTone({
      type: 'sine',
      freqStart: 660,
      freqEnd: 430,
      duration: 0.04,
      volume: 0.08,
    });
  }

  /** 发牌连贯唰唰声 + 顺便预热高频语音包 */
  playDeal() {
    this.preloadCommonVoices();
    for (let i = 0; i < 6; i++) {
      this.playNoise({
        duration: 0.055,
        delay: i * 0.065,
        filterType: 'bandpass',
        freqStart: 2000 + i * 180,
        freqEnd: 950,
        q: 1.4,
        volume: 0.24,
      });
    }
  }

  private preloadCommonVoices() {
    const commonKeys = [
      'pass_0',
      'pass_1',
      'pass_2',
      'single_spades_14',
      'single_clubs_14',
      'single_joker_16',
      'single_joker_17',
      'mixed_510k',
      'four_bomb',
      'joker_bomb',
      'double_black_ace',
    ];
    for (const k of commonKeys) {
      void this.loadVoiceBuffer(k);
    }
  }

  private async loadVoiceBuffer(key: string): Promise<AudioBuffer | null> {
    const cached = this.voiceCache.get(key);
    if (cached) return cached;

    const existing = this.voiceLoading.get(key);
    if (existing) return existing;

    const ctx = this.initContext();
    if (!ctx) return null;

    const task = (async () => {
      try {
        const res = await fetch(`/voices/${key}.m4a`);
        if (!res.ok) return null;
        const arrayBuf = await res.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
        this.voiceCache.set(key, audioBuf);
        return audioBuf;
      } catch {
        return null;
      } finally {
        this.voiceLoading.delete(key);
      }
    })();

    this.voiceLoading.set(key, task);
    return task;
  }

  /**
   * 播放预录制普通话牌面语音（全手机浏览器 100% 可用），失败时回退到浏览器 speechSynthesis
   */
  playVoiceClip(key: string, fallbackText: string, seat = 0) {
    if (this.voiceMuted || typeof window === 'undefined') return;
    const ctx = this.initContext();
    if (!ctx || !this.voiceGain) {
      this.speakFallback(fallbackText, seat);
      return;
    }

    const startPlayback = async () => {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
          this.notifyUnlockState();
        }
        const buffer = await this.loadVoiceBuffer(key);
        if (!buffer || this.voiceMuted || ctx.state !== 'running' || !this.voiceGain) {
          if (!buffer && !this.voiceMuted) {
            this.speakFallback(fallbackText, seat);
          }
          return;
        }

        // 打断上一条未播完的报牌，防止快节奏出牌语音重叠
        if (this.currentVoiceSource) {
          try {
            this.currentVoiceSource.stop();
          } catch {
            // ignore
          }
          this.currentVoiceSource = null;
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        // 4 个座位轻微区分语速/音高，模拟不同牌友喊牌
        const rates = [1.0, 1.06, 0.94, 1.03];
        src.playbackRate.value = rates[seat % rates.length];
        src.connect(this.voiceGain);
        src.onended = () => {
          if (this.currentVoiceSource === src) {
            this.currentVoiceSource = null;
          }
        };
        this.currentVoiceSource = src;
        src.start(0);
      } catch {
        this.speakFallback(fallbackText, seat);
      }
    };

    void startPlayback();
  }

  /** 拟真纸牌啪嗒拍桌声（兼顾手机外放的中频脆响 + 桌面敲击感） */
  private cardSlap(delay = 0, intensity = 1) {
    // 纸片空气脆响（手机外放最清晰的频段）
    this.playNoise({
      duration: 0.06,
      delay,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 950,
      q: 0.85,
      volume: 0.36 * intensity,
    });
    // 中低音拍桌（320Hz -> 130Hz，手机喇叭也能听清！）
    this.playTone({
      type: 'triangle',
      freqStart: 320,
      freqEnd: 120,
      duration: 0.075,
      delay,
      volume: 0.28 * intensity,
    });
  }

  playSingle() {
    this.cardSlap(0, 1);
  }

  playPair() {
    this.cardSlap(0, 0.95);
    this.cardSlap(0.068, 1.08);
    this.playTone({
      type: 'triangle',
      freqStart: 620,
      freqEnd: 880,
      duration: 0.1,
      delay: 0.06,
      volume: 0.11,
    });
  }

  /** 过 / 不要：轻木鱼敲击 */
  playPass() {
    this.playTone({
      type: 'triangle',
      freqStart: 420,
      freqEnd: 250,
      duration: 0.12,
      volume: 0.16,
    });
    this.playNoise({
      duration: 0.045,
      filterType: 'bandpass',
      freqStart: 900,
      volume: 0.12,
    });
  }

  /** 轮到你出牌的清脆提示音 */
  playMyTurn() {
    this.playTone({ type: 'sine', freqStart: 659.25, duration: 0.09, delay: 0, volume: 0.12 });
    this.playTone({ type: 'sine', freqStart: 880, duration: 0.15, delay: 0.08, volume: 0.13 });
  }

  /** Lv.1 三条炸单：三连拍 + 冲击波 */
  playTriple() {
    this.cardSlap(0, 0.95);
    this.cardSlap(0.055, 1.05);
    this.cardSlap(0.11, 1.2);
    this.playTone({
      type: 'sawtooth',
      freqStart: 300,
      freqEnd: 580,
      duration: 0.2,
      delay: 0.09,
      volume: 0.12,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 220,
      freqEnd: 85,
      duration: 0.25,
      delay: 0.11,
      volume: 0.28,
    });
  }

  /** Lv.2 / Lv.6 5-10-K 炸弹（纯色带华丽铜管和弦） */
  play510K(isPure: boolean) {
    this.cardSlap(0, 1.15);
    this.playNoise({
      duration: isPure ? 0.55 : 0.36,
      delay: 0.04,
      filterType: 'bandpass',
      freqStart: isPure ? 1800 : 1400,
      freqEnd: 240,
      q: 0.7,
      volume: isPure ? 0.42 : 0.32,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 240,
      freqEnd: 75,
      duration: 0.42,
      delay: 0.04,
      volume: 0.32,
    });
    const notes = isPure ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((f, idx) => {
      this.playTone({
        type: 'triangle',
        freqStart: f,
        duration: isPure ? 0.3 : 0.2,
        delay: 0.06 + idx * 0.055,
        volume: isPure ? 0.16 : 0.12,
      });
    });
  }

  /** Lv.3 红黑尖 / Lv.4 四条炸弹：经典斗地主“哨音下坠 → 爆破轰鸣” */
  playClassicBomb() {
    // 1. 炮弹呼啸下坠
    this.playTone({
      type: 'sine',
      freqStart: 1050,
      freqEnd: 300,
      duration: 0.18,
      delay: 0,
      volume: 0.18,
    });
    // 2. 手机外放也能震感十足的中低频爆破
    this.playNoise({
      duration: 0.65,
      delay: 0.15,
      filterType: 'bandpass',
      freqStart: 1600,
      freqEnd: 200,
      q: 0.6,
      volume: 0.48,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 240,
      freqEnd: 65,
      duration: 0.52,
      delay: 0.15,
      volume: 0.38,
    });
    this.playTone({
      type: 'sawtooth',
      freqStart: 160,
      freqEnd: 68,
      duration: 0.36,
      delay: 0.16,
      volume: 0.18,
    });
  }

  /** Lv.5 双王炸：雷电裂空 + 双重爆破 + 强力和弦 */
  playJokerBomb() {
    this.playNoise({
      duration: 0.22,
      delay: 0,
      filterType: 'highpass',
      freqStart: 2800,
      freqEnd: 950,
      volume: 0.35,
    });
    this.playClassicBomb();
    [392, 523.25, 659.25, 783.99].forEach((f, idx) => {
      this.playTone({
        type: 'sawtooth',
        freqStart: f,
        duration: 0.36,
        delay: 0.16 + idx * 0.04,
        volume: 0.1,
      });
    });
  }

  /** Lv.7 双黑尖（黑黑尖）：全场最大王炸之王！雷鸣 + 重鼓 + 金色号角 */
  playDoubleBlackAce() {
    this.playNoise({
      duration: 0.25,
      delay: 0,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 750,
      volume: 0.38,
    });
    this.playNoise({
      duration: 0.88,
      delay: 0.1,
      filterType: 'bandpass',
      freqStart: 1900,
      freqEnd: 180,
      q: 0.6,
      volume: 0.5,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 260,
      freqEnd: 62,
      duration: 0.72,
      delay: 0.1,
      volume: 0.42,
    });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      this.playTone({
        type: 'sawtooth',
        freqStart: f,
        duration: 0.36,
        delay: 0.14 + idx * 0.06,
        volume: 0.11,
      });
    });
  }

  /** 收分：欢乐斗地主金币哗啦啦入袋声 */
  playPointSweep() {
    const freqs = [1318.5, 1567.98, 1760, 2093, 2637];
    freqs.forEach((f, idx) => {
      this.playTone({
        type: 'sine',
        freqStart: f,
        freqEnd: f * 1.03,
        duration: 0.17,
        delay: idx * 0.055,
        volume: 0.15,
      });
      this.playTone({
        type: 'triangle',
        freqStart: f * 2,
        duration: 0.09,
        delay: idx * 0.055,
        volume: 0.06,
      });
    });
  }

  /** 胜利号角 */
  playVictory() {
    const melody: Array<[number, number, number]> = [
      [523.25, 0, 0.13],
      [659.25, 0.11, 0.13],
      [783.99, 0.22, 0.13],
      [1046.5, 0.34, 0.35],
      [783.99, 0.52, 0.12],
      [1046.5, 0.64, 0.48],
    ];
    for (const [f, d, dur] of melody) {
      this.playTone({ type: 'triangle', freqStart: f, duration: dur, delay: d, volume: 0.17 });
      this.playTone({ type: 'sine', freqStart: f * 0.5, duration: dur, delay: d, volume: 0.1 });
    }
  }

  /** 失败音效 */
  playDefeat() {
    const notes: Array<[number, number, number]> = [
      [392, 0, 0.2],
      [369.99, 0.2, 0.2],
      [349.23, 0.4, 0.2],
      [311.13, 0.6, 0.55],
    ];
    for (const [f, d, dur] of notes) {
      this.playTone({
        type: 'sawtooth',
        freqStart: f,
        freqEnd: f * 0.96,
        duration: dur,
        delay: d,
        volume: 0.1,
      });
    }
  }

  /** 分数抵消平局音效 */
  playOffset() {
    this.playTone({ type: 'triangle', freqStart: 440, duration: 0.2, delay: 0, volume: 0.14 });
    this.playTone({ type: 'triangle', freqStart: 440, duration: 0.35, delay: 0.22, volume: 0.13 });
  }

  /** 浏览器内置 speechSynthesis 兜底 */
  private speakFallback(text: string, seat = 0) {
    if (this.voiceMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.25;
      const pitches = [1.02, 1.18, 0.88, 1.1];
      utter.pitch = pitches[seat % pitches.length];
      utter.volume = 0.9;
      if (this.zhVoices.length > 0) {
        utter.voice = this.zhVoices[seat % this.zhVoices.length];
      }
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore
    }
  }

  /** 根据出牌牌型统一播放对应音效 + 真人普通话报牌语音 */
  playComboFeedback(combo: EvaluatedCombo | null, seat: number) {
    if (!combo) {
      this.playPass();
      const idx = seat % 3;
      const passLines = ['不要', '过', '要不起'];
      this.playVoiceClip(`pass_${idx}`, passLines[idx], seat);
      return;
    }

    switch (combo.type) {
      case 'SINGLE': {
        const card = combo.cards[0];
        if (isBlackAce(card)) {
          this.playSingle();
          this.playTone({
            type: 'triangle',
            freqStart: 660,
            freqEnd: 990,
            duration: 0.16,
            delay: 0.03,
            volume: 0.15,
          });
          this.playVoiceClip(
            `single_${card.suit}_14`,
            card.suit === 'spades' ? '黑桃尖！' : '梅花尖！',
            seat
          );
        } else if (isBigJoker(card)) {
          this.playSingle();
          this.playVoiceClip('single_joker_17', '大王！', seat);
        } else if (isSmallJoker(card)) {
          this.playSingle();
          this.playVoiceClip('single_joker_16', '小王！', seat);
        } else {
          this.playSingle();
          const rankName = card.rank === 14 ? '尖' : RANK_LABELS[card.rank];
          this.playVoiceClip(
            `single_${card.suit}_${card.rank}`,
            `${SUIT_NAMES[card.suit]}${rankName}`,
            seat
          );
        }
        break;
      }

      case 'PAIR': {
        this.playPair();
        const rankName =
          combo.primaryRank === 14
            ? '尖'
            : RANK_LABELS[combo.primaryRank as keyof typeof RANK_LABELS];
        this.playVoiceClip(`pair_${combo.primaryRank}`, `对${rankName}`, seat);
        break;
      }

      case 'TRIPLE': {
        this.playTriple();
        const rankName =
          combo.primaryRank === 14
            ? '尖'
            : RANK_LABELS[combo.primaryRank as keyof typeof RANK_LABELS];
        this.playVoiceClip(`triple_${combo.primaryRank}`, `三条${rankName}！`, seat);
        break;
      }

      case 'MIXED_510K': {
        this.play510K(false);
        this.playVoiceClip('mixed_510k', '五十K！', seat);
        break;
      }

      case 'RED_BLACK_ACE': {
        this.playClassicBomb();
        this.playVoiceClip('red_black_ace', '红黑尖！', seat);
        break;
      }

      case 'FOUR_OF_A_KIND': {
        this.playClassicBomb();
        this.playVoiceClip('four_bomb', '炸弹！', seat);
        break;
      }

      case 'JOKER_BOMB': {
        this.playJokerBomb();
        this.playVoiceClip('joker_bomb', '王炸！', seat);
        break;
      }

      case 'PURE_510K': {
        this.play510K(true);
        const suitKey = combo.suit ?? 'spades';
        const suitName = combo.suit ? SUIT_NAMES[combo.suit] : '';
        this.playVoiceClip(`pure_510k_${suitKey}`, `纯色${suitName}五十K！`, seat);
        break;
      }

      case 'DOUBLE_BLACK_ACE': {
        this.playDoubleBlackAce();
        this.playVoiceClip('double_black_ace', '黑黑尖！', seat);
        break;
      }
    }
  }
}

export const soundFx = new SoundEngine();
