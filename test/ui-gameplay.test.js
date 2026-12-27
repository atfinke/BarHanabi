const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function read(path) {
  return fs.readFileSync(path, "utf8");
}

function findDescendantByClassName(node, className) {
  if (!node) return null;
  const classes = String(node.className || "").split(/\s+/);
  if (classes.includes(className)) return node;
  for (const child of node.children || []) {
    const found = findDescendantByClassName(child, className);
    if (found) return found;
  }
  return null;
}

function fakeElement() {
  const listeners = new Map();
  const classes = new Set();
  function syncChildEdges(element) {
    element.firstElementChild = element.children[0] || null;
    element.lastElementChild = element.children[element.children.length - 1] || null;
  }
  const element = {
    checked: false,
    disabled: false,
    children: [],
    dataset: {},
    style: {
      setProperty() {}
    },
    offsetWidth: 40,
    offsetHeight: 64,
    textContent: "",
    value: "",
    classList: {
      add(...names) {
        names.forEach((name) => classes.add(name));
      },
      remove(...names) {
        names.forEach((name) => classes.delete(name));
      },
      contains(name) {
        return classes.has(name);
      },
      toggle(name, force) {
        const next = force === undefined ? !classes.has(name) : Boolean(force);
        if (next) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
        return next;
      },
      toString() {
        return Array.from(classes).join(" ");
      }
    },
    addEventListener(type, listener) {
      const current = listeners.get(type) || [];
      current.push(listener);
      listeners.set(type, current);
    },
    dispatchEvent(event) {
      const payload = typeof event === "string" ? { type: event } : event;
      for (const listener of listeners.get(payload.type) || []) {
        listener(payload);
      }
      return true;
    },
    append(...children) {
      for (const child of children) {
        child.remove?.();
        child.parentElement = element;
        element.children.push(child);
      }
      syncChildEdges(element);
    },
    replaceChildren(...children) {
      for (const child of element.children) {
        child.parentElement = null;
      }
      for (const child of children) {
        child.remove?.();
        child.parentElement = element;
      }
      element.children = children;
      syncChildEdges(element);
    },
    insertBefore(child, current) {
      child.remove?.();
      child.parentElement = element;
      const nextChildren = element.children.filter((item) => item !== child);
      const index = current ? nextChildren.indexOf(current) : -1;
      if (index === -1) {
        nextChildren.push(child);
      } else {
        nextChildren.splice(index, 0, child);
      }
      element.children = nextChildren;
      syncChildEdges(element);
    },
    remove() {
      if (!element.parentElement) return;
      element.parentElement.children = element.parentElement.children.filter((child) => child !== element);
      syncChildEdges(element.parentElement);
      element.parentElement = null;
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    contains() {
      return false;
    },
    getBoundingClientRect() {
      element.layoutReadCount = (element.layoutReadCount || 0) + 1;
      return { left: 0, top: 0, width: 100, height: 100 };
    },
    removeAttribute() {},
    setAttribute() {}
  };
  return element;
}

function loadClientForUiStateTest(options = {}) {
  const elements = new Map();
  const scheduledActions = [];
  const animationTimers = [];
  const storage = new Map(Object.entries(options.storage || {}));
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, fakeElement());
      }
      return elements.get(selector);
    },
    querySelectorAll() {
      return [];
    },
    createElement() {
      return fakeElement();
    },
    body: fakeElement()
  };
  const sandbox = {
    Element: function Element() {},
    crypto: globalThis.crypto,
    fetch: options.fetch,
    navigator: options.navigator || {},
    URL,
    document,
    window: {
      addEventListener() {},
      location: { hostname: options.hostname || "localhost", hash: "", pathname: "/", search: options.search || "", origin: "https://hanabi.example", href: "https://hanabi.example/?user=private" },
      history: { replaceState() {} },
      requestAnimationFrame(callback) {
        callback(0);
      },
      cancelAnimationFrame() {},
      matchMedia() {
        return { matches: false, addEventListener() {}, removeEventListener() {} };
      },
      setTimeout(callback, delay) {
        animationTimers.push({ callback, delay });
        return animationTimers.length;
      },
      clearTimeout(id) {
        if (animationTimers[id - 1]) animationTimers[id - 1].cancelled = true;
      },
      getComputedStyle() {
        return {
          borderLeftWidth: "0px",
          borderTopWidth: "0px",
          borderRightWidth: "0px",
          paddingLeft: "0px",
          paddingTop: "0px",
          paddingRight: "0px",
          columnGap: "5px",
          rowGap: "5px",
          gap: "5px"
        };
      }
    },
    localStorage: {
      getItem(key) {
        return storage.has(key) ? storage.get(key) : null;
      },
      setItem(key, value) {
        storage.set(key, String(value));
      },
      removeItem(key) {
        storage.delete(key);
      }
    },
    URLSearchParams,
    requestAnimationFrame(callback) {
      callback(0);
    },
    getComputedStyle() {
      return { transform: "none" };
    },
    setTimeout(callback) {
      scheduledActions.push(callback);
      return scheduledActions.length;
    },
    clearTimeout,
    console,
    scheduledActions,
    animationTimers
  };

  vm.runInNewContext(
    `${read("public/app.js")}\nglobalThis.__client = { state, document, shareRoomLink, closeSettingsPopover, showClueChooser, applyRoomState, tableDisplayRoom, updateActionButtons, updateRoomCodeLabel, roomCodeLabel, setConnection, renderTurnLabel, turnStatus, selfPlayButton, selfDiscardButton, selfHand, opponentHand, hintSetting, bombSetting, rainbowSetting, autoClueToggle, manualRotationToggle, replayLayoutStepsToggle, readSetupSettings, handleManualRotationToggle, renderHand, autoRotationForX, normalizeDragLayout, replayTimelineEvents, replayActionTransitionPlan, setReplayIndex, finishReplayActionFlight, actionFlightFrames, setRotationWheelVisible, rotationWheel, clueLabel, renderKnowledgeGrid, updateKnowledgeDots, placeActionCardOverlay, moveReplayReverseActionOverlay, setReplayLayoutCheckpointsVisible, discardBucketForCard, renderDiscard, neededDiscardPile, spentDiscardPile, scheduledActions, animationTimers };`,
    sandbox
  );
  return { ...sandbox.__client, storage };
}

function visibleCardElement(cardId) {
  return {
    dataset: { cardId, layoutRotation: "0" },
    offsetWidth: 40,
    offsetHeight: 64,
    getBoundingClientRect() {
      return { left: 12, top: 24, width: 40, height: 64 };
    }
  };
}

function layoutCardElement(cardId) {
  const classes = new Set(["table-card"]);
  const styleProps = {};
  const events = [];
  return {
    dataset: { cardId },
    children: [],
    events,
    removeAttribute() {},
    setAttribute() {},
    styleProps,
    style: {
      transform: "",
      setProperty(name, value) {
        events.push(`style:${name}`);
        styleProps[name] = value;
      }
    },
    classList: {
      add(name) {
        events.push(`class:add:${name}`);
        classes.add(name);
      },
      remove(name) {
        events.push(`class:remove:${name}`);
        classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
      toggle(name, force) {
        if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      }
    },
    replaceChildren(...nextChildren) {
      this.children = nextChildren;
    },
    getBoundingClientRect() {
      events.push("layout:flush");
      return { left: 0, top: 0, width: 100, height: 100 };
    }
  };
}

test("setup screen exposes game creation and join controls", () => {
  const html = read("public/index.html");

  for (const pattern of [
    /<h1>Bar Hanabi<\/h1>/,
    /id="createRoomButton"[\s\S]*>Create game<\/button>/,
    /id="roomCodeInput"[\s\S]*aria-label="Game code"/,
    /id="roomCodeInput"[\s\S]*placeholder="Game code"/
  ]) {
    assert.match(html, pattern);
  }
});

test("setup screen exposes compact game settings controls", () => {
  const html = read("public/index.html");

  for (const pattern of [
    /class="setup-settings"/,
    /for="hintSetting"[\s\S]*Hints[\s\S]*id="hintSetting"[\s\S]*value="8"/,
    /for="bombSetting"[\s\S]*Bombs[\s\S]*id="bombSetting"[\s\S]*value="3"/,
    /id="bombSetting"[\s\S]*<option value="0">0<\/option>/,
    /id="rainbowSetting"[\s\S]*type="checkbox"[\s\S]*checked/,
    /Rainbow/
  ]) {
    assert.match(html, pattern);
  }
});

test("client restores local player preferences on load", () => {
  const client = loadClientForUiStateTest({
    storage: {
      "barHanabiPreferences:v1": JSON.stringify({
        hints: 4,
        bombs: 1,
        rainbow: false,
        autoClue: true,
        manualRotation: true,
        replayLayoutSteps: true
      }),
      "barHanabiSeat:ABCD": "B"
    }
  });

  assert.equal(client.hintSetting.value, "4");
  assert.equal(client.bombSetting.value, "1");
  assert.equal(client.rainbowSetting.checked, false);
  assert.equal(client.autoClueToggle.checked, true);
  assert.equal(client.manualRotationToggle.checked, true);
  assert.equal(client.replayLayoutStepsToggle.checked, true);
  assert.equal(client.state.replay.settings.showLayoutCheckpoints, true);
  const setupSettings = client.readSetupSettings();
  assert.equal(setupSettings.hints, 4);
  assert.equal(setupSettings.bombs, 1);
  assert.equal(setupSettings.rainbow, false);
  assert.equal(client.storage.get("barHanabiSeat:ABCD"), "B");
});

test("client saves local player preferences when controls change", () => {
  const client = loadClientForUiStateTest();
  client.hintSetting.value = "6";
  client.bombSetting.value = "0";
  client.rainbowSetting.checked = false;
  client.autoClueToggle.checked = true;
  client.manualRotationToggle.checked = true;
  client.replayLayoutStepsToggle.checked = true;

  client.hintSetting.dispatchEvent("change");
  client.bombSetting.dispatchEvent("change");
  client.rainbowSetting.dispatchEvent("change");
  client.autoClueToggle.dispatchEvent("change");
  client.manualRotationToggle.dispatchEvent("change");
  client.replayLayoutStepsToggle.dispatchEvent("change");

  assert.deepEqual(JSON.parse(client.storage.get("barHanabiPreferences:v1")), {
    hints: 6,
    bombs: 0,
    rainbow: false,
    autoClue: true,
    manualRotation: true,
    replayLayoutSteps: true
  });
});

test("browser chrome and installed app use the table background color", () => {
  const html = read("public/index.html");
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  const background = read("public/styles.css").match(/--bg:\s*(#[\da-f]{6});/i)[1];
  assert.equal(html.match(/<meta name="theme-color" content="([^"]+)"/)[1], background);
  assert.equal(manifest.theme_color, background);
  assert.equal(manifest.background_color, background);
});

test("mobile UI exposes current controls and omits retired controls", () => {
  const html = read("public/index.html");

  for (const pattern of [
    /id="selfPlayButton"/,
    /id="selfDiscardButton"/,
    /id="clueButton"/,
    /id="rotationWheel"[\s\S]*aria-label="Rotate selected card"/,
    /id="settingsButton"[\s\S]*aria-label="Settings"/,
    /id="settingsPopover"[\s\S]*role="dialog"/,
    /id="autoCluePreviewToggle"/,
    /id="manualRotationToggle"/,
    /id="selfClueLabel"/,
    /id="resetButton"/,
    /id="forfeitButton"/,
    /id="turnStatus"[^>]*aria-live="polite"/,
    /id="hintCount"/,
    /id="bombCount"/,
    /id="neededDiscardPile" aria-label="Needed discards"/,
    /id="spentDiscardPile" aria-label="Safe discards"/
  ]) {
    assert.match(html, pattern);
  }

  assert.match(html, /id="resetButton"[\s\S]*id="restartLabel">Restart<\/span>/);
  assert.match(html, /id="forfeitButton"[\s\S]*>Forfeit<\/button>/);
  assert.doesNotMatch(html, /id="resetButton"[^>]*danger-outline/);

  for (const retired of [
    /id="drawButton"|>Draw<\/button>/,
    /id="fanButton"|>Fan<\/button>/,
    /id="clueForm"|id="clueTypeSelect"|id="clueValueSelect"|id="giveClueButton"/,
    /id="spendClueButton"|id="recoverClueButton"|id="clueCount"/,
    /id="log"|id="logButton"|>Log</,
    /id="nameForm"|id="playerNameInput"/,
    /id="rotateLeftButton"|id="rotateRightButton"|>Rotate/,
    /id="autoClueButton"/,
    /class="seat-picker"|class="seat-button"|data-seat=/,
    />Strikes</,
    />Visible<\/span>|>Hidden<\/span>/,
    /id="opponentName"|id="selfName"/
  ]) {
    assert.doesNotMatch(html, retired);
  }
});

test("game settings live in a clue-style popover", () => {
  const html = read("public/index.html");
  const script = read("public/app.js");

  assert.match(html, /id="settingsButton"[\s\S]*aria-controls="settingsPopover"[\s\S]*aria-expanded="false"/);
  assert.match(html, /id="settingsPopover"[\s\S]*aria-hidden="true"/);
  assert.match(html, /class="settings-popover-header"[\s\S]*id="settingsPopoverTitle">Settings<\/h2>/);
  assert.match(html, /class="settings-controls"[\s\S]*id="resetButton"[\s\S]*Restart/);
  assert.match(html, /class="settings-controls"[\s\S]*id="forfeitButton"[\s\S]*Forfeit/);
  assert.match(html, /for="autoCluePreviewToggle"[\s\S]*Auto clue[\s\S]*id="autoCluePreviewToggle"/);
  assert.match(html, /for="manualRotationToggle"[\s\S]*Rotation wheel[\s\S]*id="manualRotationToggle"/);
  assert.match(html, /for="replayLayoutStepsToggle"[\s\S]*Layout steps[\s\S]*id="replayLayoutStepsToggle"/);
  assert.doesNotMatch(html, /settingsPopover[\s\S]*(hintSetting|bombSetting|rainbowSetting)/);

  for (const pattern of [
    /const settingsButton = document\.querySelector\("#settingsButton"\);/,
    /const settingsPopover = document\.querySelector\("#settingsPopover"\);/,
    /const replayLayoutStepsToggle = document\.querySelector\("#replayLayoutStepsToggle"\);/,
    /settingsButton\.addEventListener\("click", \(\) => toggleSettingsPopover\(\)\);/,
    /replayLayoutStepsToggle\.addEventListener\("change", \(\) => \{[\s\S]*setReplayLayoutCheckpointsVisible\(replayLayoutStepsToggle\.checked\);[\s\S]*savePlayerPreferences\(\);[\s\S]*\}\);/,
    /function openSettingsPopover\(\)/,
    /function closeSettingsPopover\(\)/,
    /trigger\?\.setAttribute\("aria-expanded", "true"\);/,
    /trigger\?\.setAttribute\("aria-expanded", "false"\);/,
    /trigger: settingsButton,/,
    /function setReplayLayoutCheckpointsVisible\(show, options = \{\}\)/,
    /function renderReplaySettingsControls\(\)/
  ]) {
    assert.match(script, pattern);
  }

  assert.match(html, /class="settings-icon"[\s\S]*viewBox="0 0 24 24"/);
});

test("ended deck reveal wires a popover from the deck tile", () => {
  const html = read("public/index.html");
  const script = read("public/app.js");

  assert.match(html, /class="deck-tile"[\s\S]*id="deckTile"[\s\S]*aria-controls="deckReveal"[\s\S]*id="deckCount"/);
  assert.match(html, /id="deckReveal"[\s\S]*role="dialog"[\s\S]*aria-labelledby="deckRevealTitle"/);
  assert.match(html, /class="settings-popover-header deck-reveal-header"/);
  assert.match(html, /id="deckRevealTitle">Deck<\/h2>/);
  assert.match(html, /class="deck-reveal-grid mini-cards" id="deckRevealGrid"/);

  for (const pattern of [
    /const deckTile = document\.querySelector\("#deckTile"\);/,
    /const deckReveal = document\.querySelector\("#deckReveal"\);/,
    /deckTile\.addEventListener\("click", \(\) => openDeckReveal\(\)\);/,
    /function updateDeckRevealState\(room\)/,
    /const canRevealDeck = room\.status === "ended" && Array\.isArray\(room\.remainingDeck\) && room\.remainingDeck\.length > 0;/,
    /deckTile\.disabled = !canRevealDeck;/,
    /function renderRemainingDeck\(cards\)/,
    /deckRevealGrid\.replaceChildren\(\.\.\.cards\.map\(\(card\) => createMiniCard\(card\)\)\);/
  ]) {
    assert.match(script, pattern);
  }
});

test("settings can open again when rotation interrupts the closing transition", async () => {
  const client = loadClientForUiStateTest();
  const settings = client.document.querySelector("#settingsPopover");
  const panel = fakeElement();
  settings.append(panel);
  settings.classList.add("is-open");
  panel.getAnimations = () => [{ finished: Promise.reject(new Error("viewport changed")) }];
  client.closeSettingsPopover();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settings.classList.contains("hidden"), true);
  assert.equal(client.document.querySelector("#gameView").inert, false);
});

test("both room controls share directly, ignore repeated taps and cancellation, and copy on fallback", async () => {
  const links = [], copies = [];
  let cancel;
  const browser = {
    share({ url }) {
      links.push(url);
      return new Promise((resolve, reject) => { cancel = reject; });
    },
    clipboard: { writeText: async (text) => copies.push(text) }
  };
  const client = loadClientForUiStateTest({ navigator: browser, search: "?debug=true" });
  Object.assign(client.state, {
    room: { status: "playing" }, currentCode: "047", inviteTag: "1200cafeba10",
    roomId: "private", mySeat: "A", isOnline: true
  });
  const settingsLink = client.document.querySelector("#settingsRoomLink");
  client.roomCodeLabel.dispatchEvent("click");
  settingsLink.dispatchEvent("click");
  assert.deepEqual(links, ["https://hanabi.example/join/047/1200cafeba10"]);
  cancel({ name: "AbortError" });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copies, []);
  settingsLink.dispatchEvent("click");
  assert.deepEqual(links, [links[0], links[0]]);
  cancel({ name: "AbortError" });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copies, []);
  delete browser.share;
  await client.shareRoomLink();
  assert.deepEqual(copies, [links[0]]);
  assert.equal(client.document.querySelector("#toast").textContent, "Link copied");
  client.state.room.status = "ended";
  settingsLink.dispatchEvent("click");
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copies, links);
});

test("room shows a code while waiting and distinguishes partner absence from a local outage", () => {
  const client = loadClientForUiStateTest();
  client.state.currentCode = "047";
  client.state.mySeat = "A";
  client.state.isOnline = true;
  client.state.room = {
    code: "047", status: "playing", turnSeat: "A",
    players: [{ seat: "A", hand: [] }, { seat: "B", hand: [] }],
    presence: { A: true, B: false }
  };

  client.updateRoomCodeLabel("047");

  assert.equal(client.roomCodeLabel.textContent, "047");
  assert.equal(client.roomCodeLabel.dataset.presence, "code");

  client.state.room.presence.B = true;
  client.updateRoomCodeLabel("047");

  assert.equal(client.document.querySelector("#roomPresence").textContent, "Connected");
  assert.equal(client.roomCodeLabel.dataset.presence, "connected");

  client.state.room.presence.B = false;
  client.updateRoomCodeLabel("047");

  assert.equal(client.roomCodeLabel.textContent, "");
  assert.equal(client.document.querySelector("#roomPresence").textContent, "Partner away");
  assert.equal(client.roomCodeLabel.dataset.presence, "away");
  assert.equal(client.document.querySelector("#settingsCode").textContent, "047");

  client.renderTurnLabel();
  client.setConnection(false);
  assert.equal(client.document.querySelector("#roomPresence").textContent, "Reconnecting…");
  assert.equal(client.turnStatus.textContent, "Your turn");
  client.setConnection(true);
  assert.ok(client.animationTimers[0].cancelled);

  // Repeated errors must not keep delaying the same notice.
  client.setConnection(false);
  client.setConnection(false);
  assert.equal(client.animationTimers.length, 2);
  assert.equal(client.animationTimers[1].delay, 500);
  client.animationTimers[1].callback();
  assert.equal(client.turnStatus.textContent, "Reconnecting…");
  assert.equal(client.roomCodeLabel.textContent, "");

  // Restore the latest server turn, even if it changed while offline.
  client.state.room.turnSeat = "B";
  client.state.room.finalTurnsRemaining = 1;
  client.renderTurnLabel();
  assert.equal(client.turnStatus.textContent, "Reconnecting…");
  client.setConnection(true);
  assert.equal(client.turnStatus.textContent, "Their final turn");
  assert.equal(client.roomCodeLabel.dataset.presence, "away");
});

test("game state shows hints before bombs", () => {
  const html = read("public/index.html");
  const script = read("public/app.js");

  assert.match(html, /<span>Deck<\/span>[\s\S]*id="deckCount"[\s\S]*<span>Hints<\/span>[\s\S]*id="hintCount"[\s\S]*<span>Bombs<\/span>[\s\S]*id="bombCount"/);
  assert.match(script, /setStatText\(hintCount, `\$\{tableRoom\.hints\}\/\$\{tableRoom\.maxHints\}`\);/);
  assert.match(script, /setStatText\(bombCount, `\$\{tableRoom\.bombs\}\/\$\{tableRoom\.maxBombs\}`\);/);
});

test("creator starts as A and joiners default to B", () => {
  const script = read("public/app.js");

  assert.ok(script.includes('await enterRoom(room.code, { defaultSeat: "A", forceSeat: true });'));
  assert.ok(script.includes('await enterRoom(code, { defaultSeat: "B" });'));
  assert.ok(script.includes('enterRoom(code, { defaultSeat: "B" });'));
  assert.ok(script.includes('enterRoom(initialRoom, { defaultSeat: "B" });'));
});

test("only local debug=true enables seat changes from Settings, double tap or keyboard", () => {
  const publicClient = loadClientForUiStateTest({ search: "?debug=true", hostname: "hanabi.andrewfinke.com" });
  assert.equal(publicClient.document.querySelector("#switchSeatButton").hidden, true);
  for (const search of ["", "?debug=false", "?debug", "?debug=true"]) {
    const enabled = search === "?debug=true";
    for (const route of ["settings", "double tap", "keyboard"]) {
      const { document, state, turnStatus } = loadClientForUiStateTest({ search });
      state.room = { status: "playing" };
      const button = document.querySelector("#switchSeatButton");
      const sheet = document.querySelector("#confirmSheet");
      sheet.showModal = () => { sheet.open = true; };
      assert.equal(button.hidden, !enabled);
      if (route === "settings") button.dispatchEvent("click");
      if (route === "double tap") turnStatus.dispatchEvent({ type: "click", detail: 2, preventDefault() {} });
      if (route === "keyboard") turnStatus.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
      assert.equal(Boolean(sheet.open), enabled, search + " " + route);
      assert.equal(state.mySeat, "A");
    }
  }
});

test("client keeps committed clue and action-selection flows separate", () => {
  const script = read("public/app.js");

  for (const pattern of [
    /cluePreview/,
    /type: "clue-selection"/,
    /type: "give-clue"/,
    /peerSelectedCards: \{ A: \[\], B: \[\] \}/,
    /function canSelectOpponentCards/,
    /cardIds: targetCardIds/,
    /state\.peerSelectedCards\[selection\.seat\] = uniqueIds\(/,
    /if \(!canSelectOpponentCards\(\)\) return;/
  ]) {
    assert.match(script, pattern);
  }
});

test("client derives legal clue choices before sending a clue", () => {
  const script = read("public/app.js");

  for (const pattern of [
    /function clueCandidatesForSelection\(targetSeat, selectedIds\)/,
    /function rankClueCandidates\(hand, selectedIds\)/,
    /function colorClueCandidates\(hand, selectedIds\)/,
    /color\.id !== "rainbow"/,
    /card\.color === color\.id \|\| card\.color === "rainbow"/,
    /function chooseClueCandidate\(candidates\)/,
    /return showClueChooser\(candidates\);/,
    /const autoSendClue = autoClueToggle\.checked && candidates\.length === 1;/,
    /const clue = autoSendClue \? candidates\[0\] : await chooseClueCandidate\(candidates\);/,
    /No valid clue for those cards\./,
    /Select all \$\{candidate\.errorLabel\}\./,
    /clue: \{ kind: clue\.kind, value: clue\.value \}/
  ]) {
    assert.match(script, pattern);
  }
  assert.doesNotMatch(script, /window\.prompt/);
  assert.doesNotMatch(script, /Give clue "\$\{candidate\.label\}"/);
  assert.doesNotMatch(script, /if \(candidates\.length === 1\) return candidates\[0\];/);
});

test("client disables clue action when selected cards have no legal clue", () => {
  const script = read("public/app.js");

  assert.match(script, /const autoClueToggle = document\.querySelector\("#autoCluePreviewToggle"\);/);
  assert.match(script, /clueButton\.addEventListener\("click", \(\) => giveClue\(\)\);/);
  assert.match(script, /function selectedOpponentClueCandidates\(\)/);
  assert.match(script, /function hasValidOpponentClueSelection\(\)/);
  assert.match(script, /const targetCardIds = selectedCardIds\(opponentSeat\(\)\);/);
  assert.match(script, /return selectedOpponentClueCandidates\(\)\.length > 0;/);
  assert.match(script, /clueButton\.disabled = state\.pendingAction \|\| !canAct \|\| state\.room\.hints <= 0 \|\| !hasValidOpponentClueSelection\(\);/);
  assert.doesNotMatch(script, /autoClueButton/);
});

test("play and discard require a local selection and a connected table", () => {
  const client = loadClientForUiStateTest();
  client.state.mySeat = "A";
  client.state.isOnline = true;
  client.state.pendingAction = false;
  client.state.selectedCards = { A: [], B: [] };
  client.state.room = {
    status: "playing",
    turnSeat: "A",
    hints: 8,
    players: [
      { seat: "A", hand: [{ id: "a1" }] },
      { seat: "B", hand: [{ id: "b1", color: "red", rank: 1 }] }
    ]
  };

  client.updateActionButtons();

  assert.equal(client.selfPlayButton.disabled, true);
  assert.equal(client.selfDiscardButton.disabled, true);

  client.state.selectedCards.A = ["a1"];
  client.updateActionButtons();

  assert.equal(client.selfPlayButton.disabled, false);
  assert.equal(client.selfDiscardButton.disabled, false);

  client.state.isOnline = false;
  client.updateActionButtons();
  assert.equal(client.selfPlayButton.disabled, true);
  assert.equal(client.selfDiscardButton.disabled, true);
  client.selfDiscardButton.dispatchEvent("click");
  assert.equal(client.state.pendingAction, false);
  assert.deepEqual(client.state.selectedCards.A, ["a1"]);
});

test("a returning giver recovers a draft without reviving a newer local clear", () => {
  const client = loadClientForUiStateTest();
  const room = {
    code: "TEST", status: "playing", version: 2, turnSeat: "A", turnId: "first",
    players: [{ seat: "A", hand: [] }, { seat: "B", hand: [{ id: "b1", color: "red", rank: 1 }] }],
    fireworks: {}, discard: [], hints: 8, previewNumber: 1,
    cluePreview: { seat: "B", cardIds: ["b1"] }
  };
  client.applyRoomState(room);
  assert.deepEqual([...client.state.selectedCards.B], ["b1"]);

  client.state.selectedCards.B = [];
  client.state.previewNumber = 3;
  client.applyRoomState({ ...room, previewNumber: 2 });
  assert.deepEqual([...client.state.selectedCards.B], []);
  client.applyRoomState({ ...room, turnId: "later" });
  assert.deepEqual([...client.state.selectedCards.B], ["b1"]);
});

test("action result received during drag does not pin table display to previous room", () => {
  const client = loadClientForUiStateTest();
  const actedCard = { id: "played-card", color: "red", rank: 1, layout: { x: 40, y: 50, rotation: 0 } };
  const previousRoom = {
    code: "TEST",
    version: 1,
    deckCount: 40,
    discard: [],
    fireworks: { red: 0 },
    hints: 8,
    maxHints: 8,
    bombs: 0,
    maxBombs: 3,
    colors: [{ id: "red", label: "Red" }],
    lastResult: null,
    turnSeat: "B",
    status: "playing",
    players: [
      { seat: "A", hand: [{ id: "dragged-card", layout: { x: 50, y: 50, rotation: 0 } }] },
      { seat: "B", hand: [actedCard] }
    ]
  };
  const nextRoom = {
    ...previousRoom,
    version: 2,
    discard: [actedCard],
    lastResult: {
      type: "discard",
      action: "discard",
      actorSeat: "B",
      cardId: actedCard.id,
      color: actedCard.color,
      rank: actedCard.rank,
      card: actedCard
    },
    players: [
      previousRoom.players[0],
      { seat: "B", hand: [] }
    ]
  };

  client.state.mySeat = "B";
  client.state.room = previousRoom;
  client.state.activeDrag = { seat: "B", cardId: actedCard.id };
  client.selfHand.querySelectorAll = () => [visibleCardElement(actedCard.id)];

  client.applyRoomState(nextRoom);

  assert.equal(client.state.pendingRoom, nextRoom);
  assert.equal(client.state.liveActionAnimation, null);
  assert.equal(client.tableDisplayRoom(), nextRoom);
});

test("independent opponent action can animate during local drag", () => {
  const client = loadClientForUiStateTest();
  const actedCard = { id: "played-card", color: "red", rank: 1, layout: { x: 40, y: 50, rotation: 0 } };
  const previousRoom = {
    code: "TEST",
    version: 1,
    deckCount: 40,
    discard: [],
    fireworks: { red: 0 },
    hints: 8,
    maxHints: 8,
    bombs: 0,
    maxBombs: 3,
    colors: [{ id: "red", label: "Red" }],
    lastResult: null,
    turnSeat: "B",
    status: "playing",
    players: [
      { seat: "A", hand: [{ id: "dragged-card", layout: { x: 50, y: 50, rotation: 0 } }] },
      { seat: "B", hand: [actedCard] }
    ]
  };
  const nextRoom = {
    ...previousRoom,
    version: 2,
    discard: [actedCard],
    lastResult: {
      type: "discard",
      action: "discard",
      actorSeat: "B",
      cardId: actedCard.id,
      color: actedCard.color,
      rank: actedCard.rank,
      card: actedCard
    },
    players: [
      previousRoom.players[0],
      { seat: "B", hand: [] }
    ]
  };

  client.state.mySeat = "A";
  client.state.room = previousRoom;
  client.state.activeDrag = { seat: "A", cardId: "dragged-card" };
  client.opponentHand.querySelectorAll = () => [visibleCardElement(actedCard.id)];
  const miniClasses = new Set();
  const miniCard = {
    dataset: { cardId: actedCard.id },
    offsetWidth: 30,
    offsetHeight: 48,
    classList: {
      add: (...names) => names.forEach((name) => miniClasses.add(name)),
      remove: (...names) => names.forEach((name) => miniClasses.delete(name)),
      toggle: (name, force) => {
        const next = force === undefined ? !miniClasses.has(name) : Boolean(force);
        if (next) miniClasses.add(name); else miniClasses.delete(name);
        return next;
      },
      contains: (name) => miniClasses.has(name)
    },
    removeAttribute() {},
    setAttribute() {},
    replaceChildren() {},
    getBoundingClientRect: () => ({ left: 200, top: 20, width: 30, height: 48 })
  };
  client.document.querySelectorAll = (selector) => (selector === ".discard-row .mini-card" ? [miniCard] : []);

  client.applyRoomState(nextRoom);

  assert.equal(client.state.pendingRoom, nextRoom);
  assert.equal(client.tableDisplayRoom(), nextRoom);
  assert.ok(client.state.liveActionAnimation);
  assert.equal(client.state.liveActionAnimation.destElement, miniCard);
  assert.match(client.state.lastAnimatedResultKey, /TEST:2:B:discard:discard:played-card:1/);
});

test("client shows ambiguous clue options in one chooser", () => {
  const script = read("public/app.js");
  const html = read("public/index.html");

  for (const pattern of [
    /id="clueChooser"/,
    /id="clueChooserOptions"/,
    /id="clueChooserCancel"/
  ]) {
    assert.match(html, pattern);
  }
  for (const pattern of [
    /const clueChooser = document\.querySelector\("#clueChooser"\);/,
    /const clueChooserOptions = document\.querySelector\("#clueChooserOptions"\);/,
    /function showClueChooser\(candidates\)/,
    /for \(const candidate of candidates\)/,
    /button\.addEventListener\("click", \(\) => closeClueChooser\(candidate\)\);/,
    /function closeClueChooser\(result\)/,
    /clueChooserCancel\.addEventListener\("click", \(\) => closeClueChooser\(null\)\);/
  ]) {
    assert.match(script, pattern);
  }

  const { document, showClueChooser } = loadClientForUiStateTest();
  const choices = document.querySelector("#clueChooserOptions");
  const color = { kind: "color", value: "green", label: "Green" };
  showClueChooser([color, { kind: "rank", value: 3, label: "3" }]);
  assert.deepEqual(choices.children.map(item => item.textContent), ["Green", "3"]);
  assert.equal(choices.children[0].dataset.color, "green");
  assert.equal(choices.children[1].dataset.color, undefined);
  showClueChooser([color]);
  assert.equal(choices.children[0].textContent, "Green");
});

test("client offers color clues when the selection equals that color plus rainbows", () => {
  const script = read("public/app.js");

  for (const pattern of [
    /const matchingCards = hand\.filter\(\(card\) => card\.color === color\.id \|\| card\.color === "rainbow"\);/,
    /return clueCandidateFromCards\("color", color\.id, matchingCards, selectedIds\);/,
    /if \(!sameIdSet\(selectedIds, matchingIds\)\) return null;/
  ]) {
    assert.match(script, pattern);
  }
  assert.doesNotMatch(script, /selectedIdsIncludeNaturalColor/);
  assert.doesNotMatch(script, /if \(isRainbowOnlySelection\(selectedCards\)\)/);
});

test("client shows committed clue labels in the local hand area", () => {
  const script = read("public/app.js");
  const html = read("public/index.html");

  assert.match(script, /const selfClueLabel = document\.querySelector\("#selfClueLabel"\);/);
  assert.match(script, /const opponentClueLabel = document\.querySelector\("#opponentClueLabel"\);/);
  assert.match(script, /function renderClueLabels\(\)/);
  assert.match(script, /renderSingleClueLabel\(selfClueLabel, selection\.seat === state\.mySeat \? selection : null\);/);
  assert.match(script, /renderSingleClueLabel\(opponentClueLabel, selection\.seat === opponentSeat\(\) \? selection : null\);/);
  const client = loadClientForUiStateTest();
  assert.equal(client.clueLabel("rank", 3), "3");
  assert.equal(client.clueLabel("color", "blue"), "Blue");
  assert.match(html, /id="opponentClueLabel"/);
});

test("client applies committed clues and live previews independently", () => {
  const script = read("public/app.js");

  for (const pattern of [
    /function sharedSelectionsForView\(\)/,
    /state\.room\?\.clueSelection/,
    /state\.room\?\.cluePreview/,
    /selectionKeyPart\(state\.room\?\.clueSelection\)/,
    /selectionKeyPart\(state\.room\?\.cluePreview\)/,
    /for \(const selection of sharedSelectionsForView\(\)\)/,
    /state\.peerSelectedCards\[selection\.seat\] = uniqueIds\(/,
    /function uniqueIds\(ids\)/
  ]) {
    assert.match(script, pattern);
  }
});

test("client disables teammate selection when hints are unavailable", () => {
  const script = read("public/app.js");

  assert.match(script, /function canSelectOpponentCards\(\) \{[\s\S]*state\.room\.hints > 0;/);
  assert.match(script, /element\.dataset\.seat !== state\.mySeat && isLocallySelected && canSelectOpponentCards\(\)/);
  assert.match(script, /clueButton\.disabled =[\s\S]*state\.room\.hints <= 0/);
});

test("action card animation hides table handoff and deflects missed plays", () => {
  const script = read("public/app.js");

  assert.match(script, /function actionResultPath\(result\)/);
  assert.match(script, /function isMissedPlayResult\(result\)/);
  assert.match(script, /MISPLAY_DEFLECT_AT_MS/);
  assert.match(script, /fireworkElementForColor\(result\.card\.color\)/);
  assert.match(script, /discardElementForCard\(result\.card\.id\) \|\| discardEndTargetRect\(result\.card\)/);
  const { actionFlightFrames } = loadClientForUiStateTest();
  const start = { left: 0, top: 0, width: 60, height: 96, rotation: 8 };
  const targetRect = { left: 210, top: 300, width: 30, height: 48 };
  const deflectRect = { ...targetRect, left: 45, top: 192 };
  const timing = { move: 450, discard: 350, misplayDeflectAt: 300, misplaySecondLeg: 200 };
  const playShadow = [], discardShadow = [], bounceShadow = [];
  const straight = actionFlightFrames(start, { targetRect }, timing, start, playShadow);
  const discard = actionFlightFrames(start, { targetRect, discard: true }, timing, start, discardShadow);
  const bounce = actionFlightFrames(start, { targetRect, deflectRect }, timing, start, bounceShadow);
  for (const frames of [straight, discard, bounce]) {
    assert.equal(frames[0].offset, 0);
    assert.equal(frames[0].transform, "translate3d(0px, 0px, 0) rotate(8deg) scale(1)");
    assert.equal(frames.at(-1).offset, 1);
    assert.equal(frames.at(-1).transform, "translate3d(195px, 276px, 0) rotate(0deg) scale(0.5)");
    assert.ok(frames.every((f, i) => !i || f.offset > frames[i - 1].offset));
    assert.ok(frames.every(f => !("left" in f || "top" in f)));
  }
  // From either hand a miss catches off-center. It must not appear to land
  // flush, or spring back up through the counters before being discarded.
  for (const top of [0, 450]) {
    const source = { ...start, top };
    const miss = actionFlightFrames(source, { targetRect, deflectRect }, timing);
    const fall = miss.filter(frame => frame.offset >= .6).map(({ transform }) => {
      const [, x, y, angle, scale] = transform.match(/translate3d\((.+?)px, (.+?)px, 0\) rotate\((.+?)deg\) scale\((.+?)\)/);
      return {
        x: Number(x) + source.width / 2,
        y: Number(y) + source.top + source.height / 2,
        angle: Number(angle),
        scale: Number(scale)
      };
    });
    const contact = fall[0];
    assert.ok(contact.x >= deflectRect.left && contact.x < deflectRect.left + deflectRect.width);
    assert.ok(contact.y > deflectRect.top + deflectRect.height / 2 && contact.y < deflectRect.top + deflectRect.height);
    assert.ok(contact.angle > 0);
    assert.ok(fall.every(pose => pose.y - source.height * pose.scale / 2 >= deflectRect.top));
    assert.ok(fall.every((pose, i) => !i || pose.x >= fall[i - 1].x));
  }
  const peak = frames => Math.max(...frames.map(f => f.opacity));
  assert.ok(peak(discardShadow) < peak(playShadow));
  assert.equal(bounceShadow.find(f => f.offset === .6).opacity, 0);
  assert.ok(bounceShadow.some(f => f.offset > .6 && f.opacity > 0));
  assert.equal(bounceShadow.at(-1).opacity, 0);
});

test("a quick response to a miss settles its strike before the next card lands", () => {
  const client = loadClientForUiStateTest();
  const miss = { id: "a", color: "blue", rank: 3 };
  const discard = { id: "b", color: "red", rank: 4 };
  const room = {
    code: "TEST", status: "playing", turnSeat: "A", version: 1,
    bombs: 0, maxBombs: 3, hints: 5, maxHints: 8, deckCount: 40, fireworks: {}, discard: [],
    players: [{ seat: "A", hand: [miss] }, { seat: "B", hand: [discard] }]
  };
  client.selfHand.querySelectorAll = () => client.selfHand.children;
  client.opponentHand.querySelectorAll = () => client.opponentHand.children;
  client.document.querySelectorAll = selector => selector === ".discard-row .mini-card"
    ? [...client.neededDiscardPile.children, ...client.spentDiscardPile.children] : [];
  client.applyRoomState(room);
  const response = {
    ...room, version: 2, turnSeat: "B", bombs: 1, discard: [miss], deckCount: 39,
    players: [{ seat: "A", hand: [] }, room.players[1]],
    lastResult: { type: "discard", action: "play", actorSeat: "A", cardId: miss.id, card: miss }
  };
  client.applyRoomState(response);
  assert.equal(client.document.querySelector("#bombCount").textContent, "0");
  client.applyRoomState({
    ...response, version: 3, turnSeat: "A", discard: [miss, discard], deckCount: 38,
    players: [response.players[0], { seat: "B", hand: [] }],
    lastResult: { type: "discard", action: "discard", actorSeat: "B", cardId: discard.id, card: discard }
  });
  assert.equal(client.document.querySelector("#bombCount").textContent, "1");
  assert.equal(client.document.querySelector("#deckCount").textContent, "39");
});

test("card interactions move with one pointer and support the optional rotation wheel", () => {
  const script = read("public/app.js");
  const html = read("public/index.html");

  for (const pattern of [
    /function bindCardPointer/,
    /const rotationWheel = document\.querySelector\("#rotationWheel"\);/,
    /rotationWheel\.addEventListener\("pointerdown", handleRotationWheelPointerDown\);/,
    /function manualRotationEnabled\(\) \{[\s\S]*return manualRotationToggle\.checked;/,
    /function renderRotationWheel\(\)/,
    /function handleRotationWheelPointerDown\(event\)/,
    /function selectedOwnLayoutTargets\(\)/,
    /function applyCardLayoutUpdate\(surface, card, layout/,
    /const canShow = manualRotationEnabled\(\) && canArrangeOwnCards\(\);/,
    /if \(!manualRotationEnabled\(\) \|\| targets\.length === 0 \|\| !canArrangeOwnCards\(\)\) return;/,
    /function pointerSnapshot\(event\)/,
    /function rectCenter\(rect\)/,
    /function pointerAngle\(first, second\)/,
    /function angleDelta\(current, start\)/,
    /rotation: gesture\.layout\.rotation/,
    /angleDelta\(angle, gesture\.startAngle\)/,
    /rotation: layout\.rotation \+ delta/,
    /rotationWheel\.classList\.add\("is-rotating"\);/,
    /rotationWheel\.classList\.remove\("is-rotating"\);/,
    /setRotationWheelAngle\(gesture\.latestTargets\[0\]\.layout\.rotation\);/,
    /rememberLocalLayout\(card\.id, next\);/,
    /sendMove\(false\);/,
    /sendMove\(true\);/,
    /sendLayouts\(\[\{ cardId: card.id/,
    /const rotation = Number\.isFinite\(Number\(next\.rotation\)\) \? Number\(next\.rotation\) : autoRotationForX\(clampedX\)/,
    /rotation: clamp\(rotation, -145, 145\)/
  ]) {
    assert.match(script, pattern);
  }

  assert.match(html, /class="rotation-wheel hidden" id="rotationWheel"/);
  assert.match(script, /function setRotationWheelVisible\(canShow\)/);
  assert.match(script, /setRotationWheelVisible\(canShow\);/);
  const { rotationWheel, setRotationWheelVisible } = loadClientForUiStateTest();
  for (const show of [true, false, true]) {
    setRotationWheelVisible(show);
    assert.equal(rotationWheel.classList.contains("hidden"), !show);
  }
  assert.equal(rotationWheel.layoutReadCount || 0, 0);
  assert.doesNotMatch(script, /rotateSelected|rotateLeftButton|rotateRightButton/);
  assert.doesNotMatch(script, /rotation: autoRotationForX\(x\)/);
});

test("a second touch cancels a drag without rotating the card, even off-turn", () => {
  const { state, renderHand, selfHand, manualRotationToggle } = loadClientForUiStateTest();
  state.isOnline = true;
  state.events = { readyState: 1, send() {} };
  const original = { x: 50, y: 50, rotation: -8 };
  const card = { id: "turn", layout: original };
  const player = { seat: "A", hand: [card] };
  state.room = { status: "playing", turnSeat: "B", players: [player] };
  manualRotationToggle.checked = false;
  renderHand(selfHand, player, { concealed: true, movable: true });
  const element = selfHand.children[0];
  element.setPointerCapture = () => {};
  element.removeEventListener = () => {};
  selfHand.querySelectorAll = () => selfHand.children;
  const touch = (target, type, pointerId, clientX, clientY) => target.dispatchEvent({
    type, pointerType: "touch", pointerId, clientX, clientY, preventDefault() {}, stopPropagation() {}
  });

  touch(element, "pointerdown", 1, 50, 50);
  touch(element, "pointermove", 1, 65, 50);
  assert.equal(card.layout.x, 65);
  touch(selfHand, "pointerdown", 2, 80, 50);
  touch(element, "pointermove", 2, 50, 80);
  touch(element, "pointermove", 1, 50, 20);
  touch(element, "pointerup", 2, 50, 80);
  touch(element, "pointerup", 1, 50, 20);
  assert.equal(state.activeDrag, null);
  assert.deepEqual({ ...card.layout }, original);

  manualRotationToggle.checked = true;
  touch(element, "pointerdown", 3, 50, 50);
  element.dispatchEvent({
    type: "pointermove", pointerId: 3, clientX: 64, clientY: 62, altKey: true, preventDefault() {}
  });
  assert.equal(card.layout.x, 64);
  assert.equal(card.layout.rotation, original.rotation);
  touch(element, "pointerup", 3, 64, 62);
  assert.equal(state.activeDrag, null);
});

test("manual rotation mode does not disable auto rotation or off-turn arrangement", () => {
  const script = read("public/app.js");

  assert.match(script, /manualRotationToggle\.addEventListener\("change", \(\) => \{[\s\S]*savePlayerPreferences\(\);[\s\S]*handleManualRotationToggle\(\);[\s\S]*\}\);/);
  assert.match(script, /function handleManualRotationToggle\(\) \{[\s\S]*if \(!manualRotationEnabled\(\)\) \{[\s\S]*animateOwnCardsToAutoRotation\(\);[\s\S]*renderRotationWheel\(\);/);
  assert.doesNotMatch(script, /animateSelfControlsHeightChange|selfControlsHeightTimer|MANUAL_ROTATION_LAYOUT_MS/);
  assert.match(script, /function animateOwnCardsToAutoRotation\(\)/);
  assert.match(script, /rotation: autoRotationForX\(layout\.x\)/);
  assert.match(script, /function canArrangeOwnCards\(\) \{[\s\S]*return state\.room && state\.room\.status !== "ended" && state\.isOnline;/);
  assert.match(script, /if \(!canArrangeOwnCards\(\)\) \{/);
  assert.match(script, /const canShow = manualRotationEnabled\(\) && canArrangeOwnCards\(\);/);
  assert.match(script, /const layout = targets\.length > 0[\s\S]*\? normalizeLayout\(state\.localLayouts\[targets\[0\]\.card\.id\] \|\| targets\[0\]\.card\.layout\)[\s\S]*: normalizeLayout\(\{ x: 50, y: 54, rotation: 0 \}\);/);
  assert.match(script, /if \(!manualRotationEnabled\(\) \|\| targets\.length === 0 \|\| !canArrangeOwnCards\(\)\) return;/);
  assert.match(script, /function canSelectOwnCards\(\) \{[\s\S]*return canArrangeOwnCards\(\) && state\.room\.turnSeat === state\.mySeat;/);
});

test("a local choice stays above a clued neighbor and replay shows both as clues only", () => {
  const client = loadClientForUiStateTest();
  client.state.isOnline = true;
  const hand = ["first", "second"].map((id) => ({ id, color: "red", rank: 1 }));
  const player = { seat: "A", hand };
  const cardIds = hand.map((card) => card.id);
  client.state.mySeat = "A";
  client.state.room = {
    status: "playing", turnSeat: "A", players: [player],
    clueSelection: { seat: "A", cardIds, committed: true }
  };
  client.state.peerSelectedCards.A = cardIds;
  client.state.selectedCards.A = ["first"];
  client.renderHand(client.selfHand, player, { concealed: true, movable: true });
  const [first, second] = client.selfHand.children;
  assert.ok(first.classList.contains("own-card-selected"));
  assert.ok(first.classList.contains("clue-committed"));
  assert.ok(Number(first.style.zIndex) > Number(second.style.zIndex));

  client.state.replay.data = { actionEvents: [{ type: "give-clue", targetSeat: "A", cardIds }] };
  client.renderHand(client.selfHand, player, { replay: true, concealed: true });
  assert.equal(client.selfHand.children.length, 2);
  for (const card of client.selfHand.children) {
    assert.ok(card.classList.contains("clue-committed"));
    assert.equal(card.classList.contains("own-card-selected"), false);
  }
});

test("the first drag respects the deal angle, then eases into automatic rotation", () => {
  const { normalizeDragLayout, manualRotationToggle } = loadClientForUiStateTest();
  const start = { x: 18, y: 54, rotation: -8 };
  manualRotationToggle.checked = false;
  const move = x => normalizeDragLayout({ ...start, x, y: 45 }, start);
  assert.equal(move(18).rotation, -8);
  assert.ok(Math.abs(move(17).rotation + 8) < 3);
  assert.ok(move(13).rotation < move(17).rotation);
  // The outer cards must reach both angles before their positions clamp.
  const right = { x: 82, y: 54, rotation: 8 };
  const edgeLeft = move(12);
  const edgeRight = normalizeDragLayout({ ...right, x: 88 }, right);
  assert.ok(edgeLeft.rotation <= -80);
  assert.ok(edgeRight.rotation >= 80);
  assert.equal(edgeRight.rotation, -edgeLeft.rotation);
  assert.equal(normalizeDragLayout({ ...edgeLeft, y: 60 }, edgeLeft).rotation, edgeLeft.rotation);
  assert.equal(move(5).rotation, -145);
  assert.equal(normalizeDragLayout({ ...right, x: 95 }, right).rotation, 145);
  assert.equal(move(50).rotation, 0);
  assert.ok(move(71).rotation > 0);
  manualRotationToggle.checked = true;
  assert.equal(move(5).rotation, -8);
});

test("manual rotation toggle off animates own cards back to auto rotation", async () => {
  const client = loadClientForUiStateTest();
  const manualCard = { id: "manual-card", layout: { x: 20, y: 50, rotation: 90 } };
  const autoCard = { id: "auto-card", layout: { x: 70, y: 50, rotation: client.autoRotationForX(70) } };
  const manualElement = layoutCardElement(manualCard.id);
  const autoElement = layoutCardElement(autoCard.id);

  client.state.mySeat = "A";
  client.state.room = {
    status: "playing",
    turnSeat: "B",
    players: [
      { seat: "A", hand: [manualCard, autoCard] },
      { seat: "B", hand: [] }
    ]
  };
  client.state.localLayouts = {
    [manualCard.id]: { ...manualCard.layout },
    [autoCard.id]: { ...autoCard.layout }
  };
  client.selfHand.querySelectorAll = () => [manualElement, autoElement];
  client.manualRotationToggle.checked = false;

  const sent = [];
  client.state.events = { readyState: 1, send(data) { sent.push(JSON.parse(data)); } };
  client.state.isOnline = true;
  client.handleManualRotationToggle();
  await Promise.resolve();

  const expectedManualRotation = client.autoRotationForX(manualCard.layout.x);
  assert.equal(manualCard.layout.rotation, expectedManualRotation);
  assert.equal(client.state.localLayouts[manualCard.id].rotation, expectedManualRotation);
  assert.equal(manualElement.dataset.layoutRotation, String(expectedManualRotation));
  assert.equal(manualElement.styleProps["--card-layout-rotation"], `${expectedManualRotation}deg`);
  assert.equal(manualElement.classList.contains("layout-animating"), true);
  assert.deepEqual(manualElement.events.slice(0, 3), [
    "class:add:layout-animating",
    "layout:flush",
    "style:--card-layout-x"
  ]);
  client.selfHand.children = [manualElement, autoElement];
  client.selfHand.insertBefore = () => {};
  client.renderHand(client.selfHand, client.state.room.players[0], { concealed: true, movable: true });
  assert.equal(manualElement.classList.contains("layout-animating"), true);

  assert.equal(autoCard.layout.rotation, client.autoRotationForX(autoCard.layout.x));
  assert.equal(autoElement.classList.contains("layout-animating"), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "layout-checkpoint");
  assert.deepEqual(sent[0].moves, [{ cardId: manualCard.id, ...manualCard.layout }]);
});

test("client displays official endgame state and blocks ended gameplay", () => {
  const script = read("public/app.js");

  for (const pattern of [
    /Game over \$\{state\.room\.score\}\/\$\{state\.room\.maxScore\}/,
    /const canAct = state\.room\.status !== "ended" && isMyTurn;/,
    /state\.room && state\.room\.status !== "ended" && state\.room\.turnSeat === state\.mySeat/
  ]) {
    assert.match(script, pattern);
  }
});

test("ended game UI exposes compact replay controls", () => {
  const html = read("public/index.html");
  const script = read("public/app.js");

  for (const pattern of [
    /id="replayPanel"/,
    /id="replayPreviousButton"/,
    /id="replayNextButton"/,
    /id="replayTimeline"/,
    /id="replayCsvButton"/,
    /id="opponentFlipButton"[\s\S]*aria-label="Flip [^"]+"><svg/,
    /id="selfFlipButton"[\s\S]*aria-label="Flip [^"]+"><svg/
  ]) {
    assert.match(html, pattern);
  }

  assert.doesNotMatch(html, /id="replayToggleButton"/);
  assert.doesNotMatch(html, /id="replayPerspectiveSelect"/);
  assert.ok(html.indexOf('id="replayPreviousButton"') < html.indexOf('id="replayTimeline"'));
  assert.ok(html.indexOf('id="replayTimeline"') < html.indexOf('id="replayNextButton"'));
  assert.ok(html.indexOf('id="replayNextButton"') < html.indexOf('id="replayCsvButton"'));

  assert.doesNotMatch(script, /replayPerspectiveSelect/);
  assert.match(script, /selfFlipButton\.addEventListener\("click", \(\) => toggleReplayHandView\(state\.mySeat\)\);/);
  assert.match(script, /opponentFlipButton\.addEventListener\("click", \(\) => toggleReplayHandView\(opponentSeat\(\)\)\);/);
  assert.match(script, /function replayHandView\(seat\)/);
  assert.match(script, /function toggleReplayHandView\(seat\)/);
  assert.match(script, /replayCsvButton\.addEventListener\("click", \(\) => downloadReplayCsv\(\)\);/);
  assert.match(script, /const requestedCode = state\.room\.code;/);
  assert.ok(script.includes('fetch("/api/replay?" + roomQuery())'));
  assert.match(script, /if \(state\.room\?\.code !== requestedCode\) return;/);
  assert.ok(script.includes('"/api/replay.csv?" + roomQuery()'));
  assert.match(script, /function replayTimelineEvents\(\)/);
  assert.match(script, /data\.layoutEvents/);
  assert.match(script, /\[\.\.\.timelines\.actions, \.\.\.layouts\]\.sort\(\(a, b\) => a\.seq - b\.seq\)/);
  assert.match(script, /const events = replayTimelineEvents\(\);/);
  assert.match(script, /selfControls\.classList\.toggle\("replay-active", isEnded\);/);
  assert.match(script, /function ensureReplayOpenAtLatest\(\)/);
  assert.match(script, /fetchReplay\(\{ openAtLatest: true \}\);/);
  assert.match(script, /function openReplayAtLatest\(options = \{\}\)/);
  assert.match(script, /state\.replay\.index = Math\.max\(0, events\.length - 1\);/);
  assert.match(script, /state\.room\.status === "ended"/);
  assert.match(html, /class="area-actions self-controls"[\s\S]*id="replayPanel"/);
});

test("replay card backs update the possible ranks and colors when scrubbing", () => {
  const { renderKnowledgeGrid, updateKnowledgeDots } = loadClientForUiStateTest();
  const grid = renderKnowledgeGrid({ id: "test" }, { colors: ["red"], ranks: [1, 3] });
  const possible = () => grid.children.flatMap(strip =>
    strip.children.filter(dot => dot.dataset.state === "possible").map(dot => dot.dataset.knowledgeKey));
  assert.deepEqual(possible(), ["color:red", "rank:1", "rank:3"]);
  updateKnowledgeDots(grid, { colors: ["yellow", "green"], ranks: [5] });
  assert.deepEqual(possible(), ["color:yellow", "color:green", "rank:5"]);
});

test("replay flip reuses the existing card flipper animation", () => {
  const script = read("public/app.js");

  assert.match(script, /flipper\.className = "action-card-flipper replay-card-flipper";/);
  assert.match(script, /back\.className = "action-card-side action-card-back-side replay-card-side";/);
  assert.match(script, /face\.className = "action-card-side action-card-face-side replay-card-side";/);
  assert.match(script, /element\.classList\.toggle\("is-revealed", visualMode === "face"\);/);
});

test("replay animates layouts and restores clue highlights", () => {
  const script = read("public/app.js");

  assert.match(script, /animateLayout: replayOpen/);
  assert.match(script, /const canAnimateLayout = options\.animateLayout === true && \(options\.replay \|\| player\.seat !== state\.mySeat\);/);
  assert.match(script, /function replayClueSelection\(\)/);
  assert.match(script, /if \(event\?\.type !== "give-clue"\) return null;/);
  assert.match(script, /function replayClueSelectionForSeat\(seat\)/);
  assert.match(script, /const replaySelection = options\.replay \? replayClueSelectionForSeat\(player\.seat\) : null;/);
  assert.match(script, /const isReplayClued = Boolean\(replaySelection\?\.cardIds\.includes\(card\.id\)\);/);
  assert.match(script, /renderSingleClueLabel\(selfClueLabel, replaySelection\?\.seat === state\.mySeat \? replaySelection : null\);/);
  assert.match(script, /renderSingleClueLabel\(opponentClueLabel, replaySelection\?\.seat === opponentSeat\(\) \? replaySelection : null\);/);
});

test("replay action animation is planned only for adjacent steps", () => {
  const client = loadClientForUiStateTest();
  const currentActionResult = {
    action: "play",
    type: "firework",
    cardId: "a1",
    card: { id: "a1", color: "red", rank: 1 }
  };
  const nextActionResult = {
    action: "discard",
    type: "discard",
    cardId: "a2",
    card: { id: "a2", color: "blue", rank: 2 }
  };
  client.state.replay.data = {
    actionEvents: [
      { seq: 0, type: "start", hands: {}, table: {}, knowledge: {} },
      { seq: 1, type: "play", result: currentActionResult, hands: {}, table: {}, knowledge: {} },
      { seq: 2, type: "discard", result: nextActionResult, hands: {}, table: {}, knowledge: {} },
      { seq: 4, type: "give-clue", hands: {}, table: {}, knowledge: {} }
    ],
    layoutEvents: [
      { seq: 3, type: "layout", hands: {}, table: {}, knowledge: {} }
    ]
  };

  const forwardPlan = client.replayActionTransitionPlan(0, 1);
  assert.equal(forwardPlan?.result, currentActionResult);
  assert.equal(forwardPlan?.direction, "forward");
  const reversePlan = client.replayActionTransitionPlan(1, 0);
  assert.equal(reversePlan?.result, currentActionResult);
  assert.equal(reversePlan?.direction, "reverse");
  assert.equal(client.replayActionTransitionPlan(0, 2), null);

  client.state.replay.settings.showLayoutCheckpoints = true;
  const forwardToLayoutPlan = client.replayActionTransitionPlan(2, 3);
  assert.equal(forwardToLayoutPlan, null);
  const reverseFromLayoutPlan = client.replayActionTransitionPlan(3, 2);
  assert.equal(reverseFromLayoutPlan, null);
  assert.equal(client.replayActionTransitionPlan(3, 4), null);
});

test("same-target replay index updates keep an active action animation", () => {
  const client = loadClientForUiStateTest();
  client.state.room = { status: "ended" };
  client.state.replay.data = {
    actionEvents: [
      { seq: 1, type: "play", hands: {}, table: {}, knowledge: {} },
      { seq: 2, type: "give-clue", hands: {}, table: {}, knowledge: {} }
    ],
    layoutEvents: []
  };
  let overlayRemoved = false;
  client.state.replay.index = 1;
  client.state.replay.actionAnimation = {
    key: "replay:test",
    overlay: {
      remove() {
        overlayRemoved = true;
      }
    },
    destElement: fakeElement(),
    timers: []
  };

  client.setReplayIndex(1);

  assert.equal(overlayRemoved, false);
  assert.equal(client.state.replay.actionAnimation?.key, "replay:test");
});

function replayDiscardFixture() {
  const client = loadClientForUiStateTest();
  const discardedCard = { id: "a1", color: "white", rank: 2, layout: { x: 75, y: 48, rotation: 5 } };
  const targetElement = fakeElement();
  targetElement.dataset.cardId = discardedCard.id;
  targetElement.dataset.layoutRotation = String(discardedCard.layout.rotation);
  client.document.querySelectorAll = (selector) => (selector === ".table-card" ? [targetElement] : []);
  let appendedOverlay = null;
  client.document.body.append = (element) => {
    appendedOverlay = element;
  };
  client.state.room = {
    code: "ROOM",
    status: "ended",
    maxHints: 8,
    maxBombs: 3,
    turnSeat: "A",
    players: []
  };
  client.state.replay = {
    ...client.state.replay,
    isOpen: true,
    index: 1,
    data: {
      code: "ROOM",
      colors: [{ id: "white", label: "White" }],
      settings: { maxHints: 8, maxBombs: 3 },
      players: [{ seat: "A", name: "Player A" }, { seat: "B", name: "Player B" }],
      actionEvents: [
        {
          seq: 0,
          type: "start",
          hands: { A: [discardedCard], B: [] },
          table: { deckCount: 47, discard: [], fireworks: { white: 0 }, bombs: 0, hints: 7 },
          knowledge: { A: { cards: { [discardedCard.id]: { colors: ["white"], ranks: [2] } } }, B: { cards: {} } }
        },
        {
          seq: 1,
          type: "discard",
          result: {
            action: "discard",
            type: "discard",
            actorSeat: "A",
            cardId: discardedCard.id,
            card: discardedCard
          },
          hands: { A: [], B: [] },
          table: { deckCount: 46, discard: [discardedCard], fireworks: { white: 0 }, bombs: 0, hints: 7 },
          knowledge: { A: { cards: {} }, B: { cards: {} } }
        }
      ],
      layoutEvents: []
    }
  };
  client.state.hasRenderedRoom = true;
  client.state.seenCardIds = new Set();
  return { client, targetElement, overlay: () => appendedOverlay };
}

test("reversing mid-flight mirrors the card, shadow and flip on the same clock", () => {
  const { client, targetElement } = replayDiscardFixture();
  const effects = [{}, {}, {}];
  client.document.body.append = (overlay) => {
    overlay.getAnimations = (options) => options.subtree ? effects : [];
  };
  client.state.replay.actionAnimation = {
    cardId: targetElement.dataset.cardId,
    direction: "forward",
    motion: { effect: { getTiming: () => ({ duration: 600 }) }, currentTime: 180 },
    overlay: fakeElement()
  };

  client.setReplayIndex(0, { animateAction: true });

  assert.equal(client.state.replay.actionAnimation?.direction, "reverse");
  assert.deepEqual(effects.map(effect => effect.currentTime), [420, 420, 420]);
  assert.equal(targetElement.classList.contains("replay-action-source-hidden"), true);
});

test("reverse replay action commits state immediately and hides the returning card until it lands", () => {
  const { client, targetElement, overlay } = replayDiscardFixture();
  client.setReplayIndex(0, { animateAction: true });
  const appendedOverlay = overlay();

  assert.equal(client.state.replay.index, 0);
  assert.ok(client.state.replay.actionAnimation);
  assert.ok(appendedOverlay);
  assert.equal(targetElement.classList.contains("replay-action-source-hidden"), true);
  assert.ok(
    findDescendantByClassName(appendedOverlay, "knowledge-grid"),
    "expected the flying-card overlay to include a knowledge grid built from the pre-move snapshot"
  );

  client.finishReplayActionFlight(client.state.replay.actionAnimation.key);

  assert.equal(client.state.replay.actionAnimation, null);
  assert.equal(targetElement.classList.contains("replay-action-source-hidden"), false);
  assert.equal(client.selfHand.children.some((element) => element.classList.contains("new-card")), false);
});

test("reverse replay action overlay moves without changing layout properties", () => {
  const client = loadClientForUiStateTest();
  const overlay = fakeElement();
  const startRect = { left: 12, top: 24, width: 40, height: 64, rotation: -8, scale: 0.5 };
  const targetRect = { left: 80, top: 96, width: 40, height: 64, rotation: 12 };

  client.placeActionCardOverlay(overlay, startRect);
  const startLeft = overlay.style.left;
  const startTop = overlay.style.top;

  client.moveReplayReverseActionOverlay(overlay, startRect, targetRect, 220);

  assert.equal(overlay.style.left, startLeft);
  assert.equal(overlay.style.top, startTop);
  assert.match(overlay.style.transform, /translate3d\(68px, 72px, 0\)/);
  assert.match(overlay.style.transform, /rotate\(12deg\)/);
  assert.match(overlay.style.transform, /scale\(1\)/);
});

test("replay board highlights the last completed action, not the upcoming one", () => {
  const script = read("public/app.js");
  const server = read("server.js");

  assert.match(script, /lastResult: table\.lastResult \|\| null,/);
  assert.doesNotMatch(script, /lastResult: event\?\.result \|\| null,/);
  assert.match(server, /score: scoreRoom\(room\),\s*lastResult: room\.lastResult\s*\};/);
});

test("an early needed discard remains available after thirty more discards", () => {
  const client = loadClientForUiStateTest();
  const spent = Array.from({ length: 30 }, (_, i) => ({
    id: String(i), color: ["blue", "white", "green"][i % 3], rank: 1 + i % 5
  }));
  const room = {
    code: "TEST",
    fireworks: { red: 4, blue: 5, white: 5, green: 5 },
    discard: [{ id: "last-red", color: "red", rank: 5 }, ...spent]
  };
  client.renderDiscard(room);
  assert.equal(client.neededDiscardPile.children[0].dataset.cardId, "last-red");
  assert.equal(client.spentDiscardPile.children.length, 30);
});

test("replay discard targeting uses the displayed replay snapshot", () => {
  const client = loadClientForUiStateTest();
  const discardedCard = { id: "r3", color: "red", rank: 3 };
  client.state.room = {
    code: "ROOM",
    status: "ended",
    fireworks: { red: 5 },
    players: []
  };
  client.state.replay = {
    ...client.state.replay,
    isOpen: true,
    index: 0,
    data: {
      code: "ROOM",
      colors: [{ id: "red", label: "Red" }],
      settings: { maxHints: 8, maxBombs: 3 },
      actionEvents: [
        {
          seq: 1,
          type: "discard",
          result: { action: "discard", type: "discard", cardId: discardedCard.id, card: discardedCard },
          hands: { A: [], B: [] },
          table: { deckCount: 40, discard: [], fireworks: { red: 2 }, bombs: 0, hints: 7 },
          knowledge: { A: { cards: {} }, B: { cards: {} } }
        }
      ],
      layoutEvents: []
    }
  };

  assert.equal(client.discardBucketForCard(discardedCard), client.neededDiscardPile);
});

test("replay timeline shows start plus moves, filtering layouts and end-game", () => {
  const client = loadClientForUiStateTest();
  client.state.replay.data = {
    actionEvents: [
      { seq: 1, type: "start", hands: {}, table: {}, knowledge: {} },
      { seq: 2, type: "play", result: { action: "play" }, hands: {}, table: {}, knowledge: {} },
      { seq: 4, type: "end-game", hands: {}, table: {}, knowledge: {} }
    ],
    layoutEvents: [
      { seq: 3, type: "layout", seat: "A", hands: {}, table: {}, knowledge: {} }
    ]
  };

  const r1 = client.replayTimelineEvents().map((e) => e.type);
  const e1 = ["start", "play"];
  assert.equal(r1.length, e1.length, `First timeline length should be 2, got ${r1.length}`);
  for (let i = 0; i < r1.length; i++) {
    assert.equal(r1[i], e1[i], `Element ${i} should be ${e1[i]}, got ${r1[i]}`);
  }

  client.setReplayLayoutCheckpointsVisible(true, { update: false });
  const r2 = client.replayTimelineEvents().map((e) => e.type);
  const e2 = ["start", "play", "layout"];
  assert.equal(r2.length, e2.length, `Second timeline length should be 3, got ${r2.length}`);
  for (let i = 0; i < r2.length; i++) {
    assert.equal(r2[i], e2[i], `Element ${i} should be ${e2[i]}, got ${r2[i]}`);
  }
});

test("rainbow cards are included as a sixth suit", () => {
  const server = read("server.js");
  const script = read("public/app.js");

  assert.match(server, /id: "rainbow", label: "Rainbow"/);
  assert.match(script, /id: "rainbow", label: "Rainbow"/);
});

test("a slow discard reply cannot undo the partner's next turn", async () => {
  const room = {
    code: "TEST", status: "playing", version: 1, turnSeat: "A",
    players: [{ seat: "A", hand: [{ id: "a1" }] }, { seat: "B", hand: [{ id: "b1" }] }]
  };
  const reply = { ...room, version: 2, turnSeat: "B" };
  const client = loadClientForUiStateTest({
    fetch: async () => ({ ok: true, json: async () => reply })
  });
  client.state.room = room;
  client.state.isOnline = true;
  client.state.selectedCards.A = ["a1"];
  client.selfDiscardButton.dispatchEvent("click");
  assert.equal(client.state.pendingAction, true);

  // The event stream can deliver both turns before the first HTTP reply resolves.
  const latest = { ...room, version: 3, turnSeat: "A" };
  client.state.room = latest;
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(client.state.pendingAction, false);
  assert.equal(client.state.room, latest);
});

test("restarting before the first move cancels the other phone's pending confirmation", () => {
  const client = loadClientForUiStateTest();
  client.state.room = {
    code: "TEST", status: "playing", version: 1, turnSeat: "A",
    players: [], fireworks: {}, discard: []
  };
  const dialog = client.document.querySelector("#confirmSheet");
  dialog.open = true;
  dialog.close = (result) => { dialog.open = false; dialog.returnValue = result; };

  client.applyRoomState({ ...client.state.room, presence: { A: true, B: true } });
  assert.equal(dialog.open, true);
  client.applyRoomState({ ...client.state.room, turnSeat: "B" });
  assert.equal(dialog.open, false);
  assert.equal(dialog.returnValue, "cancel");
});
