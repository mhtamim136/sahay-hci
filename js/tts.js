/**
 * Bangla Text-to-Speech controller (Section 6.5).
 *
 * - Handles asynchronous voiceschanged loading.
 * - Prefers bn-BD voices, then any bn* voice (e.g. bn-IN).
 * - Explicit state machine (loading | ready | speaking | unavailable | error | done)
 *   so missing or failing voices never freeze scanning.
 * - Supports pre-recorded phrase audio fallback for Phrase Board (Phase 4).
 */

export function formatShortVoiceLabel(voice) {
  if (!voice) return "";
  const rawName = String(voice.name || "").trim();
  const lang = String(voice.lang || "").trim();
  const cleaned = rawName
    .replace(/^Microsoft\s+/i, "")
    .replace(/^Google\s+/i, "")
    .replace(/\s*Online\s*\(Natural\)\s*/gi, " ")
    .replace(/\s*-\s*Bangla\s*\([^)]+\)/gi, "")
    .replace(/\s*-\s*Bengali\s*\([^)]+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || rawName;
  const suffix = lang ? ` (${lang})` : "";
  const full = `${base}${suffix}`;
  return full.length > 28 ? `${base.slice(0, 18).trim()}…${suffix}` : full;
}

export class BanglaTTS {
  constructor({
    synth = typeof window !== "undefined" ? window.speechSynthesis : null,
    UtteranceCtor = typeof window !== "undefined" ? window.SpeechSynthesisUtterance : null,
    AudioCtor = typeof window !== "undefined" ? window.Audio : null,
    onStateChange = null,
    preferredVoiceURI = "",
    rate = 0.92,
  } = {}) {
    this.synth = synth;
    this.UtteranceCtor = UtteranceCtor;
    this.AudioCtor = AudioCtor;
    this.onStateChange = onStateChange;
    this.preferredVoiceURI = preferredVoiceURI;
    this.rate = rate;

    this.voices = [];
    this.banglaVoices = [];
    this.state = this.synth ? "loading" : "unavailable";
    this.lastError = "";
    this._safetyTimer = null;
    this._loadTimer = null;
    this._speakTimer = null;
    this._activeAudio = null;
    this._voicesHandler = () => this.refreshVoices();

    if (this.synth) {
      // Initial silent scan so constructor never triggers external callbacks before instance assignment
      this._scanVoices({ finalCheck: false, emit: false });
      if (typeof this.synth.addEventListener === "function") {
        this.synth.addEventListener("voiceschanged", this._voicesHandler);
      } else {
        this.synth.onvoiceschanged = this._voicesHandler;
      }
      // If voices remain empty briefly, settle to unavailable after 1.5s unless populated
      this._loadTimer = setTimeout(() => {
        if (this.state === "loading") {
          this.refreshVoices({ finalCheck: true });
        }
      }, 1500);
    }
  }

  setPreferredVoiceURI(uri) {
    this.preferredVoiceURI = uri || "";
  }

  _scanVoices({ finalCheck = false, emit = true } = {}) {
    if (!this.synth) {
      if (emit) this._setState("unavailable");
      else this.state = "unavailable";
      return [];
    }
    const all = this.synth.getVoices ? this.synth.getVoices() : [];
    this.voices = Array.isArray(all) ? all : [];
    this.banglaVoices = this.voices.filter((v) =>
      String(v.lang || "").toLowerCase().startsWith("bn")
    );

    if (this.banglaVoices.length > 0) {
      clearTimeout(this._loadTimer);
      if (this.state !== "speaking") {
        if (emit) this._setState("ready");
        else this.state = "ready";
      }
    } else if (finalCheck || this.voices.length > 0) {
      clearTimeout(this._loadTimer);
      if (emit) this._setState("unavailable");
      else this.state = "unavailable";
    }
    return this.banglaVoices;
  }

  refreshVoices({ finalCheck = false } = {}) {
    return this._scanVoices({ finalCheck, emit: true });
  }

  getBestVoice() {
    if (this.banglaVoices.length === 0) return null;

    if (this.preferredVoiceURI) {
      const exact = this.banglaVoices.find((v) => v.voiceURI === this.preferredVoiceURI);
      if (exact) return exact;
    }

    const bd = this.banglaVoices.find((v) =>
      String(v.lang || "").toLowerCase().startsWith("bn-bd")
    );
    return bd || this.banglaVoices[0];
  }

  getStatusSummary() {
    const voice = this.getBestVoice();
    return {
      state: this.state,
      hasBanglaVoice: Boolean(voice),
      voiceName: voice ? `${voice.name} (${voice.lang})` : "",
      shortVoiceName: voice ? formatShortVoiceLabel(voice) : "",
      banglaVoices: this.banglaVoices,
    };
  }

  stop() {
    clearTimeout(this._safetyTimer);
    clearTimeout(this._speakTimer);
    this._speakTimer = null;
    if (this._activeAudio) {
      try {
        this._activeAudio.pause();
      } catch {
        // Ignore pause error
      }
      this._activeAudio = null;
    }
    if (this.synth && typeof this.synth.cancel === "function") {
      try {
        this.synth.cancel();
      } catch {
        // Ignore cancel error
      }
    }
    if (this.state === "speaking") {
      this._setState(this.banglaVoices.length ? "ready" : "unavailable");
    }
  }

  speak(rawText) {
    const text = String(rawText || "").trim();
    if (!text) {
      return {
        ok: false,
        reason: "empty",
        message: "বলার মতো কোনো লেখা নেই — আগে কিছু লিখুন।",
      };
    }

    const needsCancelDelay = Boolean(this.synth && (this.synth.speaking || this.synth.pending));
    this.stop();

    if (this.banglaVoices.length === 0) {
      this._scanVoices({ finalCheck: true, emit: false });
    }
    const voice = this.getBestVoice();
    if (!this.synth || !this.UtteranceCtor || !voice) {
      this._setState("unavailable");
      return {
        ok: false,
        reason: "unavailable",
        message:
          "এই ডিভাইসে বাংলা স্পিচ ভয়েস পাওয়া যায়নি (বাংলা কণ্ঠস্বর ইনস্টল করা নেই)।",
      };
    }

    try {
      const utt = new this.UtteranceCtor(text);
      utt.voice = voice;
      utt.lang = voice.lang || "bn-BD";
      utt.rate = this.rate;

      this._setState("speaking", { text, voice: voice.name });

      const finish = (nextState, errMsg = "") => {
        clearTimeout(this._safetyTimer);
        this.lastError = errMsg;
        this._setState(nextState, { text, error: errMsg });
      };

      utt.onend = () => finish("done");
      utt.onerror = (ev) => {
        const code = String(ev?.error || "tts_error");
        // Cancel/interrupt during rapid re-speak is expected, not a playback failure
        if (code === "canceled" || code === "interrupted") {
          finish(this.banglaVoices.length ? "ready" : "unavailable");
          return;
        }
        finish("error", code);
      };

      // Guard against browser engines that occasionally fail to fire onend
      const maxWait = Math.max(8000, text.length * 400);
      this._safetyTimer = setTimeout(() => {
        if (this.state === "speaking") {
          finish("done");
        }
      }, maxWait);

      if (needsCancelDelay) {
        this._speakTimer = setTimeout(() => {
          this._speakTimer = null;
          try {
            if (typeof this.synth.resume === "function") this.synth.resume();
            this.synth.speak(utt);
          } catch (e) {
            finish("error", e?.message || "tts_exception");
          }
        }, 60);
      } else {
        if (typeof this.synth.resume === "function") this.synth.resume();
        this.synth.speak(utt);
      }
      return { ok: true, voice: voice.name, lang: voice.lang };
    } catch (err) {
      this._setState("error", { error: err?.message || "tts_exception" });
      return {
        ok: false,
        reason: "error",
        message: "স্পিচ চালু করতে সমস্যা হয়েছে।",
      };
    }
  }

  /**
   * Phrase-audio helper (Section 6.5): plays pre-recorded audio if present,
   * otherwise falls back seamlessly to speechSynthesis.
   */
  async playPhraseAudio(audioPath, fallbackText) {
    if (audioPath && this.AudioCtor) {
      try {
        this.stop();
        const audio = new this.AudioCtor(audioPath);
        this._activeAudio = audio;
        this._setState("speaking", { text: fallbackText, audioPath });
        await audio.play();
        audio.onended = () => {
          this._activeAudio = null;
          this._setState("done", { text: fallbackText });
        };
        return { ok: true, via: "audio" };
      } catch {
        this._activeAudio = null;
      }
    }
    return this.speak(fallbackText);
  }

  destroy() {
    clearTimeout(this._loadTimer);
    clearTimeout(this._safetyTimer);
    this.stop();
    if (this.synth && typeof this.synth.removeEventListener === "function") {
      this.synth.removeEventListener("voiceschanged", this._voicesHandler);
    }
  }

  _setState(nextState, meta = {}) {
    this.state = nextState;
    if (typeof this.onStateChange === "function") {
      this.onStateChange(nextState, meta);
    }
  }
}
