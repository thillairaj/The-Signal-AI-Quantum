/* The Signal · Listen button for Research Notes articles.
   Reads the article aloud using the text to speech built into the
   visitor's own browser. No audio files, no server, no cost.
   Mounts into the article share row (#artShare), after the share button.
   Copy rule: no dash characters in any visitor visible text. */
(function () {
  "use strict";
  if (!("speechSynthesis" in window)) return;
  var mount = document.getElementById("artShare");
  if (!mount) return;
  var body = document.querySelector(".research-body");
  if (!body) return;
  var synth = window.speechSynthesis;

  /* ---------- styles (injected once, theme aware like the share button) ---------- */
  var STYLE_ID = "sg-listen-style";
  if (!document.getElementById(STYLE_ID)) {
    var st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = [
      ".sg-listen{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 14px;border-radius:999px;border:1px solid var(--sg-line,#E4DAC6);background:var(--sg-surface,#fff);color:var(--sg-ink,#201B14);font:600 13px var(--font-body,system-ui,sans-serif);cursor:pointer;flex:0 0 auto}",
      ".sg-listen:hover{border-color:#3F7D20;color:#3F7D20}",
      ".sg-listen svg{width:14px;height:14px;flex:0 0 auto}",
      ".sg-listen[hidden]{display:none!important}",
      ":root[data-tone='rose'] .sg-listen:hover{border-color:#2F6A18;color:#2F6A18}",
      ":root[data-theme='dark'] .sg-listen:hover{border-color:#8CC56A;color:#8CC56A}",
      ".sg-reading{background:rgba(63,125,32,.10);border-radius:6px;transition:background .3s ease}",
      ":root[data-theme='dark'] .sg-reading{background:rgba(140,197,106,.16)}"
    ].join("\n");
    document.head.appendChild(st);
  }

  /* ---------- icons ---------- */
  var ICONS = {
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    voice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3l3 3-3 3"/><path d="M20 6H9a4 4 0 0 0-4 4"/><path d="M7 21l-3-3 3-3"/><path d="M4 18h11a4 4 0 0 0 4-4"/></svg>'
  };

  /* ---------- build the reading queue from the article ---------- */
  function cleanText(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }
  function splitChunks(text) {
    var out = [];
    if (!text) return out;
    var sentences = text.match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g) || [text];
    var cur = "";
    sentences.forEach(function (s) {
      s = s.trim();
      if (!s) return;
      if (s.length > 200) {
        if (cur) { out.push(cur); cur = ""; }
        var parts = s.split(/,\s+/);
        var piece = "";
        parts.forEach(function (p) {
          if ((piece + ", " + p).length > 190 && piece) { out.push(piece); piece = p; }
          else { piece = piece ? piece + ", " + p : p; }
        });
        if (piece) out.push(piece);
        return;
      }
      if ((cur + " " + s).length > 190 && cur) { out.push(cur); cur = s; }
      else { cur = cur ? cur + " " + s : s; }
    });
    if (cur) out.push(cur);
    return out;
  }
  var queue = [];
  function addBlock(el) {
    if (!el) return;
    splitChunks(cleanText(el)).forEach(function (t) { queue.push({ text: t, el: el }); });
  }
  addBlock(document.querySelector(".research-title"));
  addBlock(document.querySelector(".research-sub"));
  var blocks = body.querySelectorAll("p, h2, h3, h4, li, blockquote");
  for (var i = 0; i < blocks.length; i++) addBlock(blocks[i]);
  if (!queue.length) return;

  /* ---------- voice: the best sounding English voice on the device wins by
     default. The Voice button cycles the English voices the device offers;
     the choice is remembered on this device. ---------- */
  var VOICE_KEY = "signal_listen_voice";
  function voiceKey(v) { return (v.name || "") + "|" + (v.lang || ""); }
  function voiceScore(v) {
    var name = (v.name || "").toLowerCase();
    var lang = (v.lang || "").toLowerCase().replace(/_/g, "-");
    var score = 0;
    if (name.indexOf("google us english") >= 0) score += 100;
    else if (name.indexOf("google uk english") >= 0) score += 70;
    else if (name.indexOf("google") >= 0) score += 40;
    if (name.indexOf("natural") >= 0) score += 55;
    if (name.indexOf("neural") >= 0) score += 50;
    if (lang === "en-us") score += 60;
    else if (lang === "en-gb") score += 25;
    else if (lang === "en-in") score += 10;
    else if (lang.indexOf("en") === 0) score += 8;
    if (name.indexOf("female") >= 0) score += 3;
    if (v.default) score += 1;
    return score;
  }
  function englishVoices() {
    var voices = synth.getVoices ? synth.getVoices() : [];
    var list = [];
    voices.forEach(function (v) {
      var lang = (v.lang || "").toLowerCase().replace(/_/g, "-");
      if (lang.indexOf("en") === 0) list.push(v);
    });
    list.sort(function (a, b) { return voiceScore(b) - voiceScore(a); });
    return list;
  }
  function pickVoice() {
    var list = englishVoices();
    if (!list.length) return null;
    var key = null;
    try { key = window.localStorage.getItem(VOICE_KEY); } catch (e) {}
    if (key) {
      for (var i = 0; i < list.length; i++) {
        if (voiceKey(list[i]) === key) return list[i];
      }
    }
    return list[0];
  }
  function saveVoice(v) {
    try { window.localStorage.setItem(VOICE_KEY, voiceKey(v)); } catch (e) {}
  }
  function shortName(v) {
    var n = (v.name || "Voice").replace(/[-–—]/g, " ").replace(/\s+/g, " ").trim();
    if (n.length > 26) n = n.slice(0, 26);
    return n;
  }


  /* ---------- controls ---------- */
  var wrap = document.createElement("span");
  wrap.className = "sg-listen-wrap";
  wrap.style.display = "inline-flex";
  wrap.style.gap = "8px";
  var mainBtn = document.createElement("button");
  mainBtn.type = "button";
  mainBtn.className = "sg-listen";
  var stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.className = "sg-listen";
  stopBtn.innerHTML = ICONS.stop + "<span>Stop</span>";
  stopBtn.setAttribute("aria-label", "Stop reading");
  stopBtn.hidden = true;
  var voiceBtn = document.createElement("button");
  voiceBtn.type = "button";
  voiceBtn.className = "sg-listen";
  voiceBtn.innerHTML = ICONS.voice + "<span>Voice</span>";
  voiceBtn.setAttribute("aria-label", "Change the reading voice");
  wrap.appendChild(mainBtn);
  wrap.appendChild(stopBtn);
  wrap.appendChild(voiceBtn);
  mount.appendChild(wrap);

  var state = "idle"; /* idle | speaking | paused */
  var idx = 0;
  var currentEl = null;
  var stopping = false;
  var nudgeTimer = null;

  function setMain(icon, label, aria) {
    mainBtn.innerHTML = ICONS[icon] + "<span>" + label + "</span>";
    mainBtn.setAttribute("aria-label", aria);
  }
  function showIdle() { setMain("speaker", "Listen", "Listen to this article"); stopBtn.hidden = true; }
  function showSpeaking() { setMain("pause", "Pause", "Pause reading"); stopBtn.hidden = false; }
  function showPaused() { setMain("play", "Resume", "Resume reading"); stopBtn.hidden = false; }
  showIdle();

  function highlight(el) {
    if (currentEl === el) return;
    if (currentEl) currentEl.classList.remove("sg-reading");
    currentEl = el || null;
    if (currentEl) {
      currentEl.classList.add("sg-reading");
      var r = currentEl.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        currentEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }
  function clearHighlight() {
    if (currentEl) currentEl.classList.remove("sg-reading");
    currentEl = null;
  }
  function startNudge() {
    stopNudge();
    nudgeTimer = window.setInterval(function () {
      if (state === "speaking" && synth.speaking && !synth.paused) {
        try { synth.resume(); } catch (e) {}
      }
    }, 10000);
  }
  function stopNudge() {
    if (nudgeTimer) { window.clearInterval(nudgeTimer); nudgeTimer = null; }
  }
  function finish() {
    state = "idle";
    idx = 0;
    stopNudge();
    clearHighlight();
    showIdle();
  }
  function speakNext() {
    if (stopping) return;
    if (idx >= queue.length) { finish(); return; }
    var item = queue[idx];
    highlight(item.el);
    var u = new SpeechSynthesisUtterance(item.text);
    var v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    else { u.lang = "en-US"; }
    /* A touch slower than normal speech: calmer, more measured delivery. */
    u.rate = 0.95;
    u.onend = function () {
      if (stopping) return;
      idx++;
      if (state === "speaking") speakNext();
    };
    u.onerror = function (ev) {
      if (stopping) return;
      if (ev && (ev.error === "canceled" || ev.error === "interrupted")) return;
      /* No usable voice on this device or browser: stop cleanly instead of
         racing through the whole queue in silence. */
      if (ev && (ev.error === "synthesis-unavailable" || ev.error === "voice-unavailable" || ev.error === "language-unavailable")) { finish(); return; }
      idx++;
      if (state === "speaking") speakNext();
    };
    synth.speak(u);
  }
  function start() {
    stopping = false;
    try { synth.cancel(); } catch (e) {}
    idx = 0;
    state = "speaking";
    showSpeaking();
    startNudge();
    /* Speak synchronously inside the tap handler: some mobile browsers
       only allow speech that starts within the user gesture. */
    speakNext();
  }
  function stopAll() {
    stopping = true;
    state = "idle";
    stopNudge();
    synth.cancel();
    clearHighlight();
    idx = 0;
    showIdle();
    window.setTimeout(function () { stopping = false; }, 120);
  }
  mainBtn.addEventListener("click", function () {
    if (state === "idle") { start(); return; }
    if (state === "speaking") {
      state = "paused";
      try { synth.pause(); } catch (e) {}
      stopNudge();
      showPaused();
      return;
    }
    if (state === "paused") {
      state = "speaking";
      showSpeaking();
      startNudge();
      try { synth.resume(); } catch (e) {}
    }
  });
  stopBtn.addEventListener("click", stopAll);
  var voiceFlash = null;
  function flashVoiceName(v) {
    var span = voiceBtn.querySelector("span");
    if (!span) return;
    span.textContent = shortName(v);
    if (voiceFlash) window.clearTimeout(voiceFlash);
    voiceFlash = window.setTimeout(function () { span.textContent = "Voice"; }, 2600);
  }
  function restartCurrent() {
    var at = idx;
    stopping = true;
    try { synth.cancel(); } catch (e) {}
    window.setTimeout(function () {
      stopping = false;
      if (state === "speaking" || state === "paused") {
        state = "speaking";
        showSpeaking();
        startNudge();
        idx = at;
        speakNext();
      }
    }, 150);
  }
  voiceBtn.addEventListener("click", function () {
    var list = englishVoices();
    if (!list.length) return;
    var cur = pickVoice();
    var next = list[0];
    if (cur) {
      var at = -1;
      for (var i = 0; i < list.length; i++) {
        if (voiceKey(list[i]) === voiceKey(cur)) { at = i; break; }
      }
      next = list[(at + 1) % list.length];
    }
    saveVoice(next);
    flashVoiceName(next);
    if (state === "speaking" || state === "paused") restartCurrent();
  });
  window.addEventListener("beforeunload", function () {
    try { synth.cancel(); } catch (e) {}
  });
})();
