(function () {
  var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var SOLFA = ["ド", "ド#", "レ", "レ#", "ミ", "ファ", "ファ#", "ソ", "ソ#", "ラ", "ラ#", "シ"];
  var BLACK_PC = { 1: true, 3: true, 6: true, 8: true, 10: true };
  var TOLERANCE = {
    tight: { ok: 18, near: 40, okHold: 24, nearHold: 48 },
    normal: { ok: 25, near: 50, okHold: 32, nearHold: 58 },
    wide: { ok: 40, near: 75, okHold: 48, nearHold: 85 }
  };
  var LEVEL_HOLD_MS = 280;
  var GUIDE_ONSET_MAX_MS = 100;
  var LEVEL_TOP = {
    "sharp-far": "12%",
    "sharp-near": "31%",
    ok: "50%",
    "flat-near": "69%",
    "flat-far": "88%"
  };
  var GAUGE_SPAN_CENTS = 100;
  var GAUGE_SMOOTH_MS = 180;
  var GAUGE_JUMP_MS = 70;
  var GAUGE_JUMP_CENTS = 45;
  var WINDOW = 4096;
  var DETECT_OPTS = { minHz: 55, maxHz: 1100, rmsGate: 0.0025 };
  var STABLE_MS = 55;
  var SILENCE_MS = 150;
  var RESUME_MS = 160;
  var JUMP_CENTS = 35;
  var TRAIL_MS = 8000;
  var PX_PER_MS = 0.08;
  var PLAYHEAD_X = 0.5;
  var START_MIDI = 41;
  var END_MIDI = 84;
  var TONIC_MIN = 48;
  var TONIC_MAX = 72;
  var SCALE_UP = [0, 2, 4, 5, 7];
  var MAJOR_PCS = [0, 2, 4, 5, 7, 9, 11];
  var LEAP_LOW = [1, 2, 3, 4];
  var LEAP_MID = [5, 6, 7, 8];
  var LEAP_HIGH = [9, 10, 11, 12];
  var SECTION_GAP_MS = 2000;
  var SPEEDS = { slower: 2400, slow: 1200, normal: 600, fast: 400 };
  var CUE_NOTE_MS = 1000;
  var CUE_GAP_MS = 1000;
  var SKEW_MS = { early: 50, normal: 0, late: -50 };
  var HIC_MIDI = 72;
  var HIC_BASE_MIN = START_MIDI + 12;
  var HIC_BASE_MAX = END_MIDI;
  var PATTERNS = [
    { id: "scale-up", label: "音階 下→上→下" },
    { id: "scale-down", label: "音階 上→下→上" },
    { id: "leap-up", label: "半音往復 低いほうから" },
    { id: "leap-down", label: "半音往復 高いほうから" },
    { id: "leap-hic-down", label: "半音往復 高いド mid2B→mid2C" },
    { id: "leap-hic-up", label: "半音往復 高いド mid2C→mid2B" }
  ];
  var LABEL_KEY = "piano-pitch-label";
  var MIC_KEY = "piano-pitch-mic";
  var SPEED_KEY = "piano-pitch-speed";
  var VOLUME_KEY = "piano-pitch-volume";
  var SKEW_KEY = "piano-pitch-skew";
  var TOLERANCE_KEY = "piano-pitch-tolerance";
  var PATTERN_KEY = "piano-pitch-pattern";
  var SONG_KEY = "piano-pitch-song";
  var INTERVAL_KEY = "piano-pitch-interval";
  var INTERVAL_SIZE_KEY = "piano-pitch-interval-size";
  var INTERVAL_MIN_KEY = "piano-pitch-interval-min";
  var BAR_SIZE_KEY = "piano-pitch-bar-size";
  var BAR_SIZE = {
    sm: { min: 180, ratio: 0.3, max: 260 },
    mid: { min: 220, ratio: 0.4, max: 360 },
    lg: { min: 280, ratio: 0.5, max: 480 },
    xl: { min: 360, ratio: 0.62, max: 640 }
  };
  var GUIDE_BAR_H = 14;
  var INTERVAL_FONT = { sm: 13, mid: 16, lg: 20 };
  var SCRIPT_BUFFER = 4096;

  function cssVar(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  function cssRgba(name, alpha, fallbackRgb) {
    var rgb = cssVar(name, fallbackRgb);
    return "rgba(" + rgb + ", " + alpha + ")";
  }

  var labelMode = "letter";
  var tonic = 60;
  var speed = "normal";
  var volume = 1;
  var outputGain = null;
  var skew = "normal";
  var patternId = "scale-up";
  var hicBase = HIC_MIDI;
  var song = null;
  var songShift = 0;
  var phraseIndex = -1;
  var tolerance = "wide";
  var intervalOn = true;
  var intervalSize = "mid";
  var intervalMin = 3;
  var barSize = "mid";
  var centsOk = TOLERANCE.wide.ok;
  var centsNear = TOLERANCE.wide.near;
  var centsOkHold = TOLERANCE.wide.okHold;
  var centsNearHold = TOLERANCE.wide.nearHold;
  var playing = false;
  var playToken = 0;
  var playMark = null;
  var activePlayToken = 0;
  var guideNotes = [];
  var timers = [];
  var voices = [];
  var audioCtx = null;
  var micStream = null;
  var micProc = null;
  var micSource = null;
  var micSilent = null;
  var micOn = false;
  var micMuted = false;
  var micRequest = null;
  var sampleBuf = new Float32Array(WINDOW);
  var samplePos = 0;
  var trail = [];
  var rafId = 0;
  var lastDetect = null;
  var gaugeLevel = null;
  var pendingLevel = null;
  var pendingLevelSince = 0;
  var heldNearest = null;
  var heldMidi = null;
  var guideJudgeId = "";
  var guideHeldMidi = null;
  var guideHeard = false;
  var guideOnsetUntil = 0;
  var pendingMidi = null;
  var pendingSince = 0;
  var silenceSince = 0;
  var voiceResumeSince = 0;
  var uiPaused = false;
  var keysByMidi = {};
  var sustainMidi = null;
  var sustainVoice = null;
  var sungMidi = null;

  var nowEl = document.getElementById("pitch-now");
  var gaugeEl = document.getElementById("pitch-gauge");
  var needleEl = document.getElementById("pitch-needle");
  var liveEl = document.getElementById("pitch-live");
  var horizontalGauge = !!document.querySelector(".page-pitch2");
  var gaugeCents = null;
  var gaugeCentsAt = 0;
  var canvas = document.getElementById("pitch-scroll");
  var ctx2d = canvas.getContext("2d");
  var keyboardEl = document.getElementById("keyboard");
  var wrapEl = document.getElementById("keyboard-wrap");
  var btnMic = document.getElementById("btn-mic");
  var btnMicStart = document.getElementById("btn-mic-start");
  var btnMicSkip = document.getElementById("btn-mic-skip");
  var micStartBackdrop = document.getElementById("mic-start-backdrop");
  var micStartStatus = document.getElementById("mic-start-status");
  var micSelect = document.getElementById("mic-select");
  var btnSettings = document.getElementById("btn-settings");
  var btnSettingsClose = document.getElementById("btn-settings-close");
  var settingsDialog = document.getElementById("settings-dialog");
  var settingsBackdrop = document.getElementById("settings-backdrop");
  var volumeRange = document.getElementById("volume-range");
  var volumeValue = document.getElementById("volume-value");
  var btnPlay = document.getElementById("btn-play");
  var playingNameEl = document.getElementById("playing-name");
  var playingKeyEl = document.getElementById("playing-key");
  var shiftSignEl = document.getElementById("shift-sign");
  var shiftNumEl = document.getElementById("shift-num");
  var btnScaleLower = document.getElementById("btn-scale-lower");
  var btnScaleHigher = document.getElementById("btn-scale-higher");
  var btnSemiLower = document.getElementById("btn-semi-lower");
  var btnSemiHigher = document.getElementById("btn-semi-higher");
  var btnOctLower = document.getElementById("btn-oct-lower");
  var btnOctHigher = document.getElementById("btn-oct-higher");
  var btnPattern = document.getElementById("btn-pattern");
  var btnSong = document.getElementById("btn-song");
  var songFile = document.getElementById("song-file");
  var phraseRow = document.getElementById("phrase-row");
  var phraseSelect = document.getElementById("phrase-select");
  var btnPhrasePrev = document.getElementById("btn-phrase-prev");
  var btnPhraseNext = document.getElementById("btn-phrase-next");
  var patternMenu = document.getElementById("pattern-menu");
  var preferredMicId = "";

  try {
    preferredMicId = localStorage.getItem(MIC_KEY) || "";
  } catch (e) {
    preferredMicId = "";
  }

  function isBlack(midi) {
    return BLACK_PC[midi % 12] === true;
  }

  function noteLetter(midi) {
    var m = Math.round(midi);
    return NOTE_NAMES[((m % 12) + 12) % 12];
  }

  function noteReg(midi) {
    var m = Math.round(midi);
    if (m < 48) return "low";
    if (m < 60) return "mid1";
    if (m < 72) return "mid2";
    if (m < 84) return "hi";
    return "hihi";
  }

  function karaokeLetter(midi) {
    return noteReg(midi) + noteLetter(midi);
  }

  function karaokeSolfa(midi) {
    var m = Math.round(midi);
    var pc = ((m % 12) + 12) % 12;
    return noteReg(midi) + " の" + SOLFA[pc];
  }

  function formatNote(midi) {
    var letter = karaokeLetter(midi);
    var solfa = karaokeSolfa(midi);
    if (labelMode === "solfa") return solfa;
    if (labelMode === "both") return letter + "　" + solfa;
    return letter;
  }

  function stableNearest(midi) {
    var rounded = Math.round(midi);
    if (heldNearest == null) {
      heldNearest = rounded;
      return heldNearest;
    }
    var centsFromHeld = (midi - heldNearest) * 100;
    if (Math.abs(centsFromHeld) < 52) return heldNearest;
    heldNearest = rounded;
    return heldNearest;
  }

  function centsLevel(cents, prev) {
    var a = Math.abs(cents);
    var side = cents < 0 ? "flat" : "sharp";
    if (prev === "ok") {
      if (a <= centsOkHold) return "ok";
      if (a <= centsNear) return side + "-near";
      return side + "-far";
    }
    if (prev === "flat-near" || prev === "sharp-near") {
      if (a <= centsOk) return "ok";
      if (a <= centsNearHold) {
        if (cents === 0) return prev;
        return side + "-near";
      }
      return side + "-far";
    }
    if (prev === "flat-far" || prev === "sharp-far") {
      if (a <= centsOk) return "ok";
      if (a <= centsNear) return side + "-near";
      return side + "-far";
    }
    if (a <= centsOk) return "ok";
    if (a <= centsNear) return side + "-near";
    return side + "-far";
  }

  function applyTolerance(next) {
    var t = TOLERANCE[next] || TOLERANCE.wide;
    centsOk = t.ok;
    centsNear = t.near;
    centsOkHold = t.okHold;
    centsNearHold = t.nearHold;
    syncPitchZone();
  }

  function syncPitchZone() {
    if (!horizontalGauge || !gaugeEl) return;
    var pct = (centsOk / GAUGE_SPAN_CENTS) * 100;
    gaugeEl.style.setProperty("--pitch-zone", pct + "%");
  }

  function placeNeedle(top) {
    if (!needleEl) return;
    needleEl.style.top = top;
  }

  function placeLive(cents) {
    if (!liveEl) return;
    if (horizontalGauge) {
      var x = Math.max(-GAUGE_SPAN_CENTS, Math.min(GAUGE_SPAN_CENTS, cents));
      liveEl.style.left = 50 + (x / GAUGE_SPAN_CENTS) * 50 + "%";
      return;
    }
    var y = Math.max(-50, Math.min(50, cents));
    liveEl.style.top = 50 - (y / 50) * 50 + "%";
  }

  function resetGaugeCents() {
    gaugeCents = null;
    gaugeCentsAt = 0;
  }

  function smoothGaugeCents(cents, now) {
    if (!horizontalGauge) return cents;
    if (gaugeCents == null) {
      gaugeCents = cents;
      gaugeCentsAt = now;
      return cents;
    }
    var dt = now - gaugeCentsAt;
    if (dt < 0) dt = 0;
    if (dt > 120) dt = 120;
    gaugeCentsAt = now;
    var tau = Math.abs(cents - gaugeCents) >= GAUGE_JUMP_CENTS ? GAUGE_JUMP_MS : GAUGE_SMOOTH_MS;
    var weight = 1 - Math.exp(-dt / tau);
    gaugeCents = gaugeCents + (cents - gaugeCents) * weight;
    return gaugeCents;
  }

  function stabilizeLevel(rawLevel, now, holdMs, guideKey) {
    var hold = holdMs == null ? LEVEL_HOLD_MS : holdMs;
    if (gaugeLevel == null) {
      gaugeLevel = rawLevel;
      pendingLevel = null;
      pendingLevelSince = 0;
      return gaugeLevel;
    }
    if (rawLevel === gaugeLevel) {
      pendingLevel = null;
      pendingLevelSince = 0;
      return gaugeLevel;
    }
    if (pendingLevel !== rawLevel) {
      pendingLevel = rawLevel;
      pendingLevelSince = now;
      if (hold > 0) return gaugeLevel;
    }
    if (now - pendingLevelSince >= hold) {
      var from = pendingLevelSince;
      var next = pendingLevel;
      gaugeLevel = next;
      pendingLevel = null;
      pendingLevelSince = 0;
      var i;
      for (i = 0; i < trail.length; i++) {
        if (trail[i].t < from) continue;
        if (guideKey && trail[i].guideKey !== guideKey) continue;
        trail[i].level = next;
      }
    }
    return gaugeLevel;
  }

  function guideKeyOf(guide) {
    return guide.token + ":" + guide.t0 + ":" + guide.midi;
  }

  function guideOnsetMs(guide) {
    var dur = guide.t1 - guide.t0;
    var onset = GUIDE_ONSET_MAX_MS;
    if (onset > dur * 0.45) onset = dur * 0.45;
    if (onset < 30) onset = 30;
    return onset;
  }

  function guideLevelHoldMs(guide) {
    var dur = guide.t1 - guide.t0;
    if (dur <= 280) return 40;
    if (dur <= 480) return 60;
    return 90;
  }

  function closeGuideJudge() {
    if (!guideJudgeId) return;
    guideJudgeId = "";
    guideHeldMidi = null;
    guideHeard = false;
    guideOnsetUntil = 0;
    pendingLevel = null;
    pendingLevelSince = 0;
  }

  function openGuideJudge(guide) {
    var key = guideKeyOf(guide);
    if (key === guideJudgeId) return;
    closeGuideJudge();
    guideJudgeId = key;
    gaugeLevel = null;
    pendingLevel = null;
    pendingLevelSince = 0;
    heldNearest = null;
    guideOnsetUntil = guide.t0 + guideOnsetMs(guide);
  }

  function midiAgainstGuide(rawMidi) {
    if (guideHeldMidi == null) {
      guideHeldMidi = rawMidi;
      return rawMidi;
    }
    if (Math.abs(rawMidi - guideHeldMidi) * 100 > 60) {
      guideHeldMidi = rawMidi;
      return rawMidi;
    }
    guideHeldMidi = guideHeldMidi * 0.4 + rawMidi * 0.6;
    return guideHeldMidi;
  }

  function hzToMidi(hz) {
    return 69 + 12 * Math.log(hz / 440) / Math.LN2;
  }

  function applyAudioSession(forMic) {
    if (!navigator.audioSession) return;
    try {
      // iOS Safariは、playback や play-and-record のままだと、スマホで流れている再生が止まる。
      // マイクの許可画面を出す直前だけ play-and-record にし、それ以外は ambient で他の再生と混ぜる。
      navigator.audioSession.type = forMic ? "play-and-record" : "ambient";
    } catch (e) {}
  }

  function ensureAudio(forMic) {
    applyAudioSession(!!forMic);
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function pianoOut() {
    var ctx = ensureAudio();
    if (!outputGain || outputGain.context !== ctx) {
      outputGain = ctx.createGain();
      outputGain.gain.value = volume;
      outputGain.connect(ctx.destination);
    }
    return outputGain;
  }

  function startLiveNote(midi) {
    var ctx = ensureAudio();
    var now = ctx.currentTime;
    var freq = 440 * Math.pow(2, (midi - 69) / 12);
    var master = ctx.createGain();
    var filter = ctx.createBiquadFilter();
    var partials = [
      { mul: 1, amp: 0.5, detune: 0 },
      { mul: 2, amp: 0.2, detune: -3 },
      { mul: 3, amp: 0.09, detune: 4 },
      { mul: 4, amp: 0.035, detune: -2 },
      { mul: 5, amp: 0.018, detune: 3 }
    ];
    var oscs = [];

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(3800, freq * 5.5 + 800), now);
    filter.Q.setValueAtTime(0.55, now);

    partials.forEach(function (partial) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * partial.mul, now);
      osc.detune.setValueAtTime(partial.detune, now);
      gain.gain.value = partial.amp;
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      oscs.push(osc);
    });

    filter.connect(master);
    master.connect(pianoOut());
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(0.15, now + 0.07);
    master.gain.linearRampToValueAtTime(0.11, now + 0.55);

    return { oscs: oscs, filter: filter, master: master };
  }

  function stopLiveNote(voice) {
    if (!audioCtx || !voice) return;
    var now = audioCtx.currentTime;
    try {
      voice.master.gain.cancelScheduledValues(now);
      voice.master.gain.setValueAtTime(voice.master.gain.value, now);
      voice.master.gain.linearRampToValueAtTime(0, now + 0.2);
      voice.oscs.forEach(function (osc) {
        osc.stop(now + 0.24);
      });
    } catch (e) {}
  }

  function setSustainHighlight(midi, on) {
    var el = keysByMidi[midi];
    if (!el) return;
    el.classList.toggle("is-sustain", on);
  }

  function stopSustain() {
    if (sustainMidi != null) {
      setSustainHighlight(sustainMidi, false);
      stopLiveNote(sustainVoice);
      sustainMidi = null;
      sustainVoice = null;
    }
  }

  function toggleSustain(midi) {
    if (sustainMidi === midi) {
      stopSustain();
      return;
    }
    stopSustain();
    sustainVoice = startLiveNote(midi);
    sustainMidi = midi;
    setSustainHighlight(midi, true);
  }

  function sequenceScaleUp() {
    var up = SCALE_UP;
    var down = up.slice().reverse();
    return up.concat(down.slice(1));
  }

  function sequenceScaleDown() {
    var up = SCALE_UP;
    var down = up.slice().reverse();
    return down.concat(up.slice(1));
  }

  function pushLeapSection(events, base, targets, noteMs, longMs) {
    var i;
    for (i = 0; i < targets.length; i++) {
      events.push({ midi: base, durationMs: noteMs, guide: true });
      events.push({ midi: base + targets[i], durationMs: noteMs, guide: true });
    }
    events.push({ midi: base, durationMs: longMs, guide: true });
  }

  function hicPattern() {
    return patternId === "leap-hic-down" || patternId === "leap-hic-up";
  }

  function patternBase() {
    return hicPattern() ? hicBase : tonic;
  }

  function signedLeaps(list, sign) {
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) out.push(list[i] * sign);
    return out;
  }

  function pushLeapRun(events, base, sign, noteMs, longMs) {
    pushLeapSection(events, base, signedLeaps(LEAP_LOW, sign), noteMs, longMs);
    events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
    pushLeapSection(events, base, signedLeaps(LEAP_MID, sign), noteMs, longMs);
    events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
    pushLeapSection(events, base, signedLeaps(LEAP_HIGH, sign), noteMs, longMs);
  }

  function pushLeapRunFromFar(events, base, sign, noteMs, longMs) {
    pushLeapSection(events, base, signedLeaps(LEAP_HIGH.slice().reverse(), sign), noteMs, longMs);
    events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
    pushLeapSection(events, base, signedLeaps(LEAP_MID.slice().reverse(), sign), noteMs, longMs);
    events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
    pushLeapSection(events, base, signedLeaps(LEAP_LOW.slice().reverse(), sign), noteMs, longMs);
  }

  function buildPatternEvents() {
    var noteMs = SPEEDS[speed] || SPEEDS.normal;
    var longMs = noteMs * 2;
    var events = [];
    var semis;
    var i;

    if (patternId === "scale-down") {
      semis = sequenceScaleDown();
      for (i = 0; i < semis.length; i++) {
        events.push({ midi: tonic + semis[i], durationMs: noteMs, guide: true });
      }
      return events;
    }

    if (patternId === "leap-up") {
      pushLeapRun(events, tonic, 1, noteMs, longMs);
      return events;
    }

    if (patternId === "leap-down") {
      pushLeapSection(events, tonic, LEAP_HIGH.slice().reverse(), noteMs, longMs);
      events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
      pushLeapSection(events, tonic, LEAP_MID.slice().reverse(), noteMs, longMs);
      events.push({ midi: null, durationMs: SECTION_GAP_MS, guide: false });
      pushLeapSection(events, tonic, LEAP_LOW.slice().reverse(), noteMs, longMs);
      return events;
    }

    if (patternId === "leap-hic-down") {
      pushLeapRun(events, hicBase, -1, noteMs, longMs);
      return events;
    }

    if (patternId === "leap-hic-up") {
      pushLeapRunFromFar(events, hicBase, -1, noteMs, longMs);
      return events;
    }

    semis = sequenceScaleUp();
    for (i = 0; i < semis.length; i++) {
      events.push({ midi: tonic + semis[i], durationMs: noteMs, guide: true });
    }
    return events;
  }

  function firstPatternMidi(events) {
    var i;
    for (i = 0; i < events.length; i++) {
      if (events[i].midi != null) return events[i].midi;
    }
    return tonic;
  }

  function patternMeta(id) {
    if (id === "song" && song) return { id: "song", label: song.title };
    var i;
    for (i = 0; i < PATTERNS.length; i++) {
      if (PATTERNS[i].id === id) return PATTERNS[i];
    }
    return PATTERNS[0];
  }

  function songMode() {
    return patternId === "song" && song && song.notes.length > 0;
  }

  function parseSong(data) {
    if (typeof data === "string") data = JSON.parse(data);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("オブジェクトではない");
    }
    if (!Array.isArray(data.notes) || !data.notes.length) {
      throw new Error("notes がない");
    }
    var title = typeof data.title === "string" && data.title ? data.title : "無題";
    var notes = data.notes.map(function (n, i) {
      if (!n || typeof n !== "object") throw new Error((i + 1) + "音目がオブジェクトではない");
      var midi = Number(n.midi);
      var startMs = Number(n.startMs);
      var durationMs = Number(n.durationMs);
      if (!Number.isFinite(midi) || midi < 0 || midi > 127) {
        throw new Error((i + 1) + "音目の midi が 0〜127 ではない");
      }
      if (!Number.isFinite(startMs) || startMs < 0) {
        throw new Error((i + 1) + "音目の startMs が 0 以上ではない");
      }
      if (!Number.isFinite(durationMs) || durationMs <= 0) {
        throw new Error((i + 1) + "音目の durationMs が正の数ではない");
      }
      return {
        midi: Math.round(midi),
        startMs: startMs,
        durationMs: durationMs
      };
    });
    notes.sort(function (a, b) {
      return a.startMs - b.startMs;
    });
    var phrases = parsePhrases(data.phrases);
    var bpm = Number(data.bpm);
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) bpm = 120;
    var songData = { title: title, notes: notes, bpm: Math.round(bpm) };
    if (typeof data.fileName === "string" && data.fileName) songData.fileName = data.fileName;
    if (phrases.length) songData.phrases = phrases;
    return songData;
  }

  function parsePhrases(raw) {
    if (!Array.isArray(raw)) return [];
    var list = [];
    raw.forEach(function (p) {
      if (!p || typeof p !== "object") return;
      var name = typeof p.name === "string" ? p.name.trim() : "";
      var startMs = Number(p.startMs);
      var endMs = Number(p.endMs);
      if (!name) return;
      if (!Number.isFinite(startMs) || startMs < 0) return;
      if (!Number.isFinite(endMs) || endMs <= startMs) return;
      list.push({ name: name, startMs: startMs, endMs: endMs });
    });
    list.sort(function (a, b) {
      return a.startMs - b.startMs || a.endMs - b.endMs;
    });
    var out = [];
    list.forEach(function (p) {
      if (out.length >= 99) return;
      if (out.length && p.startMs <= out[out.length - 1].startMs) return;
      out.push(p);
    });
    return out;
  }

  function selectedPhrase() {
    if (!song || !Array.isArray(song.phrases)) return null;
    if (phraseIndex < 0 || phraseIndex >= song.phrases.length) return null;
    return song.phrases[phraseIndex];
  }

  function songPlayNotes() {
    if (!song) return [];
    var phrase = selectedPhrase();
    if (!phrase) return song.notes;
    return song.notes.filter(function (n) {
      return n.startMs >= phrase.startMs && n.startMs < phrase.endMs;
    });
  }

  function songPlayBase() {
    var playNotes = songPlayNotes();
    var head = playNotes.length ? playNotes[0] : song.notes[0];
    return head.midi + songShift;
  }

  function refreshPhraseSelect() {
    var phrases = song && Array.isArray(song.phrases) ? song.phrases : [];
    var show = songMode() && phrases.length > 0;
    if (phraseRow) phraseRow.hidden = !show;
    if (!show) return;
    if (phraseIndex >= phrases.length) phraseIndex = -1;
    var signature = phrases.map(function (p) {
      return p.name + "\t" + p.startMs + "\t" + p.endMs;
    }).join("\n");
    if (phraseSelect.dataset.signature !== signature) {
      phraseSelect.dataset.signature = signature;
      phraseSelect.innerHTML = "";
      var all = document.createElement("option");
      all.value = "all";
      all.textContent = "全部";
      phraseSelect.appendChild(all);
      phrases.forEach(function (p, i) {
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = p.name;
        phraseSelect.appendChild(opt);
      });
    }
    phraseSelect.value = phraseIndex < 0 ? "all" : String(phraseIndex);
    btnPhrasePrev.disabled = phraseIndex < 0;
    btnPhraseNext.disabled = phraseIndex >= phrases.length - 1;
    syncPhraseDrop();
  }

  function syncPhraseDrop() {
    var dropBtn = document.getElementById("phrase-drop-btn");
    var menu = document.getElementById("phrase-drop-menu");
    var label = document.getElementById("phrase-drop-label");
    if (!dropBtn || !menu || !phraseSelect) return;
    var selected = phraseSelect.options[phraseSelect.selectedIndex];
    if (label) label.textContent = selected ? selected.textContent : "全部";
    if (menu.dataset.signature !== (phraseSelect.dataset.signature || "")) {
      menu.dataset.signature = phraseSelect.dataset.signature || "";
      menu.innerHTML = "";
      Array.prototype.forEach.call(phraseSelect.options, function (opt) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "phrase-drop-option";
        item.setAttribute("role", "option");
        item.dataset.value = opt.value;
        item.textContent = opt.textContent;
        item.addEventListener("click", function () {
          phraseSelect.value = opt.value;
          phraseSelect.dispatchEvent(new Event("change"));
          closePhraseDrop();
        });
        menu.appendChild(item);
      });
    }
    Array.prototype.forEach.call(menu.children, function (item) {
      var on = item.dataset.value === phraseSelect.value;
      item.classList.toggle("is-on", on);
      item.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function openPhraseDrop() {
    var menu = document.getElementById("phrase-drop-menu");
    var dropBtn = document.getElementById("phrase-drop-btn");
    if (!menu || !dropBtn) return;
    syncPhraseDrop();
    menu.hidden = false;
    dropBtn.setAttribute("aria-expanded", "true");
  }

  function closePhraseDrop() {
    var menu = document.getElementById("phrase-drop-menu");
    var dropBtn = document.getElementById("phrase-drop-btn");
    if (!menu || !dropBtn) return;
    menu.hidden = true;
    dropBtn.setAttribute("aria-expanded", "false");
  }

  function applyPhraseIndex(next) {
    var count = song && Array.isArray(song.phrases) ? song.phrases.length : 0;
    if (!Number.isInteger(next) || next < 0 || next >= count) next = -1;
    if (next === phraseIndex) return false;
    phraseIndex = next;
    if (playing) stopPlayback();
    updateTransposeButtons();
    updateTonicMark();
    updatePlayButton();
    return true;
  }

  function rememberSong() {
    try {
      localStorage.setItem(SONG_KEY, JSON.stringify(song));
    } catch (e) {}
  }

  function speedRate() {
    return (SPEEDS[speed] || SPEEDS.normal) / SPEEDS.normal;
  }

  function songBpm() {
    var bpm = song && Number(song.bpm);
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) return 120;
    return bpm;
  }

  function quarterNoteMs() {
    return 60000 / songBpm();
  }

  function songEvents() {
    var rate = speedRate();
    var lead = quarterNoteMs() * rate;
    var phrase = selectedPhrase();
    var origin = phrase ? phrase.startMs : 0;
    return songPlayNotes().map(function (n) {
      return {
        midi: n.midi + songShift,
        startMs: (n.startMs - origin) * rate + lead,
        durationMs: n.durationMs * rate,
        guide: true
      };
    }).filter(function (n) {
      return n.midi >= 0 && n.midi <= 127 && n.durationMs > 0;
    });
  }

  function songBounds(extra) {
    var notes = songPlayNotes();
    if (!notes.length) return { min: -1, max: 128 };
    var min = 127;
    var max = 0;
    notes.forEach(function (n) {
      var m = n.midi + songShift + extra;
      if (m < min) min = m;
      if (m > max) max = m;
    });
    return { min: min, max: max };
  }

  function songFileLabel() {
    var label = "";
    if (song && typeof song.fileName === "string" && song.fileName) label = song.fileName;
    else if (song && song.title) label = song.title;
    if (label && document.querySelector(".page-pitch2")) label = label.replace(/\.json$/i, "");
    return label;
  }

  function showShift(n) {
    var value = Math.round(Number(n));
    if (!isFinite(value)) value = 0;
    if (playingKeyEl) playingKeyEl.classList.add("is-shift");
    if (shiftSignEl) {
      shiftSignEl.textContent = value > 0 ? "+" : value < 0 ? "-" : "±";
      shiftSignEl.dataset.sign = value > 0 ? "plus" : value < 0 ? "minus" : "pm";
    }
    if (shiftNumEl) shiftNumEl.textContent = String(Math.abs(value));
  }

  var keySizerEl = playingKeyEl ? playingKeyEl.querySelector(".pitch-key-sizer") : null;
  var keySizerCache = "";

  function widestNoteLabel() {
    if (!playingKeyEl || !keySizerEl) return;
    var cs = getComputedStyle(playingKeyEl);
    var cacheKey = labelMode + "|" + cs.font + "|" + cs.letterSpacing + "|" + cs.fontWeight;
    if (keySizerCache === cacheKey && keySizerEl.textContent) return;
    keySizerCache = cacheKey;
    var probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.whiteSpace = "nowrap";
    probe.style.font = cs.font;
    probe.style.fontWeight = cs.fontWeight;
    probe.style.fontSize = cs.fontSize;
    probe.style.fontFamily = cs.fontFamily;
    probe.style.letterSpacing = cs.letterSpacing;
    document.body.appendChild(probe);
    var best = "";
    var bestW = -1;
    var midi;
    for (midi = TONIC_MIN; midi <= END_MIDI; midi++) {
      probe.textContent = formatNote(midi);
      var w = probe.offsetWidth;
      if (w > bestW) {
        bestW = w;
        best = probe.textContent;
      }
    }
    probe.remove();
    keySizerEl.textContent = best;
  }

  function showKeyText(text) {
    if (playingKeyEl) playingKeyEl.classList.remove("is-shift");
    if (shiftSignEl) {
      shiftSignEl.textContent = "";
      delete shiftSignEl.dataset.sign;
    }
    widestNoteLabel();
    if (shiftNumEl) shiftNumEl.textContent = text || "";
  }

  function updatePlayButton() {
    var action = playing ? "停止" : "再生";
    btnPlay.setAttribute("aria-label", action);
    btnPlay.title = action;
    if (songMode()) {
      if (playingNameEl) playingNameEl.textContent = songFileLabel();
      showShift(songShift);
    } else {
      if (playingNameEl) playingNameEl.textContent = patternLabel(patternId);
      showKeyText(formatNote(patternBase()));
    }
    refreshPhraseSelect();
    btnPlay.classList.toggle("is-playing", playing);
    btnPlay.setAttribute("aria-pressed", playing ? "true" : "false");
  }

  function updateTonicMark() {
    var mark = patternBase();
    if (songMode()) mark = songPlayBase();
    Object.keys(keysByMidi).forEach(function (key) {
      keysByMidi[key].classList.toggle("is-start", Number(key) === mark);
    });
  }

  function majorDegreeIndex(midi) {
    var pc = ((midi % 12) + 12) % 12;
    var i;
    var best = 0;
    var bestDist = 12;
    for (i = 0; i < MAJOR_PCS.length; i++) {
      var d = Math.abs(MAJOR_PCS[i] - pc);
      if (d > 6) d = 12 - d;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function tonicFromDegree(oct, degIdx) {
    var idx = degIdx;
    var o = oct;
    while (idx < 0) {
      idx += 7;
      o -= 1;
    }
    while (idx >= 7) {
      idx -= 7;
      o += 1;
    }
    return o * 12 + MAJOR_PCS[idx];
  }

  function nextScaleTonic(dir) {
    var deg = majorDegreeIndex(tonic);
    var oct = Math.floor(tonic / 12);
    var pc = ((tonic % 12) + 12) % 12;
    if (MAJOR_PCS[deg] !== pc) {
      var snapped = tonicFromDegree(oct, deg);
      oct = Math.floor(snapped / 12);
      deg = majorDegreeIndex(snapped);
    }
    return tonicFromDegree(oct, deg + dir);
  }

  function nextScaleFrom(base, dir) {
    var saved = tonic;
    tonic = base;
    var next = nextScaleTonic(dir);
    tonic = saved;
    return next;
  }

  function updateTransposeButtons() {
    if (hicPattern()) {
      var hicScaleDown = nextScaleFrom(hicBase, -1);
      var hicScaleUp = nextScaleFrom(hicBase, 1);
      btnScaleLower.disabled = hicScaleDown < HIC_BASE_MIN;
      btnScaleHigher.disabled = hicScaleUp > HIC_BASE_MAX;
      btnSemiLower.disabled = hicBase - 1 < HIC_BASE_MIN;
      btnSemiHigher.disabled = hicBase + 1 > HIC_BASE_MAX;
      btnOctLower.disabled = hicBase - 12 < HIC_BASE_MIN;
      btnOctHigher.disabled = hicBase + 12 > HIC_BASE_MAX;
      return;
    }
    if (songMode()) {
      var semiDown = songBounds(-1);
      var semiUp = songBounds(1);
      var octDown = songBounds(-12);
      var octUp = songBounds(12);
      btnSemiLower.disabled = semiDown.min < 0;
      btnSemiHigher.disabled = semiUp.max > 127;
      btnOctLower.disabled = octDown.min < 0;
      btnOctHigher.disabled = octUp.max > 127;
      var base = songPlayBase();
      var saved = tonic;
      tonic = base;
      var scaleDown = base + (nextScaleTonic(-1) - base);
      var scaleUp = base + (nextScaleTonic(1) - base);
      tonic = saved;
      btnScaleLower.disabled = songBounds(scaleDown - base).min < 0;
      btnScaleHigher.disabled = songBounds(scaleUp - base).max > 127;
      return;
    }
    var scaleDown = nextScaleTonic(-1);
    var scaleUp = nextScaleTonic(1);
    btnScaleLower.disabled = scaleDown < TONIC_MIN;
    btnScaleHigher.disabled = scaleUp > TONIC_MAX;
    btnSemiLower.disabled = tonic - 1 < TONIC_MIN;
    btnSemiHigher.disabled = tonic + 1 > TONIC_MAX;
    btnOctLower.disabled = tonic - 12 < TONIC_MIN;
    btnOctHigher.disabled = tonic + 12 > TONIC_MAX;
  }

  function highlightGuide(midi) {
    var list = [];
    if (Array.isArray(midi)) list = midi;
    else if (midi != null) list = [midi];
    Object.keys(keysByMidi).forEach(function (key) {
      keysByMidi[key].classList.remove("is-on");
    });
    var last = null;
    list.forEach(function (m) {
      var el = keysByMidi[m];
      if (!el) return;
      el.classList.add("is-on");
      last = el;
    });
    if (last) ensureKeyVisible(last);
  }

  function stopVoices() {
    var ctx = audioCtx;
    var now = ctx ? ctx.currentTime : 0;
    voices.forEach(function (voice) {
      try {
        voice.master.gain.cancelScheduledValues(now);
        voice.master.gain.setValueAtTime(voice.master.gain.value, now);
        voice.master.gain.linearRampToValueAtTime(0, now + 0.03);
        voice.sine.stop(now + 0.04);
        voice.tri.stop(now + 0.04);
      } catch (e) {}
    });
    voices = [];
  }

  function stopPlayback() {
    if (playing && playMark && audioCtx) {
      playMark.contentMs += (audioCtx.currentTime - playMark.audioTime) * 1000;
      playMark.audioTime = audioCtx.currentTime;
    }
    playToken += 1;
    playing = false;
    timers.forEach(function (id) {
      clearTimeout(id);
    });
    timers = [];
    stopVoices();
    highlightGuide(null);
    dropUnplayedGuides(performance.now());
    updatePlayButton();
  }

  function scheduleNote(ctx, midi, start, duration) {
    var freq = 440 * Math.pow(2, (midi - 69) / 12);
    var sine = ctx.createOscillator();
    var tri = ctx.createOscillator();
    var sineGain = ctx.createGain();
    var triGain = ctx.createGain();
    var master = ctx.createGain();

    sine.type = "sine";
    tri.type = "triangle";
    sine.frequency.setValueAtTime(freq, start);
    tri.frequency.setValueAtTime(freq, start);
    sineGain.gain.value = 0.72;
    triGain.gain.value = 0.16;

    var attack = 0.018;
    var release = 0.045;
    var peak = 0.2;
    master.gain.setValueAtTime(0, start);
    master.gain.linearRampToValueAtTime(peak, start + attack);
    master.gain.setValueAtTime(peak, start + duration - release);
    master.gain.linearRampToValueAtTime(0, start + duration);

    sine.connect(sineGain);
    tri.connect(triGain);
    sineGain.connect(master);
    triGain.connect(master);
    master.connect(pianoOut());

    sine.start(start);
    tri.start(start);
    sine.stop(start + duration + 0.02);
    tri.stop(start + duration + 0.02);

    voices.push({ sine: sine, tri: tri, master: master });
  }

  function detectLagMs() {
    var sr = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 48000;
    var base = ((SCRIPT_BUFFER + WINDOW * 0.5) / sr) * 1000;
    return base + (SKEW_MS[skew] || 0);
  }

  function audioOutputLagSec(ctx) {
    var lag = 0;
    if (typeof ctx.baseLatency === "number") lag += ctx.baseLatency;
    if (typeof ctx.outputLatency === "number") lag += ctx.outputLatency;
    return lag;
  }

  function wallFromAudio(ctx, audioTime) {
    return performance.now() + (audioTime - ctx.currentTime) * 1000;
  }

  function dropUnplayedGuides(now) {
    var kept = [];
    var i;
    for (i = 0; i < guideNotes.length; i++) {
      var note = guideNotes[i];
      if (note.t1 <= now) {
        kept.push(note);
      } else if (note.t0 < now) {
        kept.push({
          midi: note.midi,
          t0: note.t0,
          t1: now,
          token: note.token,
          melody: note.melody
        });
      }
    }
    guideNotes = kept;
  }

  function noteHoldSec(durationMs) {
    var sec = durationMs / 1000;
    var hold = sec - 0.03;
    if (hold < 0.12) hold = sec * 0.88;
    return hold;
  }

  function patternTimeline() {
    var events = buildPatternEvents();
    var cueMidi = firstPatternMidi(events);
    var items = [];
    var t = CUE_NOTE_MS + CUE_GAP_MS;
    items.push({ midi: cueMidi, startMs: 0, durationMs: CUE_NOTE_MS, guide: false, melody: false });
    events.forEach(function (ev) {
      if (ev.durationMs > 0) {
        items.push({
          midi: ev.midi,
          startMs: t,
          durationMs: ev.durationMs,
          guide: !!ev.guide && ev.midi != null,
          melody: false
        });
      }
      t += ev.durationMs || 0;
    });
    return items;
  }

  function playFrom(fromMs) {
    var ctx = ensureAudio();
    stopSustain();
    guideNotes = [];
    stopPlayback();
    var token = playToken;
    activePlayToken = token;
    playing = true;
    updatePlayButton();
    if (songMode()) playTimeline(ctx, token, songEvents(), fromMs || 0);
    else playTimeline(ctx, token, patternTimeline(), fromMs || 0);
  }

  function playScale() {
    playFrom(0);
  }

  function rewindPlay() {
    var ctx = ensureAudio();
    var nowMs = 0;
    if (playMark) {
      if (playing) nowMs = playMark.contentMs + (ctx.currentTime - playMark.audioTime) * 1000;
      else nowMs = playMark.contentMs;
    }
    playFrom(Math.max(0, nowMs - 5000));
  }

  function playTimeline(ctx, token, events, fromMs) {
    if (!fromMs || fromMs < 0) fromMs = 0;
    var hearLag = audioOutputLagSec(ctx);
    var origin = ctx.currentTime + 0.05;
    playMark = { audioTime: origin, contentMs: fromMs };
    var onCount = {};
    var endAt = origin;
    var pastKeep = 15000;

    function shown() {
      return Object.keys(onCount).map(function (key) {
        return Number(key);
      });
    }

    events.forEach(function (ev) {
      if (ev.midi == null || !(ev.durationMs > 0)) return;
      var noteStart = ev.startMs;
      var noteEnd = ev.startMs + ev.durationMs;
      if (noteEnd <= fromMs - pastKeep) return;
      if (noteEnd > fromMs) {
        var audibleStart = Math.max(noteStart, fromMs);
        var start = origin + (audibleStart - fromMs) / 1000;
        var durSec = (noteEnd - audibleStart) / 1000;
        if (durSec > 0.02) scheduleNote(ctx, ev.midi, start, noteHoldSec(noteEnd - audibleStart));
        if (start + durSec > endAt) endAt = start + durSec;
        (function (midi, audioStart, audioEnd) {
          timers.push(
            setTimeout(function () {
              if (token !== playToken) return;
              onCount[midi] = (onCount[midi] || 0) + 1;
              highlightGuide(shown());
            }, Math.max(0, (audioStart - ctx.currentTime) * 1000))
          );
          timers.push(
            setTimeout(function () {
              if (token !== playToken) return;
              onCount[midi] -= 1;
              if (onCount[midi] <= 0) delete onCount[midi];
              highlightGuide(shown());
            }, Math.max(0, (audioEnd - ctx.currentTime) * 1000))
          );
        })(ev.midi, start, start + durSec);
      }
      if (ev.guide !== false) {
        guideNotes.push({
          midi: ev.midi,
          t0: wallFromAudio(ctx, origin + (noteStart - fromMs) / 1000 + hearLag),
          t1: wallFromAudio(ctx, origin + (noteEnd - fromMs) / 1000 + hearLag),
          token: token,
          melody: ev.melody !== false
        });
      }
    });
    pruneGuideNotes(performance.now());

    timers.push(
      setTimeout(function () {
        if (token !== playToken) return;
        if (playMark && audioCtx) {
          playMark.contentMs += (audioCtx.currentTime - playMark.audioTime) * 1000;
          playMark.audioTime = audioCtx.currentTime;
        }
        playing = false;
        highlightGuide(null);
        updatePlayButton();
      }, Math.max(0, (endAt - ctx.currentTime) * 1000 + 40))
    );
  }

  function guideAt(at, midi, token) {
    var best = null;
    var bestDist = Infinity;
    var i;
    for (i = 0; i < guideNotes.length; i++) {
      var note = guideNotes[i];
      if (token != null && note.token !== token) continue;
      if (at < note.t0 || at >= note.t1) continue;
      var dist = midi == null ? -note.midi : Math.abs(midi - note.midi);
      if (dist < bestDist) {
        best = note;
        bestDist = dist;
      }
    }
    return best;
  }

  function activeGuide(at, midi) {
    if (!playing || !guideNotes.length) return null;
    return guideAt(at, midi, activePlayToken);
  }

  function scrollPastMs() {
    var width = canvas.width;
    if (width < 2 && canvas.parentElement) width = canvas.parentElement.clientWidth;
    if (width < 2) width = 640;
    return (width * PLAYHEAD_X + 32) / PX_PER_MS;
  }

  function pruneGuideNotes(now) {
    var cutoff = now - scrollPastMs();
    var i = 0;
    while (i < guideNotes.length) {
      if (guideNotes[i].t1 < cutoff) guideNotes.splice(i, 1);
      else i += 1;
    }
  }

  var SPEED_ORDER = ["slower", "slow", "normal", "fast"];

  function speedText(id) {
    var n = SPEEDS.normal / (SPEEDS[id] || SPEEDS.normal);
    var rounded = Math.round(n * 100) / 100;
    var text = rounded.toFixed(2);
    if (text.charAt(text.length - 1) === "0") text = rounded.toFixed(1);
    return text + "x";
  }

  function contentNowMs() {
    if (!playMark || !audioCtx) return 0;
    if (!playing) return playMark.contentMs;
    return playMark.contentMs + (audioCtx.currentTime - playMark.audioTime) * 1000;
  }

  function musicalNow() {
    var nowMs = contentNowMs();
    var lead = CUE_NOTE_MS + CUE_GAP_MS;
    if (songMode()) return nowMs / speedRate();
    if (nowMs <= lead) return nowMs;
    return lead + (nowMs - lead) / speedRate();
  }

  function contentFromMusical(musical) {
    var lead = CUE_NOTE_MS + CUE_GAP_MS;
    if (songMode()) return musical * speedRate();
    if (musical <= lead) return musical;
    return lead + (musical - lead) * speedRate();
  }

  var BAR_THEME_KEY = "piano-pitch2-bar";
  var BAR_THEMES = {
    purple: 1,
    ink: 1,
    navy: 1,
    blue: 1,
    green: 1,
    wine: 1,
    brown: 1,
    slate: 1,
    "purple-fade": 1,
    magenta: 1,
    "blue-purple": 1,
    teal: 1,
    "green-teal": 1,
    sunset: 1,
    charcoal: 1,
    night: 1
  };

  function setBarTheme(id) {
    var page = document.querySelector(".page-pitch2");
    if (!page) return;
    if (!BAR_THEMES[id]) id = "purple";
    page.setAttribute("data-bar", id);
    var surround = getComputedStyle(page).getPropertyValue("--pitch2-from").trim();
    if (surround) {
      document.documentElement.style.backgroundColor = surround;
      document.body.style.backgroundColor = surround;
      var themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) themeMeta.setAttribute("content", surround);
    }
    document.querySelectorAll("[data-bar-theme]").forEach(function (btn) {
      var on = btn.getAttribute("data-bar-theme") === id;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(BAR_THEME_KEY, id);
    } catch (e) {}
  }

  function updateSpeedUi() {
    var el = document.getElementById("speed-readout");
    if (el) el.textContent = speedText(speed);
    var index = SPEED_ORDER.indexOf(speed);
    var slowerBtn = document.getElementById("btn-speed-slower");
    var fasterBtn = document.getElementById("btn-speed-faster");
    if (slowerBtn) slowerBtn.disabled = index <= 0;
    if (fasterBtn) fasterBtn.disabled = index < 0 || index >= SPEED_ORDER.length - 1;
  }

  function setSpeed(next) {
    if (!SPEEDS[next]) return;
    if (speed === next) {
      updateSpeedUi();
      return;
    }
    var wasPlaying = playing;
    var musical = wasPlaying ? musicalNow() : 0;
    speed = next;
    document.querySelectorAll("[data-speed]").forEach(function (btn) {
      var on = btn.getAttribute("data-speed") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    updateSpeedUi();
    try {
      localStorage.setItem(SPEED_KEY, next);
    } catch (e) {}
    if (wasPlaying) playFrom(Math.max(0, contentFromMusical(musical)));
  }

  function stepSpeed(dir) {
    var index = SPEED_ORDER.indexOf(speed);
    if (index < 0) index = SPEED_ORDER.indexOf("normal");
    var next = SPEED_ORDER[index + dir];
    if (!next) return;
    setSpeed(next);
  }

  function setVolume(next) {
    var n = Math.round(Number(next));
    if (!isFinite(n)) return;
    n = Math.max(0, Math.min(100, n));
    volume = n / 100;
    if (volumeRange) {
      volumeRange.value = String(n);
      volumeRange.setAttribute("aria-valuenow", String(n));
    }
    if (volumeValue) volumeValue.textContent = String(n);
    if (outputGain && audioCtx) {
      var now = audioCtx.currentTime;
      outputGain.gain.cancelScheduledValues(now);
      outputGain.gain.setValueAtTime(outputGain.gain.value, now);
      outputGain.gain.linearRampToValueAtTime(volume, now + 0.03);
    }
    try {
      localStorage.setItem(VOLUME_KEY, String(n));
    } catch (e) {}
  }

  function setSkew(next) {
    if (skew === next) return;
    if (!SKEW_MS.hasOwnProperty(next)) return;
    skew = next;
    document.querySelectorAll("[data-skew]").forEach(function (btn) {
      var on = btn.getAttribute("data-skew") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(SKEW_KEY, next);
    } catch (e) {}
  }

  function setTolerance(next) {
    if (tolerance === next) return;
    if (!TOLERANCE[next]) return;
    tolerance = next;
    applyTolerance(next);
    document.querySelectorAll("[data-tolerance]").forEach(function (btn) {
      var on = btn.getAttribute("data-tolerance") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(TOLERANCE_KEY, next);
    } catch (e) {}
  }

  function setIntervalOn(next) {
    if (next !== "on" && next !== "off") return;
    var on = next === "on";
    if (intervalOn === on) return;
    intervalOn = on;
    document.querySelectorAll("[data-interval]").forEach(function (btn) {
      var active = btn.getAttribute("data-interval") === next;
      btn.classList.toggle("is-on", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
    try {
      localStorage.setItem(INTERVAL_KEY, next);
    } catch (e) {}
  }

  function setIntervalSize(next) {
    if (!INTERVAL_FONT[next]) return;
    if (intervalSize === next) return;
    intervalSize = next;
    document.querySelectorAll("[data-interval-size]").forEach(function (btn) {
      var on = btn.getAttribute("data-interval-size") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(INTERVAL_SIZE_KEY, next);
    } catch (e) {}
  }

  function setIntervalMin(next) {
    var n = Number(next);
    if (n !== 1 && n !== 2 && n !== 3) return;
    if (intervalMin === n) return;
    intervalMin = n;
    document.querySelectorAll("[data-interval-min]").forEach(function (btn) {
      var on = Number(btn.getAttribute("data-interval-min")) === n;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(INTERVAL_MIN_KEY, String(n));
    } catch (e) {}
  }

  function patternLabel(id) {
    if (id === "song" && song) return song.title;
    var i;
    for (i = 0; i < PATTERNS.length; i++) {
      if (PATTERNS[i].id === id) return PATTERNS[i].label;
    }
    return PATTERNS[0].label;
  }

  function refreshPatternMenu() {
    patternMenu.innerHTML = "";
    var items = PATTERNS.slice();
    if (song && song.notes.length) items.unshift({ id: "song", label: song.title });
    items.forEach(function (item) {
      var li = document.createElement("li");
      li.setAttribute("role", "none");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pitch-pattern-option" + (item.id === patternId ? " is-on" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", item.id === patternId ? "true" : "false");
      btn.dataset.pattern = item.id;
      btn.textContent = item.label;
      btn.addEventListener("click", function () {
        setPattern(item.id);
        closePatternMenu();
      });
      li.appendChild(btn);
      patternMenu.appendChild(li);
    });
  }

  function openPatternMenu() {
    refreshPatternMenu();
    patternMenu.hidden = false;
    btnPattern.setAttribute("aria-expanded", "true");
  }

  function closePatternMenu() {
    patternMenu.hidden = true;
    btnPattern.setAttribute("aria-expanded", "false");
  }

  function togglePatternMenu() {
    if (patternMenu.hidden) openPatternMenu();
    else closePatternMenu();
  }

  function setPattern(next) {
    if (next === "song" && !songMode() && !(song && song.notes.length)) return;
    var meta = patternMeta(next);
    if (!meta || meta.id !== next) return;
    if (patternId === next) return;
    patternId = next;
    updateTransposeButtons();
    updateTonicMark();
    updatePlayButton();
    try {
      localStorage.setItem(PATTERN_KEY, next);
    } catch (e) {}
    btnPattern.title = patternLabel(next);
    if (playing) playScale();
  }

  function shiftSongBy(delta) {
    if (!delta || !songMode()) return;
    var bounds = songBounds(delta);
    if (bounds.min < 0 || bounds.max > 127) return;
    songShift += delta;
    updateTransposeButtons();
    updateTonicMark();
    updatePlayButton();
    if (playing) playScale();
  }

  function shiftHicTo(next) {
    if (!hicPattern()) return;
    if (next < HIC_BASE_MIN || next > HIC_BASE_MAX) return;
    if (next === hicBase) return;
    hicBase = next;
    updateTransposeButtons();
    updateTonicMark();
    updatePlayButton();
    playScale();
  }

  function shiftTonicTo(next) {
    if (songMode()) return;
    if (hicPattern()) {
      shiftHicTo(next);
      return;
    }
    if (next < TONIC_MIN || next > TONIC_MAX) return;
    if (next === tonic) return;
    tonic = next;
    updateTransposeButtons();
    updateTonicMark();
    updatePlayButton();
    playScale();
  }

  function shiftScale(dir) {
    if (songMode()) {
      var base = songPlayBase();
      var saved = tonic;
      tonic = base;
      var next = nextScaleTonic(dir);
      tonic = saved;
      shiftSongBy(next - base);
      return;
    }
    if (hicPattern()) {
      shiftHicTo(nextScaleFrom(hicBase, dir));
      return;
    }
    shiftTonicTo(nextScaleTonic(dir));
  }

  function shiftSemitone(dir) {
    if (songMode()) {
      shiftSongBy(dir);
      return;
    }
    if (hicPattern()) {
      shiftHicTo(hicBase + dir);
      return;
    }
    shiftTonicTo(tonic + dir);
  }

  function shiftOctave(dir) {
    if (songMode()) {
      shiftSongBy(dir * 12);
      return;
    }
    if (hicPattern()) {
      shiftHicTo(hicBase + dir * 12);
      return;
    }
    shiftTonicTo(tonic + dir * 12);
  }

  var SUNG_CLASSES = [
    "is-sung-ok",
    "is-sung-flat-near",
    "is-sung-sharp-near",
    "is-sung-flat-far",
    "is-sung-sharp-far"
  ];

  function clearSungHighlight() {
    Object.keys(keysByMidi).forEach(function (key) {
      SUNG_CLASSES.forEach(function (cls) {
        keysByMidi[key].classList.remove(cls);
      });
    });
    sungMidi = null;
  }

  function sungClassForLevel(level) {
    if (level === "ok") return "is-sung-ok";
    if (level === "flat-near") return "is-sung-flat-near";
    if (level === "sharp-near") return "is-sung-sharp-near";
    if (level === "flat-far") return "is-sung-flat-far";
    if (level === "sharp-far") return "is-sung-sharp-far";
    return "is-sung-flat-far";
  }

  function updateSungHighlight(midi, level) {
    if (midi == null) {
      clearSungHighlight();
      return;
    }
    var cls = sungClassForLevel(level);

    if (sungMidi === midi) {
      var el = keysByMidi[midi];
      if (!el) return;
      SUNG_CLASSES.forEach(function (name) {
        el.classList.remove(name);
      });
      el.classList.add(cls);
      return;
    }

    clearSungHighlight();
    var next = keysByMidi[midi];
    if (!next) return;
    next.classList.add(cls);
    sungMidi = midi;
    ensureKeyVisible(next);
  }

  function ensureKeyVisible(el) {
    var wrap = wrapEl.getBoundingClientRect();
    var key = el.getBoundingClientRect();
    if (key.left >= wrap.left + 12 && key.right <= wrap.right - 12) return;
    wrapEl.scrollLeft += key.left - wrap.left - wrap.width / 2 + key.width / 2;
  }

  function buildKeyboard() {
    var whites = [];
    var midi;
    for (midi = START_MIDI; midi <= END_MIDI; midi++) {
      if (!isBlack(midi)) whites.push(midi);
    }

    whites.forEach(function (m) {
      var key = document.createElement("div");
      key.className = "white-key";
      key.dataset.midi = String(m);
      if (m % 12 === 0) {
        var label = document.createElement("span");
        label.className = "key-name";
        label.textContent = karaokeLetter(m);
        key.appendChild(label);
      }
      keyboardEl.appendChild(key);
      keysByMidi[m] = key;
    });

    whites.forEach(function (m, index) {
      var next = m + 1;
      if (next > END_MIDI || !isBlack(next)) return;
      var black = document.createElement("div");
      black.className = "black-key";
      black.dataset.midi = String(next);
      black.style.left = ((index + 1) / whites.length) * 100 + "%";
      keyboardEl.appendChild(black);
      keysByMidi[next] = black;
    });
  }

  function clearPitchHold() {
    lastDetect = null;
    gaugeLevel = null;
    pendingLevel = null;
    pendingLevelSince = 0;
    heldNearest = null;
    heldMidi = null;
    guideHeldMidi = null;
    guideHeard = false;
    pendingMidi = null;
    pendingSince = 0;
    silenceSince = 0;
    voiceResumeSince = 0;
    uiPaused = false;
    resetGaugeCents();
    clearSungHighlight();
  }

  function showSilentUi() {
    uiPaused = true;
    nowEl.textContent = "-";
    gaugeEl.classList.remove(
      "is-ok",
      "is-flat-near",
      "is-sharp-near",
      "is-flat-far",
      "is-sharp-far",
      "is-silent",
      "is-wait"
    );
    gaugeEl.classList.add("is-silent");
    placeNeedle("50%");
    resetGaugeCents();
    placeLive(0);
    liveEl.hidden = true;
    clearSungHighlight();
  }

  function stabilizeMidi(rawMidi, now) {
    if (heldMidi == null) {
      heldMidi = rawMidi;
      pendingMidi = null;
      pendingSince = 0;
      return heldMidi;
    }
    var jump = Math.abs(rawMidi - heldMidi) * 100;
    if (jump <= JUMP_CENTS) {
      heldMidi = heldMidi * 0.4 + rawMidi * 0.6;
      pendingMidi = null;
      pendingSince = 0;
      return heldMidi;
    }
    if (pendingMidi == null || Math.abs(rawMidi - pendingMidi) * 100 > JUMP_CENTS) {
      pendingMidi = rawMidi;
      pendingSince = now;
      return heldMidi;
    }
    pendingMidi = pendingMidi * 0.35 + rawMidi * 0.65;
    var pendingReady = now - pendingSince >= STABLE_MS;
    var noteChanged =
      Math.round(pendingMidi) !== Math.round(heldMidi) &&
      now - pendingSince >= STABLE_MS * 0.7;
    if (pendingReady || noteChanged) {
      heldMidi = pendingMidi;
      pendingMidi = null;
      pendingSince = 0;
      heldNearest = null;
    }
    return heldMidi;
  }

  function pushDetect(hz, prob) {
    var now = performance.now();
    if (!hz || hz <= 0) {
      voiceResumeSince = 0;
      if (heldMidi == null) {
        pruneTrail(now);
        return;
      }
      if (!silenceSince) {
        silenceSince = now;
        pendingLevel = null;
        pendingLevelSince = 0;
        showSilentUi();
      }
      if (now - silenceSince < SILENCE_MS) {
        pruneTrail(now);
        return;
      }
      clearPitchHold();
      refreshNowDisplay();
      pruneTrail(now);
      return;
    }
    if (silenceSince) {
      if (!voiceResumeSince) voiceResumeSince = now;
      if (now - voiceResumeSince < RESUME_MS) {
        pruneTrail(now);
        return;
      }
      silenceSince = 0;
      voiceResumeSince = 0;
      uiPaused = false;
    }
    var detectAt = now - detectLagMs();
    var rawMidi = hzToMidi(hz);
    stabilizeMidi(rawMidi, now);
    var guide = activeGuide(detectAt, rawMidi);
    var midi;
    var provisional = false;
    var level;
    if (guide) {
      openGuideJudge(guide);
      midi = midiAgainstGuide(rawMidi);
    } else {
      closeGuideJudge();
      midi = heldMidi;
    }
    var nearest = stableNearest(midi);
    var target = guide ? guide.midi : nearest;
    var cents = (midi - target) * 100;
    if (guide) {
      var inOnset = detectAt < guideOnsetUntil;
      var rawLevel = centsLevel(cents, guideHeard ? gaugeLevel : null);
      var far = rawLevel === "flat-far" || rawLevel === "sharp-far";
      if (inOnset && far && !guideHeard) {
        provisional = true;
        level = null;
      } else {
        if (!far || !inOnset) guideHeard = true;
        var holdMs = gaugeLevel == null || rawLevel === "ok" ? 0 : guideLevelHoldMs(guide);
        level = stabilizeLevel(rawLevel, now, holdMs, guideJudgeId);
      }
    } else {
      level = stabilizeLevel(centsLevel(cents, gaugeLevel), now, LEVEL_HOLD_MS, "");
    }

    lastDetect = {
      midi: midi,
      nearest: nearest,
      target: target,
      guide: guide ? guide.midi : null,
      cents: cents,
      displayCents: smoothGaugeCents(cents, now),
      level: level,
      prob: prob,
      t: detectAt
    };
    trail.push({
      t: detectAt,
      midi: midi,
      nearest: nearest,
      target: target,
      guideMidi: guide ? guide.midi : null,
      guideKey: guide ? guideJudgeId : "",
      cents: cents,
      level: level || "flat-far",
      provisional: provisional
    });
    pruneTrail(now);
    pruneGuideNotes(now);
    refreshNowDisplay();
  }

  function pruneTrail(now) {
    var cutoff = now - TRAIL_MS - 500;
    while (trail.length && trail[0].t < cutoff) trail.shift();
  }

  function refreshNowDisplay() {
    if (uiPaused) {
      showSilentUi();
      return;
    }
    gaugeEl.classList.remove(
      "is-ok",
      "is-flat-near",
      "is-sharp-near",
      "is-flat-far",
      "is-sharp-far",
      "is-silent",
      "is-wait"
    );
    if (!lastDetect) {
      nowEl.textContent = "-";
      gaugeEl.classList.add("is-silent");
      placeNeedle("50%");
      placeLive(0);
      liveEl.hidden = true;
      clearSungHighlight();
      return;
    }
    nowEl.textContent = formatNote(lastDetect.nearest);
    if (!lastDetect.level) {
      gaugeEl.classList.add("is-wait");
      placeNeedle("50%");
      liveEl.hidden = false;
      placeLive(lastDetect.displayCents != null ? lastDetect.displayCents : lastDetect.cents);
      clearSungHighlight();
      return;
    }
    var level = lastDetect.level || gaugeLevel || "ok";
    gaugeEl.classList.add("is-" + level);
    placeNeedle(LEVEL_TOP[level] || "50%");
    liveEl.hidden = false;
    placeLive(lastDetect.displayCents != null ? lastDetect.displayCents : lastDetect.cents);
    updateSungHighlight(lastDetect.nearest, level);
  }

  function midiToY(midi, height) {
    var span = END_MIDI - START_MIDI;
    var t = (midi - START_MIDI) / span;
    return height - 16 - t * (height - 32);
  }

  function timeToX(item, now, width) {
    return width * PLAYHEAD_X + (item.t - now) * PX_PER_MS;
  }

  function colorForLevel(level, alpha) {
    var a = alpha == null ? 1 : alpha;
    if (level === "ok") return cssRgba("--ok-rgb", a, "45, 122, 79");
    if (level === "flat-near") return cssRgba("--near-flat-rgb", a, "184, 122, 24");
    if (level === "sharp-near") return cssRgba("--near-sharp-rgb", a, "47, 95, 138");
    if (level === "flat-far") return cssRgba("--far-flat-rgb", a, "110, 115, 128");
    if (level === "sharp-far") return cssRgba("--far-sharp-rgb", a, "110, 115, 128");
    return cssRgba("--ok-rgb", a, "45, 122, 79");
  }

  function trailLevel(p) {
    return p.level || "ok";
  }

  function levelYOffset(level) {
    if (level === "flat-near") return 8;
    if (level === "sharp-near") return -8;
    if (level === "flat-far") return 16;
    if (level === "sharp-far") return -16;
    return 0;
  }

  function trailAppearance(p) {
    var guide = guideAt(p.t, p.midi);
    if (guide) {
      var cents = (p.midi - guide.midi) * 100;
      var level = centsLevel(cents, null);
      var far = level === "flat-far" || level === "sharp-far";
      if (p.provisional && far) return null;
      return { level: level, vsGuide: true, mark: guide.t0 + ":" + guide.midi };
    }
    if (p.provisional) return null;
    return { level: trailLevel(p), vsGuide: false, mark: "" };
  }

  function buildVoiceSegments() {
    var segs = [];
    var cur = null;
    var i;
    for (i = 0; i < trail.length; i++) {
      var p = trail[i];
      var look = trailAppearance(p);
      if (!look) {
        if (cur) segs.push(cur);
        cur = null;
        continue;
      }
      var level = look.level;
      var vsGuide = look.vsGuide;
      var key = look.mark + ":" + p.nearest + ":" + level + ":" + (vsGuide ? "g" : "n");
      if (!cur || cur.key !== key || p.t - cur.lastT > 160) {
        if (cur) segs.push(cur);
        cur = {
          key: key,
          nearest: p.nearest,
          midiSum: p.midi,
          midiCount: 1,
          level: level,
          vsGuide: vsGuide,
          cents: p.cents,
          i0: i,
          i1: i,
          lastT: p.t
        };
      } else {
        cur.i1 = i;
        cur.lastT = p.t;
        cur.midiSum += p.midi;
        cur.midiCount += 1;
        cur.cents = (cur.cents + p.cents) / 2;
      }
    }
    if (cur) segs.push(cur);
    return segs;
  }

  function drawRoundBar(x0, x1, y, barH, fill, stroke) {
    var left = Math.min(x0, x1);
    var right = Math.max(x0, x1);
    var width = Math.max(barH, right - left);
    var radius = barH / 2;
    var top = y - radius;
    ctx2d.beginPath();
    if (typeof ctx2d.roundRect === "function") {
      ctx2d.roundRect(left, top, width, barH, radius);
    } else {
      ctx2d.moveTo(left + radius, top);
      ctx2d.arcTo(left + width, top, left + width, top + barH, radius);
      ctx2d.arcTo(left + width, top + barH, left, top + barH, radius);
      ctx2d.arcTo(left, top + barH, left, top, radius);
      ctx2d.arcTo(left, top, left + width, top, radius);
      ctx2d.closePath();
    }
    if (fill) {
      ctx2d.fillStyle = fill;
      ctx2d.fill();
    }
    if (stroke) {
      ctx2d.strokeStyle = stroke;
      ctx2d.lineWidth = 2;
      ctx2d.stroke();
    }
  }

  function guideBarBox(note, now, width, height) {
    var x0 = timeToX({ t: note.t0 }, now, width);
    var x1 = timeToX({ t: note.t1 }, now, width);
    var left = Math.min(x0, x1);
    var span = Math.abs(x1 - x0);
    var y = midiToY(note.midi, height);
    return {
      left: left,
      right: left + Math.max(GUIDE_BAR_H, span),
      top: y - GUIDE_BAR_H / 2,
      bottom: y + GUIDE_BAR_H / 2
    };
  }

  function intervalNotesInOrder() {
    var list = [];
    var i;
    for (i = 0; i < guideNotes.length; i++) {
      var note = guideNotes[i];
      if (note.token !== activePlayToken) continue;
      if (note.midi == null) continue;
      list.push(note);
    }
    list.sort(function (a, b) {
      return a.t0 - b.t0 || a.midi - b.midi;
    });
    return list;
  }

  function collectIntervalPairs(now, width, height) {
    var notes = intervalNotesInOrder();
    var pairs = [];
    var i;
    for (i = 1; i < notes.length; i++) {
      var prev = notes[i - 1];
      var next = notes[i];
      if (next.t0 - prev.t0 < 1) continue;
      var delta = next.midi - prev.midi;
      var abs = Math.abs(delta);
      var min = prev.melody && next.melody ? intervalMin : 1;
      if (abs < min) continue;
      var a = guideBarBox(prev, now, width, height);
      var b = guideBarBox(next, now, width, height);
      var up = delta > 0;
      var xA = a.right;
      var yA = up ? a.top : a.bottom;
      var xB = b.left;
      var yB = up ? b.bottom : b.top;
      if (Math.max(xA, xB) < -40) continue;
      if (Math.min(xA, xB) > width + 40) continue;
      pairs.push({
        xA: xA,
        yA: yA,
        xB: xB,
        yB: yB,
        abs: abs,
        up: up,
        t0: prev.t0
      });
    }
    return pairs;
  }

  function intervalLabelBox(pair, fontPx) {
    var text = String(pair.abs);
    var tw = ctx2d.measureText(text).width;
    var mx = (pair.xA + pair.xB) / 2;
    var my = (pair.yA + pair.yB) / 2;
    var padX = 3;
    var padY = 2;
    return {
      l: mx - tw / 2 - padX,
      r: mx + tw / 2 + padX,
      t: my - fontPx / 2 - padY,
      b: my + fontPx / 2 + padY,
      mx: mx,
      my: my,
      tw: tw,
      text: text
    };
  }

  function intervalBoxesOverlap(a, b) {
    return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  }

  function keepIntervalLabels(pairs, fontPx) {
    var ranked = pairs.slice().sort(function (a, b) {
      if (b.abs !== a.abs) return b.abs - a.abs;
      return a.t0 - b.t0;
    });
    var kept = [];
    var boxes = [];
    ranked.forEach(function (pair) {
      var box = intervalLabelBox(pair, fontPx);
      var i;
      for (i = 0; i < boxes.length; i++) {
        if (intervalBoxesOverlap(box, boxes[i])) return;
      }
      kept.push({ pair: pair, box: box });
      boxes.push(box);
    });
    kept.sort(function (a, b) {
      return a.pair.t0 - b.pair.t0;
    });
    return kept;
  }

  function strokeIntervalLine(xA, yA, xB, yB, gap) {
    var dx = xB - xA;
    var dy = yB - yA;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (!(len > gap + 4)) return;
    var ux = dx / len;
    var uy = dy / len;
    var half = gap / 2;
    var mid = len * 0.5;
    ctx2d.beginPath();
    ctx2d.moveTo(xA, yA);
    ctx2d.lineTo(xA + ux * (mid - half), yA + uy * (mid - half));
    ctx2d.moveTo(xB - ux * (mid - half), yB - uy * (mid - half));
    ctx2d.lineTo(xB, yB);
    ctx2d.stroke();
  }

  function drawIntervals(now, width, height) {
    if (!intervalOn) return;
    var fontPx = INTERVAL_FONT[intervalSize] || INTERVAL_FONT.mid;
    var pairs = collectIntervalPairs(now, width, height);
    if (!pairs.length) return;
    ctx2d.save();
    ctx2d.font = "600 " + fontPx + "px sans-serif";
    ctx2d.textAlign = "center";
    ctx2d.textBaseline = "middle";
    ctx2d.lineCap = "round";
    ctx2d.lineWidth = 2;
    keepIntervalLabels(pairs, fontPx).forEach(function (item) {
      var pair = item.pair;
      var box = item.box;
      var color = cssVar(
        pair.up ? "--interval-up" : "--interval-down",
        pair.up ? "#e25b5b" : "#6aa4e0"
      );
      ctx2d.strokeStyle = color;
      strokeIntervalLine(pair.xA, pair.yA, pair.xB, pair.yB, box.tw + 8);
      ctx2d.fillStyle = cssVar("--canvas-bg", "#1e2229");
      ctx2d.fillRect(box.l, box.t, box.r - box.l, box.b - box.t);
      ctx2d.fillStyle = color;
      ctx2d.fillText(box.text, box.mx, box.my);
    });
    ctx2d.restore();
  }

  function resizeCanvas() {
    var wrap = canvas.parentElement;
    var w = Math.max(320, Math.floor(wrap.clientWidth));
    var h;
    if (wrap.closest(".page-pitch2")) {
      h = Math.max(80, Math.floor(wrap.clientHeight));
    } else {
      var spec = BAR_SIZE[barSize] || BAR_SIZE.mid;
      var fromWindow = window.innerHeight * spec.ratio;
      h = Math.max(spec.min, Math.floor(Math.min(spec.max, fromWindow)));
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function setBarSize(next) {
    if (!BAR_SIZE[next]) return;
    if (barSize === next) return;
    barSize = next;
    document.querySelectorAll("[data-bar]").forEach(function (btn) {
      var on = btn.getAttribute("data-bar") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(BAR_SIZE_KEY, next);
    } catch (e) {}
  }

  function drawFrame() {
    resizeCanvas();
    var w = canvas.width;
    var h = canvas.height;
    var now = performance.now();
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.fillStyle = cssVar("--canvas-bg", "#1e2229");
    ctx2d.fillRect(0, 0, w, h);

    var midi;
    for (midi = START_MIDI; midi <= END_MIDI; midi++) {
      var y = midiToY(midi, h);
      var isC = midi % 12 === 0;
      ctx2d.strokeStyle = isC
        ? cssVar("--canvas-grid-strong", "rgba(240, 242, 245, 0.22)")
        : cssVar("--canvas-grid-weak", "rgba(240, 242, 245, 0.08)");
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, y);
      ctx2d.lineTo(w, y);
      ctx2d.stroke();
      if (isC) {
        ctx2d.fillStyle = cssVar("--canvas-label", "rgba(240, 242, 245, 0.45)");
        ctx2d.font = "11px sans-serif";
        ctx2d.fillText(karaokeLetter(midi), 6, y - 3);
      }
    }

    var playhead = w * PLAYHEAD_X;
    ctx2d.strokeStyle = cssVar("--canvas-playhead", "rgba(142, 180, 216, 0.9)");
    ctx2d.lineWidth = 2;
    ctx2d.beginPath();
    ctx2d.moveTo(playhead, 0);
    ctx2d.lineTo(playhead, h);
    ctx2d.stroke();

    pruneGuideNotes(now);
    guideNotes.forEach(function (note) {
      var x0 = timeToX({ t: note.t0 }, now, w);
      var x1 = timeToX({ t: note.t1 }, now, w);
      if (Math.max(x0, x1) < -20 || Math.min(x0, x1) > w + 20) return;
      drawRoundBar(
        x0,
        x1,
        midiToY(note.midi, h),
        GUIDE_BAR_H,
        null,
        cssVar("--canvas-guide", "rgba(240, 242, 245, 0.9)")
      );
    });

    drawIntervals(now, w, h);

    buildVoiceSegments().forEach(function (seg) {
      var a = trail[seg.i0];
      var b = trail[seg.i1];
      var x0 = timeToX(a, now, w);
      var x1 = timeToX(b, now, w);
      if (Math.max(x0, x1) < -20 || Math.min(x0, x1) > w + 20) return;
      var yBar;
      if (seg.vsGuide) {
        yBar = midiToY(seg.midiSum / seg.midiCount, h);
      } else {
        yBar = midiToY(seg.nearest, h) + levelYOffset(seg.level);
      }
      var barH = seg.level === "ok" ? 12 : seg.level.indexOf("near") >= 0 ? 10 : 8;
      if (seg.level === "ok") {
        drawRoundBar(x0, x1, yBar, barH, colorForLevel(seg.level, 0.9), null);
      } else {
        drawRoundBar(x0, x1, yBar, barH, null, colorForLevel(seg.level, 0.92));
      }
    });

    ctx2d.beginPath();
    ctx2d.strokeStyle = cssVar("--canvas-trail", "rgba(240, 242, 245, 0.7)");
    ctx2d.lineWidth = 1.5;
    ctx2d.lineJoin = "round";
    ctx2d.lineCap = "round";
    var started = false;
    var i;
    for (i = 0; i < trail.length; i++) {
      var p = trail[i];
      var x = timeToX(p, now, w);
      var yLive = midiToY(p.midi, h);
      if (x < -20 || x > w + 20) {
        started = false;
        continue;
      }
      if (i > 0 && p.t - trail[i - 1].t > 160) started = false;
      if (!started) {
        ctx2d.moveTo(x, yLive);
        started = true;
      } else {
        ctx2d.lineTo(x, yLive);
      }
    }
    if (started) ctx2d.stroke();

    rafId = requestAnimationFrame(drawFrame);
  }

  function onMicAudio(e) {
    if (!micOn || micMuted) return;
    var input = e.inputBuffer.getChannelData(0);
    var i;
    for (i = 0; i < input.length; i++) {
      sampleBuf[samplePos++] = input[i];
      if (samplePos >= WINDOW) {
        var frame = PianoPitch.pitch(sampleBuf, audioCtx.sampleRate, DETECT_OPTS);
        pushDetect(frame.hz, frame.prob);
        var keep = Math.floor(WINDOW / 2);
        sampleBuf.copyWithin(0, WINDOW - keep);
        samplePos = keep;
      }
    }
  }

  function selectedMicId() {
    return micSelect && micSelect.value ? micSelect.value : preferredMicId;
  }

  function refreshMicList() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      micSelect.innerHTML = "";
      var opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "取得できない";
      micSelect.appendChild(opt);
      return Promise.resolve();
    }
    return navigator.mediaDevices.enumerateDevices().then(function (devices) {
      var inputs = devices.filter(function (d) {
        return d.kind === "audioinput";
      });
      var current = selectedMicId();
      micSelect.innerHTML = "";
      if (!inputs.length) {
        var empty = document.createElement("option");
        empty.value = "";
        empty.textContent = "見つからない";
        micSelect.appendChild(empty);
        return;
      }
      inputs.forEach(function (d, i) {
        var option = document.createElement("option");
        option.value = d.deviceId;
        option.textContent = d.label || "マイク " + (i + 1);
        micSelect.appendChild(option);
      });
      var ids = inputs.map(function (d) {
        return d.deviceId;
      });
      if (current && ids.indexOf(current) >= 0) micSelect.value = current;
      else {
        micSelect.value = inputs[0].deviceId;
        preferredMicId = micSelect.value;
      }
    });
  }

  function saveMicChoice() {
    preferredMicId = micSelect.value || "";
    try {
      if (preferredMicId) localStorage.setItem(MIC_KEY, preferredMicId);
    } catch (e) {}
  }

  function setMicStartVisible(on) {
    micStartBackdrop.hidden = !on;
  }

  function teardownMic() {
    if (micProc) {
      try {
        micProc.onaudioprocess = null;
        micProc.disconnect();
      } catch (e) {}
      micProc = null;
    }
    if (micSource) {
      try {
        micSource.disconnect();
      } catch (e) {}
      micSource = null;
    }
    if (micSilent) {
      try {
        micSilent.disconnect();
      } catch (e) {}
      micSilent = null;
    }
    if (micStream) {
      micStream.getTracks().forEach(function (t) {
        t.stop();
      });
      micStream = null;
    }
  }

  function syncMicButton() {
    var live = micOn && !micMuted;
    btnMic.classList.toggle("is-live", live);
    btnMic.setAttribute("aria-pressed", live ? "true" : "false");
    btnMic.setAttribute("aria-label", live ? "マイクをミュート" : "マイクをオン");
  }

  function setMicTracksEnabled(on) {
    if (!micStream) return;
    micStream.getTracks().forEach(function (t) {
      t.enabled = on;
    });
  }

  function muteMic() {
    micMuted = true;
    setMicTracksEnabled(false);
    clearPitchHold();
    refreshNowDisplay();
    syncMicButton();
  }

  function skipMic() {
    clearMicStartError();
    setMicStartVisible(false);
  }

  function releaseMic() {
    micOn = false;
    micMuted = false;
    if (btnMicStart) btnMicStart.disabled = false;
    teardownMic();
    applyAudioSession(false);
    clearPitchHold();
    refreshNowDisplay();
    syncMicButton();
  }

  function clearMicStartError() {
    if (!micStartStatus) return;
    micStartStatus.hidden = true;
    micStartStatus.textContent = "";
  }

  function micFailMessage(err) {
    if (!window.isSecureContext) {
      return "このページはHTTPSではないので、マイクを使えません。";
    }
    var name = err && err.name;
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "マイクの使用が拒否されました。ブラウザのサイト設定で、マイクを許可してください。";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "マイクが見つかりません。";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "マイクをほかのアプリが使っています。";
    }
    if (name === "NotSupportedError" || name === "SecurityError") {
      return "このブラウザではマイクを使えません。";
    }
    return "マイクを開始できませんでした。もう一度押してください。";
  }

  function showMicStartError(err) {
    if (micStartStatus) {
      micStartStatus.hidden = false;
      micStartStatus.textContent = micFailMessage(err);
    }
    setMicStartVisible(true);
  }

  function showMicStartPending() {
    if (!micStartStatus) return;
    micStartStatus.hidden = false;
    micStartStatus.textContent = "マイクを開始しています。";
  }

  function micConstraints() {
    var audio = {
      echoCancellation: { ideal: false },
      noiseSuppression: { ideal: false },
      autoGainControl: { ideal: true },
      channelCount: { ideal: 1 }
    };
    var id = selectedMicId();
    if (id) audio.deviceId = { ideal: id };
    return { audio: audio };
  }

  function requestMicStream() {
    var constraints = micConstraints();
    return navigator.mediaDevices.getUserMedia(constraints).catch(function (err) {
      var name = err && err.name;
      if (name === "NotAllowedError" || name === "PermissionDeniedError") throw err;
      return navigator.mediaDevices.getUserMedia({ audio: true });
    });
  }

  function attachMicStream(stream) {
    var ready = audioCtx && audioCtx.state === "suspended" ? audioCtx.resume() : Promise.resolve();
    return ready.then(function () {
      teardownMic();
      micStream = stream;
      micSource = audioCtx.createMediaStreamSource(stream);
      micProc = audioCtx.createScriptProcessor(4096, 1, 1);
      micSilent = audioCtx.createGain();
      micSilent.gain.value = 0;
      micProc.onaudioprocess = onMicAudio;
      micSource.connect(micProc);
      micProc.connect(micSilent);
      micSilent.connect(audioCtx.destination);
      micOn = true;
      micMuted = false;
      samplePos = 0;
      trail = [];
      syncMicButton();
      clearMicStartError();
      setMicStartVisible(false);
      applyAudioSession(false);
      refreshNowDisplay();
      return refreshMicList().catch(function () {});
    }).catch(function (err) {
      try {
        stream.getTracks().forEach(function (t) {
          t.stop();
        });
      } catch (e) {}
      if (micStream === stream) micStream = null;
      throw err;
    });
  }

  function startMic() {
    if (micRequest) return;
    if (micOn) {
      micMuted = false;
      setMicTracksEnabled(true);
      syncMicButton();
      clearMicStartError();
      setMicStartVisible(false);
      return;
    }
    micRequest = true;
    function finish() {
      micRequest = null;
      if (btnMicStart) btnMicStart.disabled = false;
    }
    if (!window.PianoPitch || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showMicStartError({ name: window.isSecureContext ? "NotSupportedError" : "SecurityError" });
      finish();
      return;
    }
    try {
      ensureAudio(true);
    } catch (err) {
      showMicStartError(err);
      finish();
      return;
    }
    showMicStartPending();
    saveMicChoice();
    if (btnMicStart) btnMicStart.disabled = true;
    requestMicStream()
      .then(attachMicStream)
      .catch(function (err) {
        teardownMic();
        micOn = false;
        micMuted = false;
        syncMicButton();
        applyAudioSession(false);
        showMicStartError(err);
      })
      .then(finish, finish);
  }

  function toggleMic() {
    if (micOn && !micMuted) muteMic();
    else startMic();
  }

  function setLabelMode(next) {
    labelMode = next;
    document.querySelectorAll("[data-label]").forEach(function (btn) {
      var on = btn.getAttribute("data-label") === next;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    try {
      localStorage.setItem(LABEL_KEY, next);
    } catch (e) {}
    refreshNowDisplay();
    updatePlayButton();
  }

  function openSettings() {
    settingsDialog.hidden = false;
    settingsBackdrop.hidden = false;
    btnSettings.setAttribute("aria-expanded", "true");
  }

  function closeSettings() {
    settingsDialog.hidden = true;
    settingsBackdrop.hidden = true;
    btnSettings.setAttribute("aria-expanded", "false");
  }

  document.querySelectorAll("[data-bar]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setBarSize(btn.getAttribute("data-bar"));
    });
  });

  document.querySelectorAll("[data-label]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setLabelMode(btn.getAttribute("data-label"));
    });
  });

  document.querySelectorAll("[data-speed]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setSpeed(btn.getAttribute("data-speed"));
    });
  });

  volumeRange.addEventListener("input", function () {
    setVolume(volumeRange.value);
  });

  document.querySelectorAll("[data-skew]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setSkew(btn.getAttribute("data-skew"));
    });
  });

  document.querySelectorAll("[data-tolerance]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setTolerance(btn.getAttribute("data-tolerance"));
    });
  });

  document.querySelectorAll("[data-interval]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setIntervalOn(btn.getAttribute("data-interval"));
    });
  });

  document.querySelectorAll("[data-interval-size]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setIntervalSize(btn.getAttribute("data-interval-size"));
    });
  });

  document.querySelectorAll("[data-interval-min]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setIntervalMin(btn.getAttribute("data-interval-min"));
    });
  });

  btnPlay.addEventListener("click", function () {
    if (playing) stopPlayback();
    else playScale();
  });
  var btnReplay = document.getElementById("btn-replay");
  if (btnReplay) {
    btnReplay.addEventListener("click", function () {
      playScale();
    });
  }
  var btnBack5 = document.getElementById("btn-back5");
  if (btnBack5) {
    btnBack5.addEventListener("click", function () {
      rewindPlay();
    });
  }
  var btnSpeedSlower = document.getElementById("btn-speed-slower");
  var btnSpeedFaster = document.getElementById("btn-speed-faster");
  if (btnSpeedSlower) {
    btnSpeedSlower.addEventListener("click", function () {
      stepSpeed(-1);
    });
  }
  if (btnSpeedFaster) {
    btnSpeedFaster.addEventListener("click", function () {
      stepSpeed(1);
    });
  }
  var btnKeys = document.getElementById("btn-keys");
  if (btnKeys) {
    btnKeys.addEventListener("click", function () {
      var page = document.querySelector(".page-pitch2");
      if (!page) return;
      var open = page.classList.toggle("is-keys-open");
      btnKeys.setAttribute("aria-pressed", open ? "true" : "false");
      btnKeys.setAttribute("aria-label", open ? "鍵盤を閉じる" : "鍵盤を開く");
      btnKeys.title = open ? "鍵盤を閉じる" : "鍵盤を開く";
    });
  }
  updateSpeedUi();
  document.querySelectorAll("[data-bar-theme]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setBarTheme(btn.getAttribute("data-bar-theme"));
    });
  });
  phraseSelect.addEventListener("change", function () {
    var next = phraseSelect.value === "all" ? -1 : Number(phraseSelect.value);
    applyPhraseIndex(next);
  });
  btnPhrasePrev.addEventListener("click", function () {
    if (applyPhraseIndex(phraseIndex - 1)) playScale();
  });
  btnPhraseNext.addEventListener("click", function () {
    if (applyPhraseIndex(phraseIndex + 1)) playScale();
  });
  btnSong.addEventListener("click", function () {
    songFile.value = "";
    songFile.click();
    ensureAudio();
  });
  songFile.addEventListener("change", function () {
    var file = songFile.files && songFile.files[0];
    songFile.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        song = parseSong(String(reader.result));
        song.fileName = file.name;
        songShift = 0;
        phraseIndex = -1;
        patternId = "song";
        rememberSong();
        try {
          localStorage.setItem(PATTERN_KEY, "song");
        } catch (e) {}
        if (!document.querySelector(".page-pitch2")) btnPattern.title = song.title;
        updateTransposeButtons();
        updateTonicMark();
        updatePlayButton();
        refreshPatternMenu();
        playScale();
      } catch (e) {
        if (playingNameEl) playingNameEl.textContent = "読めない";
        showKeyText("");
      }
    };
    reader.readAsText(file);
  });
  btnScaleLower.addEventListener("click", function () {
    shiftScale(-1);
  });
  btnScaleHigher.addEventListener("click", function () {
    shiftScale(1);
  });
  btnSemiLower.addEventListener("click", function () {
    shiftSemitone(-1);
  });
  btnSemiHigher.addEventListener("click", function () {
    shiftSemitone(1);
  });
  btnOctLower.addEventListener("click", function () {
    shiftOctave(-1);
  });
  btnOctHigher.addEventListener("click", function () {
    shiftOctave(1);
  });

  btnPattern.addEventListener("click", function (e) {
    e.stopPropagation();
    togglePatternMenu();
  });
  var phraseDropBtn = document.getElementById("phrase-drop-btn");
  if (phraseDropBtn) {
    phraseDropBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var menu = document.getElementById("phrase-drop-menu");
      if (!menu) return;
      if (menu.hidden) openPhraseDrop();
      else closePhraseDrop();
    });
  }
  document.addEventListener("click", function (e) {
    if (!patternMenu.hidden && !e.target.closest(".pitch-pattern-wrap")) closePatternMenu();
    var phraseMenu = document.getElementById("phrase-drop-menu");
    if (phraseMenu && !phraseMenu.hidden && !e.target.closest(".phrase-drop")) closePhraseDrop();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closePatternMenu();
      closePhraseDrop();
    }
  });

  btnMic.addEventListener("click", toggleMic);
  btnMicStart.addEventListener("click", startMic);
  btnMicSkip.addEventListener("click", function (e) {
    e.stopPropagation();
    skipMic();
  });
  micStartBackdrop.addEventListener("click", function (e) {
    if (e.target.closest("#btn-mic-start") || e.target.closest("#btn-mic-skip")) return;
    startMic();
  });
  micSelect.addEventListener("change", function () {
    saveMicChoice();
    if (!micOn) return;
    teardownMic();
    micOn = false;
    startMic();
  });
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", function () {
      refreshMicList();
    });
  }

  btnSettings.addEventListener("click", function () {
    if (settingsDialog.hidden) openSettings();
    else closeSettings();
  });
  btnSettingsClose.addEventListener("click", closeSettings);
  settingsBackdrop.addEventListener("click", closeSettings);

  keyboardEl.addEventListener("pointerdown", function (e) {
    var el = e.target.closest("[data-midi]");
    if (!el || !keyboardEl.contains(el)) return;
    e.preventDefault();
    e.stopPropagation();
    toggleSustain(Number(el.dataset.midi));
  });

  document.addEventListener("pointerdown", function (e) {
    if (sustainMidi == null) return;
    if (e.target.closest("#keyboard")) return;
    stopSustain();
  });

  try {
    setBarTheme(localStorage.getItem(BAR_THEME_KEY) || "purple");
  } catch (e) {
    setBarTheme("purple");
  }

  try {
    var savedBar = localStorage.getItem(BAR_SIZE_KEY);
    if (savedBar && BAR_SIZE[savedBar]) setBarSize(savedBar);
  } catch (e) {}

  try {
    var savedLabel = localStorage.getItem(LABEL_KEY);
    if (savedLabel === "letter" || savedLabel === "solfa" || savedLabel === "both") {
      setLabelMode(savedLabel);
    }
  } catch (e) {}

  try {
    var savedSpeed = localStorage.getItem(SPEED_KEY);
    if (savedSpeed === "slower" || savedSpeed === "slow" || savedSpeed === "normal" || savedSpeed === "fast") {
      setSpeed(savedSpeed);
    }
  } catch (e) {}

  try {
    var savedVolume = localStorage.getItem(VOLUME_KEY);
    if (savedVolume != null && savedVolume !== "") setVolume(savedVolume);
  } catch (e) {}

  try {
    var savedSkew = localStorage.getItem(SKEW_KEY);
    if (savedSkew === "early" || savedSkew === "normal" || savedSkew === "late") {
      setSkew(savedSkew);
    }
  } catch (e) {}

  try {
    var savedTolerance = localStorage.getItem(TOLERANCE_KEY);
    if (savedTolerance === "tight" || savedTolerance === "normal" || savedTolerance === "wide") {
      setTolerance(savedTolerance);
    }
  } catch (e) {}
  syncPitchZone();

  try {
    var savedInterval = localStorage.getItem(INTERVAL_KEY);
    if (savedInterval === "on" || savedInterval === "off") setIntervalOn(savedInterval);
  } catch (e) {}

  try {
    var savedIntervalSize = localStorage.getItem(INTERVAL_SIZE_KEY);
    if (savedIntervalSize === "sm" || savedIntervalSize === "mid" || savedIntervalSize === "lg") {
      setIntervalSize(savedIntervalSize);
    }
  } catch (e) {}

  try {
    var savedIntervalMin = localStorage.getItem(INTERVAL_MIN_KEY);
    if (savedIntervalMin === "1" || savedIntervalMin === "2" || savedIntervalMin === "3") {
      setIntervalMin(savedIntervalMin);
    }
  } catch (e) {}

  try {
    var savedSong = localStorage.getItem(SONG_KEY);
    if (savedSong) song = parseSong(savedSong);
  } catch (e) {
    song = null;
  }

  try {
    var savedPattern = localStorage.getItem(PATTERN_KEY);
    if (patternMeta(savedPattern).id === savedPattern) {
      patternId = savedPattern;
    }
  } catch (e) {}
  btnPattern.title = patternLabel(patternId);
  refreshPatternMenu();
  closePatternMenu();

  buildKeyboard();
  updateTonicMark();
  updateTransposeButtons();
  updatePlayButton();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      keySizerCache = "";
      if (playingKeyEl && !playingKeyEl.classList.contains("is-shift")) widestNoteLabel();
    });
  }
  refreshNowDisplay();
  refreshMicList();
  drawFrame();
  window.addEventListener("beforeunload", function () {
    releaseMic();
    stopSustain();
    stopPlayback();
    if (rafId) cancelAnimationFrame(rafId);
  });
})();
