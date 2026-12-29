// RALLYGON co-driver (штурман): distance-triggered pace notes with Web Speech voice callouts.
import { speechLocale } from '../i18n/translations.js';

const hasSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export class Codriver {
  constructor(notes, onNote) {
    this.notes = notes || [];
    this.onNote = onNote;
    this.lang = 'ru';
    this.voiceEnabled = true;
    this.volume = 0.9;
    this.rate = 1.18;
    this.pointer = 0;
    this._voice = null;
    this.lastNote = null;
    this.lastNoteAt = -10;
    if (hasSpeech()) {
      const pickVoice = () => {
        const voices = window.speechSynthesis.getVoices();
        const prefix = (this.lang || 'en').slice(0, 2);
        this._voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix)) || null;
      };
      pickVoice();
      window.speechSynthesis.onvoiceschanged = pickVoice;
    }
  }

  setLanguage(lang) {
    this.lang = lang;
    if (hasSpeech()) {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const prefix = (lang || 'en').slice(0, 2);
      this._voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix)) || null;
    }
  }

  resetFrom(s = 0) {
    this.pointer = this.notes.findIndex((n) => n.s > s - 18);
    if (this.pointer < 0) this.pointer = this.notes.length;
    this.lastNote = null;
  }

  speak(text) {
    if (!this.voiceEnabled || !hasSpeech()) return;
    const synth = window.speechSynthesis;
    // a fresh urgent callout replaces any stale one, like a real co-driver talking over
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechLocale(this.lang);
    if (this._voice) u.voice = this._voice;
    u.rate = Math.min(1.8, Math.max(0.6, this.rate || 1.18)); // rally navigator cadence
    u.pitch = 0.92;
    u.volume = Math.min(1, Math.max(0, this.volume));
    synth.speak(u);
  }

  /** Advance trigger zones. `s` = car arc-length position, `speedMs` current speed. */
  update(s, speedMs, now) {
    // how far ahead the co-driver calls the note (bigger at speed — rally drivers call early)
    const lookahead = 30 + Math.abs(speedMs) * 1.75;
    while (this.pointer < this.notes.length) {
      const note = this.notes[this.pointer];
      if (s >= note.s - lookahead) {
        this.pointer++;
        const text = note.text[this.lang] || note.text.en;
        this.lastNote = note;
        this.lastNoteAt = now ?? performance.now() / 1000;
        if (this.onNote) this.onNote(note, text);
        this.speak(text);
      } else {
        break;
      }
    }
  }
}
