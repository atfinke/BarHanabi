// Shared coordinates for the sky, the shoreline in festival.svg, and its reflections.
(() => {
  const setup = document.querySelector("#setupView");
  const results = document.querySelector("#resultSheet");
  const palette = {
    red: "#ff5243", blue: "#508aff", green: "#64df52", yellow: "#ffb337", white: "#e0eaff",
    rainbow: "#d694ff", coral: "#ff6543", aqua: "#42dbea", lilac: "#d482ff"
  };
  const spectrum = ["#ff5149", "#ff9033", "#ffda41", "#83e842", "#35e1d5", "#5b86ff", "#ca75ff"];
  const tau = Math.PI * 2;
  const hold = n => Math.max(0, Math.min(1, n));
  const glows = new Map();

  // Bake one soft light per tint. No filters or per-particle gradients in the frame loop.
  function glow(ctx, x, y, radius, color, alpha) {
    if (alpha <= .01) return;
    if (!glows.has(color)) {
      const image = document.createElement("canvas");
      image.width = image.height = 96;
      const brush = image.getContext("2d");
      const fill = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
      fill.addColorStop(0, color);
      fill.addColorStop(.26, color + "75");
      fill.addColorStop(1, color + "00");
      brush.fillStyle = fill;
      brush.fillRect(0, 0, 96, 96);
      glows.set(color, image);
    }
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(glows.get(color), x - radius, y - radius, radius * 2, radius * 2);
  }

  function star(ctx, x, y, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#fff8ce";
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.26);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r * 1.26);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r * 1.26);
    ctx.fill();
  }

  // A fixed seed keeps the shape of each shell identical on both phones.
  function generator(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function shell(suit, x, y, size, at, last = false) {
    const random = generator(147 * x + y);
    const willow = suit === "yellow";
    const stars = [];
    const layers = suit === "blue" ? [.98, .84, .44] : [1, .72, .42];
    if (last) layers.push(1.14);
    layers.forEach((reach, layer) => {
      const count = Math.round(size * (.11 + reach * .39));
      for (let i = 0; i < count; i++) {
        const angle = tau * (i + .38 * random()) / count + layer * 1.5;
        const length = size * reach * (suit === "blue" ? .94 + .08 * random() : .75 + .34 * random());
        let color = layer === 2 || i % 6 === 0 ? "#ffd27e" : palette[suit];
        if (suit === "rainbow") color = spectrum[Math.floor(spectrum.length * (angle % tau) / tau)];
        if (layer === 3) color = "#ffca6c";
        stars.push({
          x: Math.cos(angle) * length, y: Math.sin(angle) * length, color,
          tail: .26 + random() * .34 + (willow ? .25 : 0),
          lifetime: (1.58 + random() * .55 - layer * .17) * (willow ? 1.21 : 1),
          delay: random() * .12 + (layer === 3 ? .21 : 0),
          weight: 1.03 + random() * .64,
          fall: (willow ? 26 : 14) * (.83 + random() * .36),
          phase: random() * tau, glint: i % (suit === "white" ? 4 : 9) === 0
        });
      }
    });
    return { x, y, size, at, suit, stars, last, color: palette[suit] };
  }

  // Each streak samples the tip's own trajectory at earlier times. Drag slows the
  // initial expansion, then gravity curves the tail down at any refresh rate.
  function ember(ctx, s, p, t) {
    if (t <= 0 || t >= p.lifetime) return;
    const fade = hold(t * 34) * hold((1 - t / p.lifetime) * 2.25) * (.79 + .21 * Math.cos(t * 13 + p.phase));
    let speed = Math.exp(-3.1 * t);
    const step = Math.min(t * .84, p.tail) / 7;
    const drag = Math.exp(3.1 * step);
    const x = s.x + p.x * (1 - speed) + 1.8 * t * t;
    const y = s.y + p.y * (1 - speed) + p.fall * t * t;
    let px = x, py = y;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.weight;
    for (let j = 0; j < 7; j++) {
      if (fade * (7 - j) < .24) break;
      const u = t - step * (j + 1);
      speed *= drag;
      const tx = s.x + p.x * (1 - speed) + 1.8 * u * u;
      const ty = s.y + p.y * (1 - speed) + p.fall * u * u;
      ctx.globalAlpha = fade * (7 - j) * .127;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      px = tx;
      py = ty;
    }
    glow(ctx, x, y, 4.7, p.color, .6 * fade);
    ctx.globalAlpha = fade;
    ctx.fillStyle = "#fff4cc";
    ctx.fillRect(x - .68, y - .68, 1.36, 1.36);
    if (p.glint) star(ctx, x, y, 3.6, fade * (.53 + .46 * Math.sin(t * 11 + p.phase)));
  }

  const random = generator(33);
  const ripples = Array.from({ length: 118 }, () => {
    const y = 1 + random() * 56;
    return { y, drift: (random() - .5) * (1.24 - y / 68), length: random() * 14 + 2, phase: tau * random() };
  });
  const hills = new Path2D("M0 0H480V151L428 172L376 164L298 190L242 168L215 183L157 194L122 185L81 191L36 169L0 145Z");
  const lake = new Path2D("M32 225H440L397 229L439 243L480 247V286H0V254L50 241L91 238Z");

  function paint(ctx, s, age, time, stride) {
    if (age < -.64 || age > 2.78) return;
    const { x, y, size, color } = s;
    if (age < .24) {
      for (let i = 17; i >= 0; i--) {
        const u = -(age - .013 * i) / .64;
        if (u < 0 || u > 1) continue;
        const px = x + Math.sin(x) * u * 17 - Math.sin(u * 6) * 3 * u;
        const py = y + (212 - y) * Math.pow(u, 1.26);
        ctx.globalAlpha = 1 - i / 19;
        ctx.fillStyle = "#fff1ae";
        ctx.fillRect(px - .56, py - .55, 1.12, 1.1);
        if (!i) {
          glow(ctx, px, py, 14, color, .94);
          star(ctx, px, py, 3.2, 1);
        }
      }
    }
    if (age < 0) return;
    const brightness = hold(age * 14) * hold(1 - age / 2.48);
    glow(ctx, x, y, size * 1.46, color, .34 * brightness);
    glow(ctx, x, y, size * .64, color, .23 * brightness + .87 * Math.exp(-10 * age));
    glow(ctx, x, y, size * .3, "#ffe49a", Math.exp(-6 * age));
    star(ctx, x, y, 7 * Math.exp(-age * 2), 1);
    ctx.save();
    ctx.clip(hills);
    for (let i = 0; i < s.stars.length; i += stride) {
      const p = s.stars[i];
      ember(ctx, s, p, age - p.delay);
    }
    ctx.restore();
    reflection(ctx, x, size, color, brightness, time, s.suit === "rainbow");
  }

  function reflection(ctx, x, size, color, brightness, time, rainbow = false) {
    if (brightness < .01) return;
    ctx.save();
    ctx.clip(lake);
    ctx.translate(x, 225);
    ctx.scale(1, .46);
    glow(ctx, 0, 10, size * 1.25, color, .43 * brightness);
    ctx.scale(1, 1 / .46);
    for (const r of ripples) {
      const alpha = (.53 + .45 * Math.cos(r.y + r.phase + time * 5)) * (1 - r.y / 65) * brightness;
      if (alpha < .04) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = rainbow ? spectrum[Math.floor(r.phase)] : color;
      ctx.fillRect((r.drift - .02) * size * .82 + Math.sin(2.2 * time + r.phase) * 3, r.y, r.length, .55 + r.length * .055);
    }
    ctx.restore();
  }

  // A single low light behind the ridge. The embers are already falling when
  // the score appears and die behind the mountains, even with completed fives.
  const cinders = Array.from({ length: 47 }, () => ({
    x: 55 + random() * 357, y: 23 + random() * 99,
    drift: random() * 10 + 5, fall: 18 + random() * 19,
    life: .9 + random() * 1.8, phase: random() * tau, weight: .9 + random() * 1.3
  }));
  function afterglow(ctx, t) {
    const rise = hold(t / .23);
    const light = rise * rise * (3 - 2 * rise) * Math.exp(-2.85 * Math.max(0, t - .23));
    ctx.save();
    ctx.clip(hills);
    glow(ctx, 232, 157, 234, "#ff2f16", .77 * light);
    glow(ctx, 234, 185, 113, "#ff8335", .88 * light);
    for (const p of cinders) {
      const fade = rise * hold((p.life - t) * 1.5) * (.73 + .27 * Math.cos(p.phase + t * 10));
      if (fade < .02) continue;
      const x = p.x + p.drift * t + 5 * Math.sin(t * 3 + p.phase);
      const y = p.y + t * (14 + p.fall * t);
      const length = Math.min(12, 2 + t * p.fall * .24);
      glow(ctx, x, y, p.weight * 4.4, "#ff480f", .86 * fade);
      ctx.globalAlpha = fade * .6;
      ctx.strokeStyle = "#ff6827";
      ctx.lineWidth = p.weight * .69;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - (p.drift + 15 * Math.cos(t * 3 + p.phase)) * length / (14 + 2 * p.fall * t), y - length);
      ctx.stroke();
      ctx.globalAlpha = fade;
      ctx.fillStyle = "#ffda84";
      ctx.fillRect(x - .5 * p.weight, y - p.weight, p.weight, 1.5 * p.weight);
    }
    ctx.restore();
    reflection(ctx, 234, 161, "#ff4c25", light, t);
  }

  // Keep the crescent clear of the shells. Its reflection brightens as the sky settles.
  function moon(ctx, time, settle) {
    const a = hold(settle / 1.42);
    const brightness = .62 + .38 * a * a * (3 - 2 * a);
    const x = 96, y = 48;
    glow(ctx, x, y, 62, "#94cfff", brightness * .27);
    ctx.globalAlpha = .95 * brightness;
    ctx.fillStyle = "#ffedc0";
    ctx.beginPath();
    ctx.arc(x, y, 13, -.03, 1.45 * Math.PI);
    ctx.bezierCurveTo(x - 9, y + 1, x + 2, y + 10, x + 13, y - .4);
    ctx.fill();
    reflection(ctx, x, 46, "#ffdf9e", brightness * .76, time);
  }

  // Low gold fans frame the last shell without adding a suit to the sequence.
  const fans = Array.from({ length: 32 }, (_, i) => ({
    x: (i % 8 - 3.5) * 11, y: -32 - random() * 43,
    color: i % 3 ? "#ffbe61" : "#fff1b0", delay: (i / 32) * .36,
    phase: random() * tau, fall: 52, lifetime: 1.18, weight: 1.22, tail: .32
  }));
  function salute(ctx, t) {
    if (t <= 0 || t > 1.55) return;
    ctx.save();
    ctx.clip(hills);
    for (const x of [108, 350]) {
      const origin = { x, y: 189 };
      for (const p of fans) ember(ctx, origin, p, t - p.delay);
    }
    ctx.restore();
    const intensity = hold(t * 4) * hold(1.5 - t);
    for (const x of [108, 350]) reflection(ctx, x, 54, "#ffad51", .7 * intensity, t);
  }

  const overture = [
    shell("lilac", 69, 139, 47, -1.38), shell("coral", 224, 105, 102, -.43),
    shell("aqua", 356, 99, 68, .22), shell("lilac", 105, 116, 66, 1.12),
    shell("yellow", 275, 104, 103, 2.14), shell("coral", 166, 141, 47, 2.77),
    shell("aqua", 391, 109, 61, 3.53), shell("coral", 166, 106, 88, 5.05),
    shell("blue", 311, 86, 74, 5.54), shell("white", 252, 132, 47, 6.18),
    shell("yellow", 339, 124, 72, 7.85)
  ];
  let sequence = [];
  let playing = null;

  function run(host, shells, loop) {
    const outcome = host.dataset.outcome;
    const lastAt = shells.at(-1)?.at ?? 0;
    const duration = lastAt + 2.8;
    const picture = host.querySelector("picture");
    const canvas = document.createElement("canvas");
    canvas.className = "festival sky";
    canvas.setAttribute("aria-hidden", "true");
    const density = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(480 * density);
    canvas.height = Math.round(286 * density);
    // Let the lobby present directly where supported. Its only bitmaps are
    // already-soft glows, so skip filtering them on every refresh.
    const ctx = canvas.getContext("2d", { desynchronized: loop });
    ctx.imageSmoothingEnabled = !loop;
    ctx.scale(density, density);
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";
    picture.append(canvas);
    let frame = null, previous, time = 0, next = 0;
    const still = loop && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let slowFrames = 0;
    let opening = !loop && outcome !== "forfeit", answer = outcome === "perfect";
    function draw(now) {
      frame = null;
      if (previous !== undefined) {
        const elapsed = now - previous;
        time += Math.min(.1, elapsed / 1000);
        // If the lobby repeatedly falls below 20 fps, draw half the sparks
        // so the controls stay responsive. Leave the finale at full detail.
        if (loop && slowFrames < 3) slowFrames = elapsed > 50 ? slowFrames + 1 : 0;
      }
      previous = now;
      ctx.clearRect(0, 0, 480, 286);
      if (opening && time >= .22) {
        opening = false;
        window.tableFeedback?.play(outcome === "perfect" ? "deck" : outcome);
      }
      if (answer && time >= lastAt - .86) {
        answer = false;
        window.tableFeedback?.play("perfect");
      }
      if (host === results) moon(ctx, time, time - lastAt - .85);
      if (outcome === "strikes") afterglow(ctx, time);
      if (!loop && next < shells.length && time >= shells[next].at) {
        const s = shells[next++];
        const slot = host.querySelector('[data-firework-color="' + s.suit + '"]');
        slot?.classList.add("lit");
        if (s.last) host.classList.add("crescendo");
        window.tableFeedback?.play(s.last ? "salute" : "shell");
      }
      for (const s of shells) {
        const age = loop ? (time - s.at + 10.64) % 10 - .64 : time - s.at;
        paint(ctx, s, age, time, slowFrames === 3 ? 2 : 1);
      }
      if (outcome === "perfect") salute(ctx, time - lastAt - .22);
      if (!still && (loop || time < duration)) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return {
      host,
      pause() { cancelAnimationFrame(frame); previous = undefined; },
      resume() { if (frame !== null) frame = requestAnimationFrame(draw); },
      stop() {
        cancelAnimationFrame(frame);
        canvas.remove();
        host.classList.remove("crescendo");
        for (const slot of host.querySelectorAll(".lit")) slot.classList.remove("lit");
      }
    };
  }

  // Neither the lobby nor the results sheet should keep drawing behind a game.
  function sync() {
    const host = results.open ? results : setup.classList.contains("hidden") ? null : setup;
    if (playing?.host !== host) {
      playing?.stop();
      playing = null;
      if (host === setup) playing = run(setup, overture, true);
      if (host === results) playing = run(results, sequence, false);
    }
    if (document.hidden) playing?.pause();
  }

  function finale(order = []) {
    playing?.stop();
    playing = null;
    const outcome = results.dataset.outcome;
    const perfect = outcome === "perfect";
    const completed = perfect || outcome === "deck" ? order : [];
    const positions = [[92, 121], [342, 98], [190, 89], [305, 135], [127, 129]];
    sequence = completed.map((suit, i) => {
      const last = i === completed.length - 1;
      const [x, y] = last ? [234, 101] : positions[i];
      const size = last ? (perfect ? 99 : 72) : (i % 2 ? 74 : 66);
      return shell(suit, x, y, size, 1.08 + i * .88 - .034 * i * i, last && perfect);
    });
    sync();
  }
  // Hold the last painted sky while its host fades away. Stop all cues
  // immediately and ignore stale cleanup if a new sky has already opened.
  function fadeSky(host) {
    const closing = playing;
    if (closing?.host !== host) return sync();
    closing.pause();
    const exit = host.getAnimations?.() || [];
    Promise.allSettled(exit.map(effect => effect.finished)).then(() => {
      if (playing === closing) sync();
    });
  }
  new MutationObserver(() => {
    if (setup.classList.contains("hidden")) fadeSky(setup);
    else sync();
  }).observe(setup, { attributes: true, attributeFilter: ["class"] });
  results.addEventListener("close", () => {
    if (!results.open) fadeSky(results);
  });
  document.addEventListener("visibilitychange", () => document.hidden ? playing?.pause() : playing?.resume());
  window.festival = { finale };
  sync();
})();
