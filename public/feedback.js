// Sound is on by default. Haptics are a separate opt-in.
(() => {
  const sound = document.querySelector("#soundToggle");
  const haptics = document.querySelector("#hapticToggle");
  const key = "barHanabiFeedback:v1";
  const Audio = window.AudioContext || window.webkitAudioContext;
  const buffers = new Map();
  const voices = new Map();
  let context;
  let lastPick = -Infinity;
  let lastPulse = -Infinity;
  const quietEffects = matchMedia("(prefers-reduced-motion: reduce)");
  const canVibrate = typeof navigator.vibrate === "function" && matchMedia("(pointer: coarse)").matches;
  haptics.parentElement.hidden = !canVibrate;
  sound.parentElement.hidden = !Audio;
  sound.checked = Boolean(Audio);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.sound === false) sound.checked = false;
    haptics.checked = Boolean(canVibrate && saved?.haptics);
  } catch { /* Storage may be disabled. */ }

  function unlock() {
    if (!sound.checked || !Audio) return;
    try {
      if (!context) {
        context = new Audio({ latencyHint: "interactive" });
        prepare();
      }
      if (context.state !== "running") context.resume().catch(() => {});
    } catch { sound.checked = false; }
  }

  // Each cue is a short mono recording in memory. Cycle a few takes to
  // keep repeated touches and successive shells from sounding identical.
  const takes = new Map();
  const durations = { pick: 78, slide: 240, land: 170, discard: 154, miss: 174,
    clue: 152, five: 600, shell: 840, salute: 1320 };
  const variants = name => name === "shell" ? 4 : name === "salute" ? 1 : 3;

  // Warm expensive tails between frames once sound has been requested.
  // A first interaction can still request any buffer immediately.
  function prepare() {
    // Decode only after Sound is enabled. A late download never triggers playback.
    for (const name of ["strikes", "deck", "perfect"]) {
      fetch("/assets/audio/" + name + ".mp3")
        .then(response => response.ok ? response.arrayBuffer() : null)
        .then(bytes => bytes && context.decodeAudioData(bytes))
        .then(buffer => { if (buffer) buffers.set(name, buffer); })
        .catch(() => {}); // The procedural effects still work offline.
    }
    const queue = [["five", 0], ["shell", 0], ["salute", 0], ["shell", 1], ["shell", 2], ["shell", 3]];
    function step() {
      effect(...queue.shift());
      if (queue.length) schedule();
    }
    function schedule() {
      if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 250 });
      else if (window.setTimeout) window.setTimeout(step, 65);
    }
    schedule();
  }

  function effect(name, take) {
    const key = name + take;
    if (buffers.has(key)) return buffers.get(key);

    const rate = Math.min(context.sampleRate, 48000);
    const buffer = context.createBuffer(1, Math.ceil(rate * durations[name] / 1000), rate);
    const data = buffer.getChannelData(0);
    const color = [1, .94, 1.045, .9][take];
    const ms = rate / 1000;
    const radians = 2 * Math.PI * color / rate;

    // Noise between two roll-offs. A fast brush suggests paper, a slow one air.
    function brush(start, rise, fall, lo, hi, level) {
      const end = Math.min(data.length, Math.ceil((start + fall * 6) * ms));
      level *= Math.sqrt(rate / 48000);
      const a = 1 - Math.exp(-radians * lo);
      const b = 1 - Math.exp(-radians * hi);
      const attack = Math.exp(-1 / (rise * ms)), decay = Math.exp(-1 / (fall * ms));
      let high = 0, low = 0, roll = 0, pressure = 1;
      for (let i = Math.floor(start * ms); i < end; i++) {
        high += b * (Math.random() * 2 - 1 - high);
        roll += b * (high - roll);
        low += a * (roll - low);
        data[i] += (roll - low) * level * (1 - pressure);
        pressure *= attack;
        level *= decay;
      }
    }

    // Short, inharmonic transients impart weight on a phone speaker.
    function knock(start, hz, fall, level) {
      const first = Math.floor(start * ms);
      const end = Math.min(data.length, first + Math.ceil(fall * 6 * ms));
      const decay = Math.exp(-1 / (fall * ms));
      for (let i = first; i < end; i++) {
        const t = i - first;
        data[i] += Math.sin(t * hz * radians) * level * Math.min(1, t / ms);
        level *= decay;
      }
    }

    // Tiny packets of sparks with their own attacks and falling density.
    function embers(start, span, count, level) {
      for (let i = 0; i < count; i++) {
        const t = Math.random();
        brush(start + t * span, .2, 1 + 5 * Math.random(), 1300, 6400, level * (1 - t) * (.4 + Math.random()));
      }
    }

    if (name === "pick") {
      brush(0, .6, 6, 880, 5800, .26);
      brush(6, .5, 10, 360, 2500, .31);
      knock(0, 694, 5, .082);
      knock(5, 386, 10, .05);
    } else if (name === "slide") {
      brush(0, 11, 35, 450, 3930, .17);
      brush(39, 17, 36, 175, 1630, .39);
      brush(72, 7, 23, 1700, 6200, .1);
    } else if (name === "land" || name === "five") {
      brush(0, .5, 8, 660, 4500, .37);
      brush(4, .7, 20, 110, 1550, .46);
      knock(0, 672, 7, .09);
      knock(4, 249, 18, .14);
      knock(9, 411, 11, .075);
      brush(11, .7, 7, 780, 3900, .21);
      if (name === "five") {
        brush(24, 32, 92, 520, 3300, .17);
        // A soft low pair under the bright crackle at the two rings.
        knock(24, 150, 48, .095);
        knock(76, 102, 58, .064);
        embers(43, 412, 32, .175);
      }
    } else if (name === "discard") {
      brush(0, .8, 13, 390, 2900, .37);
      brush(13, 4, 20, 1030, 5200, .21);
      knock(0, 369, 10, .12);
      knock(13, 832, 6, .047);
    } else if (name === "miss") {
      brush(0, .3, 6, 850, 5400, .41);
      brush(1, .5, 21, 180, 1800, .57);
      knock(0, 430, 7, .147);
      knock(0, 170, 20, .158);
      brush(37, .6, 9, 680, 3500, .34);
      knock(37, 289, 9, .127);
      brush(42, 4, 19, 1110, 3300, .146);
    } else if (name === "clue") {
      brush(0, .5, 9, 600, 4200, .29);
      knock(0, 784, 8, .09);
      brush(40, .7, 12, 430, 3000, .35);
      knock(40, 541, 12, .11);
      knock(40, 1217, 6, .06);
    } else {
      const big = name === "salute";
      brush(0, .75, 11, 370, 3450, .41);
      brush(1, 2, 56, 57, 720, 1.14);
      knock(4, 111, 33, .103);
      knock(16, 192, 21, .045);
      brush(26, 19, big ? 187 : 125, 39, 440, big ? 1.34 : .94);
      brush(86 + take * 13, 11, 99, 235, 1390, .34);
      if (big) {
        brush(154, 6, 112, 69, 720, .83);
        brush(298, 19, 158, 60, 625, .4);
      }
      embers(109, big ? 1150 : 688, big ? 121 : 62, .155);
      // Leave room for the plucked notes as the shells open.
      for (let i = 0; i < data.length; i++) data[i] *= big ? .68 : .56;
    }
    for (let i = 1; i <= 4 * ms; i++) data[data.length - i] *= i / (4 * ms);
    buffers.set(key, buffer);
    return buffer;
  }

  function hush() {
    for (const [voice, gain] of voices) {
      const end = context.currentTime + .028;
      gain.gain.setValueAtTime(1, context.currentTime);
      gain.gain.linearRampToValueAtTime(0, end);
      voice.stop(end);
    }
    voices.clear();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hush();
    else if (context && sound.checked) unlock();
  });
  document.querySelector("#resultSheet")?.addEventListener("close", hush);

  function play(name, pan = 0) {
    if (document.hidden || (!durations[name] && !buffers.has(name))) return;
    const now = performance.now();
    if (name === "pick") {
      if (now - lastPick < 58) return;
      lastPick = now;
    }
    const pulse = { pick: 5, clue: 7, land: 9, discard: 6, miss: 12, five: 13 }[name];
    if (haptics.checked && pulse && now - lastPulse > 70) {
      navigator.vibrate?.(pulse);
      lastPulse = now;
    }
    if (!sound.checked || context?.state !== "running") return;
    let buffer = buffers.get(name);
    if (!buffer) {
      const take = takes.get(name) || 0;
      takes.set(name, (take + 1) % variants(name));
      buffer = effect(name, take);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.onended = () => voices.delete(source);
    const gain = context.createGain();
    voices.set(source, gain);
    source.connect(gain);
    if (pan && context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(context.destination);
    } else {
      gain.connect(context.destination);
    }
    source.start();
  }
  for (const input of [sound, haptics]) {
    input.addEventListener("change", () => {
      unlock();
      if (input.checked) play("pick");
      else if (input === sound) hush();
      try {
        localStorage.setItem(key, JSON.stringify({ sound: sound.checked, haptics: haptics.checked }));
      } catch { /* The toggles still work for this session. */ }
    });
  }
  for (const event of ["pointerdown", "pointerup", "keydown"]) {
    document.addEventListener(event, unlock, { capture: true, passive: true });
  }

  function enabled(slot) {
    return slot?.isConnected && !document.hidden && !!slot.animate;
  }

  // Transform the point and its tapered tail as one. A completed suit
  // needs a fast launch to clear the card before the trail burns out.
  function launchSpark(layer, { x, y, startX = 0, fall, duration, delay, color, inner, burst = false }) {
    const spark = document.createElement("i");
    if (inner) spark.className = "ember";
    if (color) spark.style.color = color;
    layer.append(spark);
    const frames = [];
    for (let j = 0; j <= 14; j++) {
      const t = j / 14;
      const u = 1 - t;
      const p = burst ? 1 - .55 * u ** 12 - .45 * u ** 3 : 1 - u ** 4;
      const tangent = burst ? 6.6 * u ** 11 + 1.35 * u ** 2 : 4 * u ** 3;
      const tail = burst ? .14 + 1.85 * u ** 1.7 : .14 + 1.3 * u ** 3;
      const dx = startX + x * p, dy = y * p + fall * t * t;
      // Unwrap the rear-facing streak as its tip passes the apex.
      const angle = Math.atan2(y * tangent + 2 * fall * t, x * tangent);
      const direction = x < 0 && angle < 0 ? angle + 2 * Math.PI : angle;
      frames.push({
        transform: "translate(" + dx + "px," + dy + "px) rotate(" + direction + "rad) scaleX(" + tail + ")",
        opacity: Math.min(1, 12 * t, 1.7 * (1 - t))
      });
    }
    spark.animate(frames, { duration, delay, fill: "both" });
  }

  function launchRings(slot, layer, width, duration) {
    // Leave room for the neighbouring piles on narrow six-suit tables.
    const row = slot.closest(".fireworks");
    const spacing = row ? row.clientWidth / row.childElementCount : 2 * width;
    const radiusX = Math.min(width * 1.2, spacing - width / 2 - 2);
    const radiusY = width * 1.24;
    const rainbow = slot.dataset.fireworkColor === "rainbow";
    for (const count of [24, 12]) {
      const inner = count === 12;
      for (let i = 0; i < count; i++) {
        // Mirror the timing in all four quadrants. Half a step keeps the
        // top pair clear of the last-play marker.
        const turn = (i + .5) / count;
        const angle = turn * 2 * Math.PI;
        const spoke = i % (count / 2);
        const pair = Math.min(spoke, count / 2 - 1 - spoke);
        const variation = (pair * 7 % 5) / 4;
        const reach = (inner ? .87 : 1) * (1 - variation * .055);
        launchSpark(layer, {
          burst: true,
          x: Math.sin(angle) * radiusX * reach,
          y: -Math.cos(angle) * radiusY * reach,
          fall: width * .14,
          duration: duration * ((inner ? .68 : .94) - variation * .075),
          delay: (inner ? 56 : 0) + 8 * variation,
          color: rainbow ? "hsl(" + 360 * turn + " 95% 70%)" : null,
          inner
        });
      }
    }
  }

  function spray(slot, failed, contactY = 0) {
    const layer = document.createElement("div");
    layer.className = failed ? "stack-flash strike" : "stack-flash crown";
    const width = slot.offsetWidth;
    const duration = failed ? 335 : 730;
    if (failed) {
      layer.style.top = contactY + "px";
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        const b = (13 * i + 2) % 17 / 16;
        launchSpark(layer, {
          startX: side * width * .28,
          x: side * (6 + b * 13), y: -7 - 10 * (1 - b), fall: 26,
          duration: duration * (.7 + .23 * b), delay: 35 * (1 - b)
        });
      }
    } else {
      launchRings(slot, layer, width, duration);
    }
    slot.append(layer);
    const clock = layer.animate([{ opacity: 1 }, { opacity: 1, offset: .56 }, { opacity: 0 }], { duration });
    return clock.finished.catch(() => {}).then(() => layer.remove());
  }

  function glint(slot) {
    if (!enabled(slot)) return;
    const light = document.createElement("div");
    light.className = "contact-light";
    slot.append(light);
    const flare = light.animate([
      { opacity: .1, transform: "scale(.68)" },
      { opacity: .84, transform: "scale(.98)", offset: .22 },
      { opacity: 0, transform: "scale(1.16)" }
    ], { duration: 310, easing: "ease-out" });
    flare.finished.catch(() => {}).then(() => light.remove());
  }

  function strike(slot, bomb, overlay) {
    if (!enabled(slot)) return;
    const edge = overlay.getBoundingClientRect().top - slot.getBoundingClientRect().top;
    if (!quietEffects.matches) spray(slot, true, Math.max(2, edge + 2));
    bomb.parentElement.animate([
      { transform: "none" }, { transform: "scale(1.09)", offset: .19 }, { transform: "none" }
    ], { duration: 305, easing: "ease-out" });
    bomb.animate([{ color: "#ff8364" }, { color: "#ff8364", offset: .44 }, { color: "var(--text)" }], { duration: 585 });
  }

  function burst(slot) {
    if (!enabled(slot)) return;
    glint(slot);
    if (!quietEffects.matches) return spray(slot, false);
  }

  window.tableFeedback = { play, burst, strike, glint };
})();
