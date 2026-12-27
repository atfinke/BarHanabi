const HAND_SIZE = 5;
const SEAT_DEBUG = isLocalDebugHost() && new URLSearchParams(window.location.search).get("debug") === "true";
const TURN_STATUS_DOUBLE_TAP_MS = 450;
const SEAT_SWITCH_PROMPT_GUARD_MS = 600;
const RECONNECT_NOTICE_MS = 500;
const ACTION_MOVE_MS = 650;
const DISCARD_MOVE_MS = 500;
const REPLAY_ACTION_FLIP_MS = 220;
const DRAW_CARD_MOVE_MS = 390;
const CARD_LAYOUT_SYNC_MS = 50;
const CARD_LAYOUT_ANIMATION_MS = 220;
const DISCARD_CARD_WIDTH = 34;
const DISCARD_CARD_HEIGHT = DISCARD_CARD_WIDTH * 510 / 322;
const MISPLAY_DEFLECT_AT_MS = 550;
const MISPLAY_SECOND_LEG_MS = 350;
const ACTION_ANIMATION_TIMINGS = {
  move: ACTION_MOVE_MS,
  discard: DISCARD_MOVE_MS,
  misplayDeflectAt: MISPLAY_DEFLECT_AT_MS,
  misplaySecondLeg: MISPLAY_SECOND_LEG_MS
};
const REPLAY_ACTION_ANIMATION_TIMINGS = ACTION_ANIMATION_TIMINGS;
const PLAYER_PREFERENCES_STORAGE_KEY = "barHanabiPreferences:v1";
const VALID_HINT_PREFERENCES = [1, 2, 3, 4, 5, 6, 7, 8];
const VALID_BOMB_PREFERENCES = [0, 1, 2, 3];
const DEFAULT_PLAYER_PREFERENCES = Object.freeze({
  hints: 8,
  bombs: 3,
  rainbow: true,
  autoClue: false,
  manualRotation: false,
  replayLayoutSteps: false
});
const COLORS = [
  { id: "red", label: "Red" },
  { id: "yellow", label: "Yellow" },
  { id: "green", label: "Green" },
  { id: "blue", label: "Blue" },
  { id: "white", label: "White" },
  { id: "rainbow", label: "Rainbow" }
];

const state = {
  room: null,
  currentCode: null,
  roomId: null,
  inviteTag: null,
  mySeat: "A",
  selectedCards: { A: [], B: [] },
  peerSelectedCards: { A: [], B: [] },
  previewNumber: 0,
  commands: new Map(),
  retries: 0,
  queuedMoves: new Map(),
  layoutNumber: 0,
  localLayouts: {},
  layoutAnimationCardIds: {},
  layoutAnimationTimers: {},
  appliedClueSelectionKey: "",
  activeDrag: null,
  pendingAction: false,
  pendingRoom: null,
  events: null,
  isOnline: false,
  reconnectTimer: null,
  partnerSeen: false,
  seenCardIds: new Set(),
  hasRenderedRoom: false,
  lastAnimatedResultKey: "",
  discardRenderKey: "",
  fireworkRenderKey: "",
  liveActionAnimation: null,
  finale: null,
  pendingDrawAnimation: null,
  toastTimer: null,
  clueChooserResolve: null,
  deckRevealRenderKey: null,
  replay: {
    data: null,
    isOpen: false,
    index: 0,
    handViews: { A: "knowledge", B: "cards" },
    settings: { showLayoutCheckpoints: false },
    loading: false,
    autoOpenedCode: null,
    actionAnimation: null,
    suppressedEnterCardIds: []
  }
};

const setupView = document.querySelector("#setupView");
const gameView = document.querySelector("#gameView");
const createRoomButton = document.querySelector("#createRoomButton");
const inviteButton = document.querySelector("#inviteButton");
const inviteNotice = document.querySelector("#inviteNotice");
const joinForm = document.querySelector("#joinForm");
const hintSetting = document.querySelector("#hintSetting");
const bombSetting = document.querySelector("#bombSetting");
const rainbowSetting = document.querySelector("#rainbowSetting");
const roomCodeInput = document.querySelector("#roomCodeInput");
const roomCodeLabel = document.querySelector("#roomCodeLabel");
const turnStatus = document.querySelector("#turnStatus");
const deckTile = document.querySelector("#deckTile");
const deckCount = document.querySelector("#deckCount");
const discardSheet = document.querySelector("#discardSheet");
const inspectDiscards = document.querySelector("#inspectDiscards");
const resultSheet = document.querySelector("#resultSheet");
const confirmSheet = document.querySelector("#confirmSheet");
const finalLink = document.querySelector("#finalLink");
const bombCount = document.querySelector("#bombCount");
const hintCount = document.querySelector("#hintCount");
const fireworks = document.querySelector("#fireworks");
const selfHand = document.querySelector("#selfHand");
const selfClueLabel = document.querySelector("#selfClueLabel");
const opponentClueLabel = document.querySelector("#opponentClueLabel");
const opponentHand = document.querySelector("#opponentHand");
const selfPlayButton = document.querySelector("#selfPlayButton");
const selfDiscardButton = document.querySelector("#selfDiscardButton");
const clueButton = document.querySelector("#clueButton");
const clueActionLabel = document.querySelector("#clueActionLabel");
const selfControls = document.querySelector(".self-controls");
const rotationWheel = document.querySelector("#rotationWheel");
const rotationReading = document.querySelector("#rotationReading");
const settingsRoomLink = document.querySelector("#settingsRoomLink");
const settingsCode = document.querySelector("#settingsCode");
const roomPresence = document.querySelector("#roomPresence");
const seatName = document.querySelector("#seatName");
const settingsButton = document.querySelector("#settingsButton");
const settingsPopover = document.querySelector("#settingsPopover");
const settingsCloseButton = document.querySelector("#settingsCloseButton");
const autoClueToggle = document.querySelector("#autoCluePreviewToggle");
const manualRotationToggle = document.querySelector("#manualRotationToggle");
const replayLayoutStepsSetting = document.querySelector("#replayLayoutStepsSetting");
const replayLayoutStepsToggle = document.querySelector("#replayLayoutStepsToggle");
const resetButton = document.querySelector("#resetButton");
const forfeitButton = document.querySelector("#forfeitButton");
const replayPanel = document.querySelector("#replayPanel");
const replayPreviousButton = document.querySelector("#replayPreviousButton");
const replayNextButton = document.querySelector("#replayNextButton");
const replayTrack = document.querySelector("#replayTrack");
const replayMarkers = document.querySelector("#replayMarkers");
const replayTimeline = document.querySelector("#replayTimeline");
const replayCsvButton = document.querySelector("#replayCsvButton");
const selfFlipButton = document.querySelector("#selfFlipButton");
const opponentFlipButton = document.querySelector("#opponentFlipButton");
const neededDiscardPile = document.querySelector("#neededDiscardPile");
const spentDiscardPile = document.querySelector("#spentDiscardPile");
const toast = document.querySelector("#toast");
const clueChooser = document.querySelector("#clueChooser");
const clueChooserOptions = document.querySelector("#clueChooserOptions");
const clueChooserCancel = document.querySelector("#clueChooserCancel");
const deckReveal = document.querySelector("#deckReveal");
const deckRevealGrid = document.querySelector("#deckRevealGrid");
const deckRevealCount = document.querySelector("#deckRevealCount");
const deckRevealCloseButton = document.querySelector("#deckRevealCloseButton");

let lastTurnStatusTapAt = 0;
let lastSeatSwitchPromptAt = 0;

function setSetupPending(pending) {
  if (!pending && state.currentCode && !state.room) return;
  if (pending) toast.classList.add("hidden");
  createRoomButton.disabled = pending;
  inviteButton.disabled = pending;
  roomCodeInput.readOnly = pending;
  joinForm.querySelector("button").disabled = pending || !roomCodeInput.validity.valid;
  setupView.setAttribute("aria-busy", String(pending));
}

createRoomButton.addEventListener("click", async () => {
  if (createRoomButton.disabled) return;
  setSetupPending(true);
  try {
    const room = await request("/api/rooms", {
      method: "POST",
      body: readSetupSettings()
    });
    await enterRoom(room.code, { defaultSeat: "A", forceSeat: true });
  } catch (error) {
    showToast(error.message);
  } finally {
    setSetupPending(false);
  }
});

// Avoid silently joining the first three digits of a longer pasted number.
roomCodeInput.addEventListener("paste", (event) => {
  if (!event.clipboardData || roomCodeInput.readOnly) return;
  const text = event.clipboardData.getData("text").trim();
  if (/^\d{1,2}$/.test(text) &&
      roomCodeInput.value.length - (roomCodeInput.selectionEnd - roomCodeInput.selectionStart) + text.length <= 3) return;
  event.preventDefault();
  if (/^\d{3}$/.test(text)) {
    roomCodeInput.value = text;
    joinForm.requestSubmit();
  }
});

roomCodeInput.addEventListener("input", (event) => {
  if (event.isComposing || roomCodeInput.readOnly) return;
  roomCodeInput.value = roomCodeInput.value.replace(/\D/g, "");
  const complete = roomCodeInput.validity.valid;
  joinForm.querySelector("button").disabled = !complete;
  if (complete) joinForm.requestSubmit();
});

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = roomCodeInput.value;
  if (!roomCodeInput.validity.valid || createRoomButton.disabled) return;
  setSetupPending(true);
  try {
    await enterRoom(code, { defaultSeat: "B" });
    if (!state.currentCode) roomCodeInput.select();
  } catch (error) {
    showToast(error.message);
  } finally {
    setSetupPending(false);
  }
});

const switchSeatButton = document.querySelector("#switchSeatButton");
switchSeatButton.hidden = !SEAT_DEBUG;
if (SEAT_DEBUG) {
  turnStatus.setAttribute("role", "button");
  turnStatus.tabIndex = 0;
  turnStatus.title = "Double tap to switch player";
  turnStatus.addEventListener("click", handleTurnStatusTap);
  turnStatus.addEventListener("keydown", handleTurnStatusKeyDown);
  switchSeatButton.addEventListener("click", () => {
    closeSettingsPopover();
    confirmSeatSwitch();
  });
}
roomCodeLabel.addEventListener("click", shareRoomLink);
deckTile.addEventListener("click", () => openDeckReveal());
selfPlayButton.addEventListener("click", () => actionSelected(state.mySeat, "play"));
selfDiscardButton.addEventListener("click", () => actionSelected(state.mySeat, "discard"));
clueButton.addEventListener("click", () => giveClue());
rotationWheel.addEventListener("pointerdown", handleRotationWheelPointerDown);
rotationWheel.addEventListener("keydown", handleRotationKey);
settingsRoomLink.addEventListener("click", shareRoomLink);
for (const surface of [selfHand, opponentHand]) {
  surface.addEventListener("pointerdown", (event) => {
    if (event.target !== surface || !canArrangeOwnCards() || state.activeDrag) return;
    const seat = surface === selfHand ? state.mySeat : opponentSeat();
    const ids = selectedCardIds(seat);
    if (!ids.length) return;
    state.selectedCards[seat] = [];
    updateSelectionClasses();
    syncLiveClueSelection(seat);
  });
}
hintSetting.addEventListener("change", savePlayerPreferences);
bombSetting.addEventListener("change", savePlayerPreferences);
rainbowSetting.addEventListener("change", savePlayerPreferences);
autoClueToggle.addEventListener("change", () => {
  savePlayerPreferences();
  updateActionButtons();
});
manualRotationToggle.addEventListener("change", () => {
  savePlayerPreferences();
  handleManualRotationToggle();
});
settingsButton.addEventListener("click", () => toggleSettingsPopover());
settingsCloseButton.addEventListener("click", () => closeSettingsPopover());
settingsPopover.addEventListener("click", (event) => {
  if (event.target === settingsPopover) {
    closeSettingsPopover();
  }
});
replayLayoutStepsToggle.addEventListener("change", () => {
  setReplayLayoutCheckpointsVisible(replayLayoutStepsToggle.checked);
  savePlayerPreferences();
});
replayPreviousButton.addEventListener("click", () => stepReplay(-1));
replayNextButton.addEventListener("click", () => stepReplay(1));
replayTimeline.addEventListener("input", () => setReplayIndex(Number(replayTimeline.value)));
replayCsvButton.addEventListener("click", () => downloadReplayCsv());
selfFlipButton.addEventListener("click", () => toggleReplayHandView(state.mySeat));
opponentFlipButton.addEventListener("click", () => toggleReplayHandView(opponentSeat()));
clueChooserCancel.addEventListener("click", () => closeClueChooser(null));
clueChooser.addEventListener("click", (event) => {
  if (event.target === clueChooser) {
    closeClueChooser(null);
  }
});
deckRevealCloseButton.addEventListener("click", () => closeDeckReveal());
deckReveal.addEventListener("click", (event) => {
  if (event.target === deckReveal) {
    closeDeckReveal();
  }
});
window.addEventListener("keydown", (event) => {
  if (replayIsOpen() && !gameView.inert && !resultSheet.open && !confirmSheet.open && !discardSheet.open &&
      !event.altKey && !event.metaKey && !event.ctrlKey && event.target !== replayTimeline &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    stepReplay(event.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (event.key === "Escape" && !deckReveal.classList.contains("hidden")) {
    closeDeckReveal();
  } else if (event.key === "Escape" && !clueChooser.classList.contains("hidden")) {
    closeClueChooser(null);
  } else if (event.key === "Escape" && !settingsPopover.classList.contains("hidden")) {
    closeSettingsPopover();
  }
});

inspectDiscards.addEventListener("click", () => {
  renderDiscardSheet(tableDisplayRoom());
  discardSheet.showModal();
});
discardSheet.addEventListener("click", (event) => {
  if (event.target !== discardSheet) return;
  const { left, right, top, bottom } = discardSheet.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    discardSheet.close();
  }
});
finalLink.addEventListener("click", showResult);
document.querySelector("#viewReplay").addEventListener("click", () => {
  if (state.replay.failed && !state.replay.loading) fetchReplay({ openAtLatest: true });
  // The results sheet reads the replay automatically. Only count a deliberate view.
  if (state.replay.data && !state.replay.reported) {
    state.replay.reported = true;
    fetch("/api/replay-view?" + roomQuery(), {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: state.room.code, endedAt: state.replay.data.endedAt })
    }).catch(() => {});
  }
});
document.querySelector("#playAgain").addEventListener("click", restartRoom);
resetButton.addEventListener("click", restartRoom);

function confirmChange(title, detail, label, destructive = false) {
  if (confirmSheet.open) return Promise.resolve(false);
  document.querySelector("#confirmTitle").textContent = title;
  document.querySelector("#confirmDetail").textContent = detail;
  const accept = document.querySelector("#confirmAction");
  accept.textContent = label;
  accept.classList.toggle("danger-outline", destructive);
  confirmSheet.returnValue = "cancel";
  return new Promise((resolve) => {
    confirmSheet.addEventListener("close", () => resolve(confirmSheet.returnValue === "accept"), { once: true });
    confirmSheet.showModal();
  });
}

async function restartRoom() {
  closeSettingsPopover();
  const ended = state.room?.status === "ended";
  const agreed = ended
    ? await confirmChange("Rematch?", "Replaces this replay for both players.", "Rematch")
    : await confirmChange("Restart game?", "Both hands will be redealt.", "Restart", true);
  if (!agreed) return;
  const updated = await action({ type: "reset" });
  if (updated) {
    resetReplayState();
    resetLocalSelections({ update: false });
    applyRoomState(updated);
  }
}

forfeitButton.addEventListener("click", async () => {
  closeSettingsPopover();
  if (!state.room || state.room.status === "ended") return;
  if (!await confirmChange("Forfeit game?", "Ends play for both players.", "Forfeit", true)) return;
  const updated = await action({ type: "forfeit" });
  if (updated) {
    resetLocalSelections({ update: false });
    applyRoomState(updated);
  }
});

window.addEventListener("hashchange", () => {
  const code = readHashRoom();
  if (code && code !== state.currentCode) {
    enterRoom(code, { defaultSeat: "B" });
  }
});

window.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    reconnectCurrentRoom();
  } else {
    settleTableMotion();
  }
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted) reconnectCurrentRoom();
});

window.addEventListener("offline", () => {
  if (state.room) setConnection(false);
});
window.addEventListener("online", () => {
  if (!state.isOnline) reconnectCurrentRoom();
});

applyPlayerPreferences(loadPlayerPreferences());

const initialRoom = readHashRoom();
const invitePath = /^\/join(?:\/|$)/.test(window.location.pathname);
if (invitePath) {
  const match = /^\/join\/(\d{3})\/([0-9a-f]{12})\/?$/.exec(window.location.pathname);
  prepareInvite(match?.[1], match?.[2]);
} else if (initialRoom) {
  enterRoom(initialRoom, { defaultSeat: "B" });
} else {
  window.addEventListener("load", warmCardArt, { once: true });
}

// Fetch just public link metadata. A new visitor must tap Join before we
// subscribe to a seat, even if their messaging app runs page JavaScript.
async function prepareInvite(code, tag) {
  setupView.classList.add("invited");
  try {
    const room = code && await request("/api/rooms?code=" + encodeURIComponent(code));
    if (state.currentCode) return;
    if (!room || room.inviteTag !== tag) return showInvalidInvite();
    const known = room.seat;
    if (known) {
      await enterRoom(code, { defaultSeat: known, tag });
      return;
    }
    inviteButton.textContent = (room.status === "ended" ? "Replay " : "Join ") + code;
    inviteButton.hidden = false;
    inviteButton.onclick = () => enterRoom(code, { defaultSeat: "B", tag });
  } catch (error) {
    showInvalidInvite(error.status !== 404);
  }
}

function showInvalidInvite(offline = false) {
  inviteButton.hidden = true;
  setupView.classList.remove("invited");
  inviteNotice.textContent = offline ? "Couldn’t connect. Try again." : "This game link has expired.";
  inviteNotice.hidden = false;
  if (!offline) replaceGameUrl("/");
}

function readHashRoom() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  return (params.get("room") || "").trim().toUpperCase();
}

function readSetupSettings() {
  return {
    hints: Number(hintSetting.value),
    bombs: Number(bombSetting.value),
    rainbow: rainbowSetting.checked
  };
}

function loadPlayerPreferences() {
  const rawPreferences = storageGetItem(PLAYER_PREFERENCES_STORAGE_KEY);
  if (!rawPreferences) {
    return DEFAULT_PLAYER_PREFERENCES;
  }

  try {
    return normalizePlayerPreferences(JSON.parse(rawPreferences));
  } catch {
    return DEFAULT_PLAYER_PREFERENCES;
  }
}

function applyPlayerPreferences(preferences) {
  const normalized = normalizePlayerPreferences(preferences);
  hintSetting.value = String(normalized.hints);
  bombSetting.value = String(normalized.bombs);
  rainbowSetting.checked = normalized.rainbow;
  autoClueToggle.checked = normalized.autoClue;
  manualRotationToggle.checked = normalized.manualRotation;
  replayLayoutStepsToggle.checked = normalized.replayLayoutSteps;
  state.replay.settings.showLayoutCheckpoints = normalized.replayLayoutSteps;
}

function savePlayerPreferences() {
  storageSetItem(PLAYER_PREFERENCES_STORAGE_KEY, JSON.stringify(readPlayerPreferences()));
}

function readPlayerPreferences() {
  return normalizePlayerPreferences({
    ...readSetupSettings(),
    autoClue: autoClueToggle.checked,
    manualRotation: manualRotationToggle.checked,
    replayLayoutSteps: replayLayoutStepsToggle.checked
  });
}

function normalizePlayerPreferences(preferences = {}) {
  const source = preferences && typeof preferences === "object" ? preferences : {};
  return {
    hints: normalizePreferenceOption(source.hints, VALID_HINT_PREFERENCES, DEFAULT_PLAYER_PREFERENCES.hints),
    bombs: normalizePreferenceOption(source.bombs, VALID_BOMB_PREFERENCES, DEFAULT_PLAYER_PREFERENCES.bombs),
    rainbow: normalizeBooleanPreference(source.rainbow, DEFAULT_PLAYER_PREFERENCES.rainbow),
    autoClue: normalizeBooleanPreference(source.autoClue, DEFAULT_PLAYER_PREFERENCES.autoClue),
    manualRotation: normalizeBooleanPreference(source.manualRotation, DEFAULT_PLAYER_PREFERENCES.manualRotation),
    replayLayoutSteps: normalizeBooleanPreference(source.replayLayoutSteps, DEFAULT_PLAYER_PREFERENCES.replayLayoutSteps)
  };
}

function normalizePreferenceOption(value, validValues, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  const normalized = Math.trunc(number);
  return validValues.includes(normalized) ? normalized : fallback;
}

function normalizeBooleanPreference(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

async function enterRoom(code, options = {}) {
  const normalizedCode = String(code || "").trim().toUpperCase();
  setSetupPending(true);
  let room;
  try {
    room = await request(`/api/rooms?code=${encodeURIComponent(normalizedCode)}`);
  } catch (error) {
    leaveRoom(error.status === 404 ? "Game not found. Check the code." : "Couldn’t connect. Try again.");
    return;
  }

  if (options.tag && options.tag !== room.inviteTag) {
    setSetupPending(false);
    showInvalidInvite();
    return;
  }
  // A shared link is never a seat credential. A returning browser presents
  // its room cookie, and the server alone assigns the viewing perspective.
  try {
    if (options.forceSeat && room.seat !== "A") throw new Error("Enable cookies to play.");
    const query = new URLSearchParams({ code: room.code, roomId: room.roomId, tag: room.inviteTag });
    const claim = await request("/api/claim?" + query, { method: "POST" });
    state.mySeat = claim.seat;
  } catch (error) {
    leaveRoom(error.message);
    return;
  }
  clearCommands();
  state.retries = 0;
  resetLocalSelections();
  resetReplayState({ update: false });
  state.room = null;
  state.hasRenderedRoom = false;
  // A short code may belong to an unrelated game after a server restart.
  state.roomId = room.roomId;
  state.inviteTag = room.inviteTag;
  resetReplayHandViews();
  state.partnerSeen = false;
  state.currentCode = normalizedCode;
  replaceGameUrl(roomShareUrl(normalizedCode));
  connectEvents(normalizedCode);
}

// Request every face in a fixed order. A concealed play can flip immediately
// even when this phone has not yet seen the face.
function warmCardArt() {
  for (const color of COLORS) {
    for (let rank = 1; rank <= 5; rank++) {
      const image = new Image();
      image.fetchPriority = "low";
      image.src = cardAssetPath({ color: color.id, rank });
    }
  }
}

function updateRoomCodeLabel(code) {
  const normalizedCode = String(code || state.currentCode || state.room?.code || "").trim().toUpperCase();
  if (state.isOnline && otherPlayerConnected()) state.partnerSeen = true;
  const status = roomCodeStatus(normalizedCode);
  const target = state.room?.status === "ended" ? "replay" : "game";
  const action = globalThis.navigator?.share ? `Share ${target}` : `Copy ${target} link`;
  settingsCode.textContent = normalizedCode;
  settingsRoomLink.setAttribute("aria-label", `${action} ${normalizedCode}`);
  settingsRoomLink.title = action;
  if (SEAT_DEBUG) seatName.textContent = `Seat ${state.mySeat}`;
  roomPresence.dataset.presence = status.presence;
  if (roomPresence.textContent !== status.detail) roomPresence.textContent = status.detail;
  // Keep the previous partner indicator during a brief local interruption.
  if (status.presence === "reconnecting") return;
  if (roomCodeLabel.textContent !== status.label) roomCodeLabel.textContent = status.label;
  roomCodeLabel.dataset.presence = status.presence;
  roomCodeLabel.setAttribute("aria-label", `${action} ${normalizedCode}`);
  roomCodeLabel.setAttribute("aria-description", status.detail);
  roomCodeLabel.title = `${status.detail} · ${action}`;
}

function roomCodeStatus(code) {
  if (state.room && !state.isOnline) {
    return { presence: "reconnecting", detail: "Reconnecting…" };
  }
  if (otherPlayerConnected()) {
    return { label: "", presence: "connected", detail: "Connected" };
  }
  if (state.partnerSeen) {
    return { label: "", presence: "away", detail: "Partner away" };
  }
  return { label: code, presence: "code", detail: "Waiting" };
}

function storageGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function normalizeSeatOption(seat, fallbackSeat) {
  const normalized = String(seat || "").toUpperCase();
  return normalized === "A" || normalized === "B" ? normalized : fallbackSeat;
}

function handleTurnStatusTap(event) {
  if (!state.room) return;
  const now = Date.now();
  if (event.detail >= 2 || now - lastTurnStatusTapAt <= TURN_STATUS_DOUBLE_TAP_MS) {
    event.preventDefault();
    lastTurnStatusTapAt = 0;
    confirmSeatSwitch();
    return;
  }
  lastTurnStatusTapAt = now;
}

function handleTurnStatusKeyDown(event) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  confirmSeatSwitch();
}

async function confirmSeatSwitch() {
  if (!state.room) return;
  const now = Date.now();
  if (now - lastSeatSwitchPromptAt < SEAT_SWITCH_PROMPT_GUARD_MS) return;
  lastSeatSwitchPromptAt = now;

  const nextSeat = opponentSeat();
  if (!await confirmChange(`Switch to seat ${nextSeat}?`, "", "Switch")) return;
  switchSeat(nextSeat);
}

function toggleSettingsPopover() {
  if (settingsPopover.classList.contains("hidden") || settingsPopover.classList.contains("is-closing")) {
    openSettingsPopover();
  } else {
    closeSettingsPopover();
  }
}

function openPopover({ element, trigger, onOpen }) {
  state.activeDrag?.cancel?.();
  gameView.inert = true;
  element.classList.remove("hidden", "is-closing");
  element.setAttribute("aria-hidden", "false");
  trigger?.setAttribute("aria-expanded", "true");
  element.getBoundingClientRect();
  requestAnimationFrame(() => {
    if (element.classList.contains("is-closing") || element.classList.contains("hidden")) return;
    element.classList.add("is-open");
    onOpen?.();
  });
}

function closePopover({ element, trigger, immediate = false, onFinish }) {
  if (!element || element.classList.contains("hidden")) return;
  element.classList.remove("is-open");
  element.classList.add("is-closing");
  element.setAttribute("aria-hidden", "true");
  trigger?.setAttribute("aria-expanded", "false");
  gameView.inert = false;
  if (element.contains(document.activeElement)) {
    trigger?.focus({ preventScroll: true });
  }

  const finish = () => {
    if (!element.classList.contains("is-closing")) return;
    element.classList.add("hidden");
    element.classList.remove("is-closing");
    onFinish?.();
  };

  if (immediate) {
    finish();
    return;
  }
  // Follow the compositor, including when a partially opened sheet reverses.
  afterTransitions(element.firstElementChild || element, finish);
}

const pendingTransitions = new WeakMap();
function afterTransitions(element, finish) {
  pendingTransitions.delete(element);
  const animations = element.getAnimations?.() || [];
  if (!animations.length) return finish();
  // Orientation changes can cancel an exit without reopening its sheet.
  // Only the most recent exit may clean up. Callers check for a reopen.
  pendingTransitions.set(element, finish);
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
    if (pendingTransitions.get(element) !== finish) return;
    pendingTransitions.delete(element);
    finish();
  });
}

function openSettingsPopover() {
  openPopover({
    element: settingsPopover,
    trigger: settingsButton,
    onOpen: () => settingsPopover.querySelector("button, input")?.focus({ preventScroll: true })
  });
  renderReplaySettingsControls();
}

function closeSettingsPopover() {
  closePopover({
    element: settingsPopover,
    trigger: settingsButton
  });
}

function updateDeckRevealState(room) {
  if (!room) return;
  const canRevealDeck = room.status === "ended" && Array.isArray(room.remainingDeck) && room.remainingDeck.length > 0;
  deckTile.disabled = !canRevealDeck;
  deckTile.classList.toggle("is-revealable", canRevealDeck);
  const deckRevealCollapsed = deckReveal.classList.contains("hidden") || deckReveal.classList.contains("is-closing");
  deckTile.setAttribute("aria-expanded", deckRevealCollapsed ? "false" : "true");
  deckTile.setAttribute("aria-label", canRevealDeck
    ? `Show remaining deck (${room.remainingDeck.length} ${room.remainingDeck.length === 1 ? "card" : "cards"})`
    : `Deck (${room.deckCount} ${room.deckCount === 1 ? "card" : "cards"})`);
  if (canRevealDeck) {
    renderRemainingDeck(room.remainingDeck);
  } else {
    closeDeckReveal({ immediate: true });
  }
}

function openDeckReveal() {
  if (deckTile.disabled || !Array.isArray(state.room?.remainingDeck)) return;
  openPopover({
    element: deckReveal,
    trigger: deckTile,
    onOpen: () => deckRevealCloseButton.focus({ preventScroll: true })
  });
}

function closeDeckReveal(options = {}) {
  closePopover({
    element: deckReveal,
    trigger: deckTile,
    immediate: options.immediate
  });
}

function renderRemainingDeck(cards) {
  const renderKey = [state.room.code, ...cards.map((card) => card.id)].join("|");
  if (renderKey === state.deckRevealRenderKey) return;
  state.deckRevealRenderKey = renderKey;

  deckRevealCount.textContent = cards.length;
  deckRevealGrid.replaceChildren(...cards.map((card) => createMiniCard(card)));
}

function switchSeat(nextSeat) {
  if (!SEAT_DEBUG) return;
  const normalizedSeat = normalizeSeatOption(nextSeat, state.mySeat);
  if (normalizedSeat === state.mySeat) return;
  state.partnerSeen = false;
  clearCommands();
  cancelReplayActionAnimation();
  state.mySeat = normalizedSeat;
  resetReplayHandViews();
  resetLocalSelections();
  // A test switch must not overwrite the player's remembered seat.
  if (state.room) {
    connectEvents(state.room.code);
    // The previous stream cannot supply the new opponent's faces. Deal both
    // hands from the first snapshot for this seat instead of flashing backs.
    if (!replayIsOpen()) {
      state.hasRenderedRoom = false;
      opponentHand.replaceChildren();
      selfHand.replaceChildren();
      return;
    }
  }
  render();
}

function leaveRoom(message) {
  if (state.events) {
    state.events.close();
    state.events = null;
  }
  window.clearTimeout(state.retryTimer);
  window.clearTimeout(state.handshake);
  clearCommands();
  state.queuedMoves.clear();
  state.currentCode = null;
  state.roomId = null;
  state.inviteTag = null;
  state.room = null;
  setConnection(false);
  setSetupPending(false);
  state.deckRevealRenderKey = null;
  cancelLiveFlight();
  state.seenCardIds.clear();
  resetReplayState({ update: false });
  resetLocalSelections();
  state.hasRenderedRoom = false;
  closeClueChooserImmediately();
  closeDeckReveal({ immediate: true });
  closeSettingsPopover();
  setupView.inert = false;
  setupView.classList.remove("hidden");
  gameView.classList.add("hidden");
  setupView.classList.remove("invited");
  inviteButton.hidden = true;
  replaceGameUrl("/");
  showToast(message);
}

function showFirstDeal() {
  // Preserve the lobby's last frame during the crossfade. The desktop shell
  // changes size as soon as the game becomes visible.
  const { left, top, width, height } = setupView.getBoundingClientRect();
  Object.assign(setupView.style, {
    left: left + "px", top: top + "px", width: width + "px", height: height + "px"
  });
  setupView.inert = true;
  setupView.classList.add("hidden");
  gameView.classList.remove("hidden");
  afterTransitions(setupView, () => {
    Object.assign(setupView.style, { left: "", top: "", width: "", height: "" });
    if (!setupView.classList.contains("hidden")) return;
    setupView.classList.remove("invited");
    inviteButton.hidden = true;
    inviteNotice.hidden = true;
  });
}

function roomQuery() {
  return new URLSearchParams({ code: state.currentCode, roomId: state.roomId, deal: state.room?.deal || "" });
}

function clearCommands() {
  for (const pending of state.commands.values()) {
    window.clearTimeout(pending.timer);
    pending.resolve(null);
  }
  state.commands.clear();
}

function connectEvents(code) {
  window.clearTimeout(state.retryTimer);
  window.clearTimeout(state.handshake);
  state.events?.close();
  setConnection(false);
  const url = new URL("/events", window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = roomQuery();
  if (SEAT_DEBUG) url.searchParams.set("debug", state.mySeat);
  const socket = new WebSocket(url);
  state.events = socket;
  state.handshake = window.setTimeout(() => socket.close(), 10000);

  socket.addEventListener("message", event => {
    if (socket !== state.events) return;
    const packet = JSON.parse(event.data);
    if (packet.type === "motion") {
      if (!state.room || replayIsOpen() || packet.turnId !== state.room.turnId || packet.seat !== opponentSeat()) return;
      const player = playerForSeat(packet.seat);
      const size = surfaceSizeFor(opponentHand);
      for (const { cardId, layout } of packet.moves) {
        const card = player.hand.find(card => card.id === cardId);
        if (!card) continue;
        card.layout = layout;
        const element = cardElementById(opponentHand, cardId);
        if (element) followPartnerCard(element, layout, size);
      }
      return;
    }
    if (packet.type !== "state") return;
    window.clearTimeout(state.handshake);
    const pending = state.commands.get(packet.id);
    if (pending) {
      window.clearTimeout(pending.timer);
      state.commands.delete(packet.id);
      if (packet.error && !pending.silent) showToast(packet.error);
      if (pending.packet.type === "layout-checkpoint" && !state.activeDrag &&
          ![...state.commands.values()].some(item => item.packet.type === "layout-checkpoint")) state.localLayouts = {};
      pending.resolve(packet.error ? null : packet.room);
      // Turn callers handle their own selection and animation cleanup.
      if (!packet.error && pending.packet.type !== "layout-checkpoint") return;
    }
    const firstDeal = !state.room;
    if (firstDeal) showFirstDeal();
    const opening = !state.isOnline;
    if (opening) state.isOnline = true;
    applyRoomState(packet.room);
    if (opening) {
      state.retries = 0;
      setConnection(true);
      for (const entry of state.commands.values()) sendCommand(entry);
      if (state.previewNumber > (state.room.previewNumber || 0)) {
        syncLiveClueSelection(opponentSeat(), { retry: true });
      }
    }
    if (firstDeal) {
      setSetupPending(false);
      if (initialRoom || invitePath) warmCardArt();
    }
  });

  socket.addEventListener("close", () => {
    if (socket !== state.events) return;
    window.clearTimeout(state.handshake);
    setConnection(false);
    state.activeDrag?.cancel?.();
    state.localLayouts = {};
    for (const pending of state.commands.values()) window.clearTimeout(pending.timer);
    if (++state.retries > 7) {
      leaveRoom("Connection lost. Reopen the game.");
      return;
    }
    const delay = Math.min(12000, 350 * 2 ** (state.retries - 1)) * (0.8 + Math.random() * 0.4);
    state.retryTimer = window.setTimeout(async () => {
      if (socket !== state.events) return;
      if (state.retries === 2) {
        const current = await request("/api/rooms?code=" + code).catch(error => error.status === 404 ? {} : null);
        if (socket !== state.events) return;
        if (current && (current.roomId !== state.roomId || !current.seat)) {
          return leaveRoom("Game or seat expired.");
        }
      }
      connectEvents(code);
    }, delay);
  });
}

function reconnectCurrentRoom() {
  if (!state.currentCode || !state.room || state.events?.readyState === WebSocket.CONNECTING) return;
  state.activeDrag?.cancel?.();
  state.localLayouts = {};
  connectEvents(state.currentCode);
}

function sendCommand(entry) {
  window.clearTimeout(entry.timer);
  if (++entry.attempts > 3) {
    state.commands.delete(entry.packet.id);
    entry.resolve(null);
    state.localLayouts = {};
    render();
    showToast("Couldn’t confirm move. Check the table.");
    return;
  }
  const source = state.events;
  source.send(JSON.stringify(entry.packet));
  entry.timer = window.setTimeout(() => {
    if (source === state.events) source.close();
  }, 8000);
}

function applyRoomState(nextRoom) {
  if (nextRoom.deal === state.room?.deal && nextRoom.updatedAt < state.room?.updatedAt) return;
  const previousTableRoom = tableDisplayRoom();
  const deferRenderForDrag = Boolean(state.activeDrag);
  // Presence updates refer to the live room, even while viewing an earlier move.
  const live = !replayIsOpen();
  const animation = live && canAnimateActionResultWithActiveDrag(nextRoom) ? actionAnimationSnapshot(nextRoom) : null;
  if (nextRoom.status !== "ended" && state.room?.status === "ended") {
    resetReplayState({ update: false });
  }
  // A restart before the first move also has version 1, with the other seat starting.
  const newDeal = state.room && (nextRoom.deal !== state.room.deal || nextRoom.version < state.room.version ||
    (nextRoom.version === 1 && nextRoom.turnSeat !== state.room.turnSeat));
  if (confirmSheet.open && (newDeal || nextRoom.status !== state.room?.status)) confirmSheet.close("cancel");
  if (newDeal && discardSheet.open) discardSheet.close();
  if (nextRoom.status === "ended" || newDeal) {
    closeClueChooserImmediately();
  }
  if (newDeal) {
    state.hasRenderedRoom = false;
    state.localLayouts = {};
  }
  const interrupted = liveActionAnimationActive() && (newDeal ||
    nextRoom.turnId !== state.room?.turnId || nextRoom.status !== state.room?.status);
  if (animation || interrupted || !state.hasRenderedRoom) cancelLiveFlight();
  if (animation) {
    animation.ghost = animation.result.type === "firework" ? createFireworkGhost(animation.result) : null;
    if (animation.replacement) {
      state.pendingDrawAnimation = {
        key: animation.key,
        seat: animation.replacement.seat,
        cardId: animation.replacement.card.id
      };
    } else {
      clearPendingDrawAnimation(animation.key, { update: false });
    }
  }
  if (animation) state.liveActionAnimation = animation;
  // An accessible, instantaneous move still has one audible/tactile result.
  if (live && !animation && state.hasRenderedRoom && nextRoom.lastResult?.card &&
      resultIdentity(nextRoom.lastResult) !== resultIdentity(previousTableRoom?.lastResult)) {
    const result = nextRoom.lastResult;
    window.tableFeedback?.play(isMissedPlayResult(result) ? "miss" : landingSound(result));
  }
  const previousClue = state.room?.clueSelection;
  if (live && state.hasRenderedRoom && nextRoom.clueSelection?.committed &&
      selectionKeyPart(nextRoom.clueSelection) !== selectionKeyPart(previousClue)) {
    window.tableFeedback?.play("clue");
  }
  if (nextRoom.turnId !== state.room?.turnId || nextRoom.status === "ended") {
    state.previewNumber = 0;
    state.selectedCards[opponentSeat()] = [];
  }
  state.room = nextRoom;
  // Recover a draft on reload or seat switch. An older echo must never
  // overwrite newer taps, including a clear made while disconnected.
  if (canSelectOpponentCards() && nextRoom.previewNumber > state.previewNumber) {
    state.previewNumber = nextRoom.previewNumber;
    const draft = nextRoom.cluePreview?.cardIds || [];
    state.selectedCards[opponentSeat()] = [...draft];
    if (draft.length) state.selectedCards[state.mySeat] = [];
  }
  if (state.room.status === "ended") {
    ensureReplayOpenAtLatest();
  }
  clearMissingSelections();
  const selectionChanged = applySharedSelection();
  if (deferRenderForDrag) {
    state.pendingRoom = state.room;
    // Keep private layout under the finger while shared clues and turns change.
    if (selectionChanged || animation || interrupted || nextRoom.turnId !== previousTableRoom?.turnId) {
      updateSelectionClasses();
      renderActiveDragSafeState();
    }
    if (animation) {
      if (!animateActionResult(animation)) {
        animation.ghost?.remove();
        clearPendingDrawAnimation(animation.key);
      }
    }
    return;
  }
  render();
  if (animation && !animateActionResult(animation)) {
    animation.ghost?.remove();
    clearPendingDrawAnimation(animation.key);
  }
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "content-type": "application/json"
    },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function action(payload, options = {}) {
  if (!state.room || !state.isOnline || state.events?.readyState !== 1) {
    if (!options.silent) showToast("Reconnecting…");
    return null;
  }
  if (payload.type === "motion" && state.events.bufferedAmount > 8192) return;
  const packet = { ...payload, deal: state.room.deal, turnId: state.room.turnId };
  if (packet.type === "clue-selection" || packet.type === "motion") {
    state.events.send(JSON.stringify(packet));
    return;
  }
  packet.id = crypto.randomUUID();
  return new Promise(resolve => {
    const entry = { packet, resolve, attempts: 0, silent: options.silent };
    state.commands.set(packet.id, entry);
    sendCommand(entry);
  });
}

let sharingInvite = false;
async function shareRoomLink() {
  const code = state.currentCode;
  if (sharingInvite || !code || !state.room) return;
  if (!state.isOnline) return showToast("Reconnecting…");
  sharingInvite = true;
  try {
    // Call share synchronously while the tap still carries user activation.
    if (navigator.share) {
      try {
        await navigator.share({ title: "Bar Hanabi", url: roomShareUrl(code) });
        return;
      } catch (error) {
        if (error.name === "AbortError" || state.currentCode !== code) return;
      }
    }
    await copyRoomLink();
  } finally {
    sharingInvite = false;
  }
}

async function copyRoomLink() {
  const code = state.currentCode || state.room?.code || roomCodeLabel.textContent.trim();
  if (!code) return;

  const url = roomShareUrl(code);
  try {
    await copyTextToClipboard(url);
    showToast("Link copied");
  } catch (error) {
    showToast(`Copy failed · ${code}`);
  }
}

function roomShareUrl(code) {
  const path = state.inviteTag ? "/join/" + code + "/" + state.inviteTag : "/#room=" + encodeURIComponent(code);
  return new URL(path, window.location.origin).href;
}

// Preserve debug mode on reload without putting it in shared invitations.
function replaceGameUrl(path) {
  const url = new URL(path, window.location.origin);
  if (SEAT_DEBUG) url.searchParams.set("debug", "true");
  window.history.replaceState(null, "", url.href);
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  if (typeof document.execCommand !== "function") {
    throw new Error("Clipboard unavailable.");
  }

  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-999px";
  field.style.top = "0";
  field.style.opacity = "0";
  document.body.append(field);
  field.focus();
  field.select();
  field.setSelectionRange(0, field.value.length);
  try {
    const copied = document.execCommand("copy");
    if (!copied) {
      throw new Error("Copy command failed.");
    }
  } finally {
    field.remove();
  }
}

function sendLayouts(moves, final) {
  if (!moves.length || !state.isOnline) return;
  action({ type: final ? "layout-checkpoint" : "motion", number: ++state.layoutNumber, moves },
    { silent: !final });
}

// Keyboard and auto-rotation can change all five cards in one input event.
function queueLayout(cardId, layout) {
  if (!state.queuedMoves.size) Promise.resolve().then(() => {
    const moves = [...state.queuedMoves.values()];
    state.queuedMoves.clear();
    sendLayouts(moves, true);
  });
  state.queuedMoves.set(cardId, { cardId, ...layout });
}

function render() {
  if (!state.room) return;

  const tableRoom = tableDisplayRoom();
  const replayOpen = replayIsOpen();
  const me = playerForSeat(state.mySeat, tableRoom);
  const other = playerForSeat(opponentSeat(), tableRoom);
  const selfReplayView = replayOpen ? replayHandView(state.mySeat) : "knowledge";
  const opponentReplayView = replayOpen ? replayHandView(opponentSeat()) : "cards";
  updateRoomCodeLabel(state.room.code);
  gameView.dataset.replay = replayOpen ? "open" : "closed";
  gameView.dataset.replayAction = state.replay.actionAnimation ? "active" : "idle";

  renderTableControls(tableRoom);
  renderReplayPanel();
  renderReplayHandButtons();

  renderFireworks(tableRoom);
  renderHand(selfHand, me, {
    concealed: !replayOpen || selfReplayView === "knowledge",
    knowledgeSeat: replayOpen && selfReplayView === "knowledge" ? state.mySeat : null,
    movable: !replayOpen,
    replay: replayOpen,
    animateLayout: replayOpen
  });
  renderHand(opponentHand, other, {
    concealed: replayOpen && opponentReplayView === "knowledge",
    knowledgeSeat: replayOpen && opponentReplayView === "knowledge" ? opponentSeat() : null,
    movable: false,
    replay: replayOpen,
    animateLayout: true
  });
  renderRotationWheel();
  renderClueLabels();
  renderDiscard(tableRoom);
  markSeenCards(tableRoom);
}

function renderActiveDragSafeState() {
  if (!state.room) return;

  const tableRoom = tableDisplayRoom();
  updateRoomCodeLabel(state.room.code);
  renderTableControls(tableRoom);

  renderFireworks(tableRoom);
  if (state.activeDrag?.seat !== state.mySeat) {
    renderHand(selfHand, playerForSeat(state.mySeat), { concealed: true, movable: true });
  }
  if (state.activeDrag?.seat !== opponentSeat()) {
    renderHand(opponentHand, playerForSeat(opponentSeat()), { concealed: false, movable: false, animateLayout: true });
  }
  renderRotationWheel();
  renderClueLabels();
  renderDiscard(tableRoom);
  markSeenCards(tableRoom);
}

function renderTurnLabel() {
  const label = gameView.dataset.connection === "reconnecting" && state.room.status === "playing"
    ? "Reconnecting…"
    : replayIsOpen() ? replayStatusText() : turnStatusText(state.room.turnSeat === state.mySeat);
  if (turnStatus.textContent !== label) turnStatus.textContent = label;
  const event = replayIsOpen() ? currentReplayEvent() : null;
  const action = event ? replayActionLabel(event) : "";
  turnStatus.dataset.action = action;
  turnStatus.dataset.outcome = event ? replayMilestone(event) || (event.clue ? "clue" : "") : "";
  turnStatus.setAttribute("aria-label", [label.replace(/…$/, ""), action, turnStatus.title].filter(Boolean).join(". "));
}

function renderTableControls(tableRoom) {
  // Moves are legal as soon as the server accepts the preceding action.
  // Keep the visual handoff on the card's clock, including during SSE echoes.
  updateActionButtons();
  if (state.liveActionAnimation || state.finale) {
    if (gameView.dataset.turn !== "moving") gameView.dataset.departure = gameView.dataset.turn;
    gameView.dataset.turn = "moving";
    return;
  }
  updateDeckRevealState(state.room);
  if (state.room.status === "ended" && !replayIsOpen() && !state.replay.failed) {
    // Keep the last turn in place while the score sheet covers the table.
    renderTableStats(tableRoom);
    return;
  }
  const mine = state.room.turnSeat === state.mySeat;
  renderTurnLabel();
  gameView.dataset.turn = state.room.status === "ended" ? "ended" : mine ? "mine" : "theirs";
  renderTableStats(tableRoom);
}

function renderTableStats(tableRoom) {
  setStatText(deckCount, tableRoom.deckCount);
  setStatText(hintCount, `${tableRoom.hints}/${tableRoom.maxHints}`);
  if (!state.replay.actionAnimation?.awaitingStrike) {
    setStatText(bombCount, `${tableRoom.bombs}/${tableRoom.maxBombs}`);
  }
}

function setStatText(element, value) {
  const text = String(value);
  const previousText = element.dataset.statText;
  if (previousText === text) return;

  const [number, max] = text.split("/");
  element.textContent = number;
  if (max !== undefined) {
    const limit = document.createElement("small");
    limit.textContent = `/${max}`;
    element.append(limit);
  }
  element.dataset.statText = text;
  if (previousText === undefined) return;

  element.animate?.([
    { opacity: .58, transform: "translateY(2px) scale(.94)" },
    { opacity: 1, transform: "none" }
  ], { duration: 215, easing: "ease-out" });
}

function tableDisplayRoom() {
  if (replayIsOpen()) {
    return replayRoom();
  }
  return state.room;
}

function replayIsOpen() {
  return Boolean(state.replay.isOpen && replayTimelineEvents().length);
}

// Replay snapshots are immutable. Scrubbing and hand lookups share one timeline.
const replayTimelines = new WeakMap();

function replayTimelineEvents() {
  const data = state.replay.data;
  if (!data) return [];
  let timelines = replayTimelines.get(data);
  if (!timelines) {
    const actions = (data.actionEvents || [])
      .filter((event) => event.type !== "end-game")
      .map((event) => ({ ...event, timelineType: "action" }));
    timelines = { actions };
    replayTimelines.set(data, timelines);
  }
  if (!state.replay.settings?.showLayoutCheckpoints) return timelines.actions;
  if (!timelines.combined) {
    const layouts = (data.layoutEvents || [])
      .filter((event) => event.hands && event.table && event.knowledge)
      .map((event) => ({ ...event, timelineType: "layout" }));
    timelines.combined = [...timelines.actions, ...layouts].sort((a, b) => a.seq - b.seq);
  }
  return timelines.combined;
}

function setReplayLayoutCheckpointsVisible(show, options = {}) {
  if (replayIsOpen()) cancelReplayActionAnimation();
  const currentSeq = currentReplayEvent()?.seq ?? 0;
  state.replay.settings = {
    ...state.replay.settings,
    showLayoutCheckpoints: Boolean(show)
  };

  const events = replayTimelineEvents();
  if (events.length) {
    const nextIndex = events.findIndex((event) => event.seq >= currentSeq);
    state.replay.index = nextIndex === -1 ? events.length - 1 : nextIndex;
  } else {
    state.replay.index = 0;
  }

  renderReplaySettingsControls();
  if (options.update !== false && state.room) {
    render();
  }
}

function currentReplayEvent() {
  const events = replayTimelineEvents();
  if (events.length === 0) return null;
  return events[clamp(state.replay.index, 0, events.length - 1)] || events[0];
}

function replayRoom() {
  const data = state.replay.data;
  const event = currentReplayEvent();
  const table = event?.table || {};
  const hands = event?.hands || {};
  return {
    code: data.code,
    updatedAt: event?.at || data.updatedAt,
    version: event?.seq || 0,
    deckCount: table.deckCount ?? 0,
    discard: table.discard || [],
    fireworks: table.fireworks || data.fireworks || {},
    bombs: table.bombs ?? 0,
    maxBombs: data.settings?.maxBombs ?? state.room.maxBombs,
    hints: table.hints ?? 0,
    maxHints: data.settings?.maxHints ?? state.room.maxHints,
    colors: data.colors || COLORS,
    lastResult: table.lastResult || null,
    status: "ended",
    endReason: data.endReason,
    finalTurnsRemaining: table.finalTurnsRemaining ?? state.room.finalTurnsRemaining,
    score: table.score ?? data.score,
    maxScore: data.maxScore,
    turnSeat: table.turnSeat || state.room.turnSeat,
    players: ["A", "B"].map((seat) => ({
      seat,
      name: data.players?.find((player) => player.seat === seat)?.name || `Player ${seat}`,
      hand: hands[seat] || []
    }))
  };
}

function replayMilestone(event) {
  if (event.type !== "play") return "";
  if (event.result?.type === "discard") return "miss";
  return event.result?.rank === 5 ? "complete" : "";
}

function replayActionLabel(event) {
  if (event.type === "start") return "Opening deal";
  const who = (event.actorSeat || event.seat) === state.mySeat ? "You" : "Partner";
  if (event.type === "layout") return who + " rearranged";
  if (event.clue) return who + " clued " + event.clue.value;
  if (!event.card) return "";
  const verb = event.type === "discard" ? "discarded" : replayMilestone(event) === "miss" ? "misplayed" : "played";
  return [who, verb, event.card.color, event.card.rank].join(" ");
}

let markedTimeline;
function updateReplayTrack(events, index) {
  const last = Math.max(1, events.length - 1);
  replayTrack.style.setProperty("--progress", (100 * index / last) + "%");
  if (markedTimeline === events) return;
  markedTimeline = events;
  replayMarkers.replaceChildren();
  events.forEach((event, i) => {
    const milestone = replayMilestone(event);
    if (!milestone) return;
    const dot = document.createElement("i");
    dot.className = milestone;
    dot.style.left = (100 * i / last) + "%";
    replayMarkers.append(dot);
  });
}

function replayStatusText() {
  const events = replayTimelineEvents();
  if (events.length === 0) return "Replay";
  const index = clamp(state.replay.index, 0, events.length - 1);
  const step = events[index].timelineType === "layout" ? "Layout" : "Replay";
  return `${step} ${index}/${events.length - 1}`;
}

function showResult() {
  const room = state.room;
  if (room?.status !== "ended" || resultSheet.open) return;
  document.querySelector("#viewReplay").textContent = state.replay.failed ? "Retry replay" : "Replay";
  const events = state.replay.data?.actionEvents || [];
  const moves = events.filter((event) => event.type !== "start" && event.type !== "end-game");
  const clues = moves.filter((event) => event.type === "give-clue").length;
  const misses = moves.filter((event) => event.type === "play" && event.result?.type === "discard").length;
  const titles = { perfect: "Perfect game", strikes: "Fuse blown", forfeit: "Game forfeited", deck: "Final score" };
  document.querySelector("#resultTitle").textContent = titles[room.endReason] || "Final score";
  document.querySelector("#finalScore").textContent = room.score;
  document.querySelector("#maxScore").textContent = `/ ${room.maxScore}`;
  document.querySelector("#resultStats").textContent = !state.replay.data ? "" : [
    [moves.length, "move"], [clues, "clue"], [misses, "misplay"]
  ].filter(([count]) => count > 0).map(([count, name]) => `${count} ${name}${count === 1 ? "" : "s"}`).join("  ·  ");
  renderStacks(document.querySelector("#finalStacks"), room);
  if (discardSheet.open) discardSheet.close();
  closeSettingsPopover();
  closeDeckReveal({ immediate: true });
  resultSheet.dataset.outcome = room.endReason;
  resultSheet.showModal();
  window.festival?.finale(room.completedSuits);
}

function renderReplayPanel() {
  const isEnded = state.room.status === "ended";
  const showFinal = isEnded && (replayIsOpen() || state.replay.failed);
  if (isEnded && (liveActionAnimationActive() || !showFinal)) return;
  finalLink.classList.toggle("hidden", !showFinal);
  roomCodeLabel.classList.toggle("hidden", showFinal);
  if (showFinal) {
    finalLink.textContent = `${state.room.score}/${state.room.maxScore}`;
    finalLink.setAttribute("aria-label", `Final score ${finalLink.textContent}`);
  }
  selfControls.classList.toggle("replay-active", isEnded);
  replayPanel.classList.toggle("hidden", !isEnded);
  renderReplaySettingsControls();
  if (!isEnded) {
    closeReplay({ update: false });
    return;
  }

  const events = replayTimelineEvents();
  const index = events.length === 0 ? 0 : clamp(state.replay.index, 0, events.length - 1);
  replayPreviousButton.disabled = !replayIsOpen() || index <= 0;
  replayNextButton.disabled = !replayIsOpen() || index >= events.length - 1;
  replayTimeline.disabled = !replayIsOpen();
  replayCsvButton.disabled = !isEnded;
  replayTimeline.max = String(Math.max(0, events.length - 1));
  replayTimeline.value = String(index);
  updateReplayTrack(events, index);
  if (replayIsOpen()) {
    replayTimeline.setAttribute("aria-valuetext", replayStatusText() + ". " + replayActionLabel(events[index]));
  }
}

function renderReplaySettingsControls() {
  const hasActiveRoom = Boolean(state.room && state.room.status !== "ended");
  const isEnded = state.room?.status === "ended";
  document.querySelector("#restartLabel").textContent = isEnded ? "Rematch" : "Restart";
  forfeitButton.classList.toggle("hidden", !hasActiveRoom);
  forfeitButton.disabled = !hasActiveRoom;
  replayCsvButton.hidden = !isEnded;
  replayLayoutStepsSetting.classList.toggle("hidden", !isEnded);
  replayLayoutStepsToggle.disabled = !isEnded;
  replayLayoutStepsToggle.checked = Boolean(state.replay.settings?.showLayoutCheckpoints);
}

function closeReplay(options = {}) {
  cancelReplayActionAnimation();
  state.replay.isOpen = false;
  state.replay.index = 0;
  renderReplayHandButtons();
  if (options.update !== false && state.room) {
    render();
  }
}

function resetReplayState(options = {}) {
  markedTimeline = null;
  cancelReplayActionAnimation();
  if (confirmSheet.open) confirmSheet.close("cancel");
  if (resultSheet.open) resultSheet.close();
  if (discardSheet.open) discardSheet.close();
  state.replay = {
    data: null,
    isOpen: false,
    index: 0,
    handViews: defaultReplayHandViews(),
    settings: { showLayoutCheckpoints: replayLayoutStepsToggle.checked },
    loading: false,
    autoOpenedCode: null,
    actionAnimation: null,
    suppressedEnterCardIds: []
  };
  renderReplayHandButtons();
  if (options.update !== false && state.room) {
    renderReplayPanel();
  }
}

function liveActionAnimationActive() {
  return Boolean(state.liveActionAnimation || state.pendingDrawAnimation || state.finale);
}

function ensureReplayOpenAtLatest() {
  if (!state.room || state.room.status !== "ended") return;
  if (state.replay.isOpen || state.replay.autoOpenedCode === state.room.code) return;

  if (!state.replay.data) {
    if (state.replay.failed) {
      if (!liveActionAnimationActive() && !state.replay.loading) showResult();
    } else if (!state.replay.loading) {
      fetchReplay({ openAtLatest: true });
    }
    return;
  }

  if (liveActionAnimationActive()) return;
  openReplayAtLatest();
}

function openReplayAtLatest(options = {}) {
  const events = replayTimelineEvents();
  if (events.length === 0) return;

  const replay = state.replay;
  replay.autoOpenedCode = state.room?.code || null;
  const reveal = () => {
    if (state.replay !== replay) return;
    replay.isOpen = true;
    state.replay.index = Math.max(0, events.length - 1);
    render();
  };
  if (options.showScore === false) return reveal();
  // Avoid a single bright frame of replay controls and knowledge dots on
  // impact. A quick dismissal also settles the opening transitions.
  showResult();
  afterTransitions(resultSheet, reveal);
}

async function fetchReplay(options = {}) {
  const requestedCode = state.room.code;
  const replay = state.replay;
  state.replay.loading = true;
  renderReplayPanel();
  try {
    const response = await fetch("/api/replay?" + roomQuery());
    const payload = await response.json();
    if (state.room?.code !== requestedCode) return;
    if (replay !== state.replay) return;
    if (!response.ok) {
      throw new Error(payload.error || "Replay unavailable.");
    }
    replay.data = payload;
    if (replay.failed) {
      // The score was already presented while the replay was unavailable.
      replay.failed = false;
      openReplayAtLatest({ showScore: false });
    } else if (options.openAtLatest) {
      ensureReplayOpenAtLatest();
    }
  } catch (error) {
    if (replay === state.replay && state.room?.code === requestedCode) {
      replay.failed = true;
    }
  } finally {
    if (replay === state.replay && state.room?.code === requestedCode) {
      replay.loading = false;
      renderReplayPanel();
      if (replay.failed) ensureReplayOpenAtLatest();
    }
  }
}

function downloadReplayCsv() {
  if (!state.room || state.room.status !== "ended") return;

  const anchor = document.createElement("a");
  anchor.href = "/api/replay.csv?" + roomQuery();
  anchor.download = `bar-hanabi-${state.room.code}-replay.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function defaultReplayHandViews() {
  return {
    [state.mySeat]: "knowledge",
    [opponentSeat()]: "cards"
  };
}

function resetReplayHandViews() {
  state.replay.handViews = defaultReplayHandViews();
}

function replayHandView(seat) {
  const normalizedSeat = normalizeSeatOption(seat, state.mySeat);
  return state.replay.handViews?.[normalizedSeat] === "knowledge" ? "knowledge" : "cards";
}

const queuedFlips = new WeakSet();

function toggleReplayHandView(seat) {
  const normalizedSeat = normalizeSeatOption(seat, state.mySeat);
  const hand = normalizedSeat === state.mySeat ? selfHand : opponentHand;
  const flipper = hand.querySelector(".replay-card-flipper");
  const turn = flipper?.getAnimations?.().find(animation =>
    animation.transitionProperty === "transform" && animation.playState === "running");
  // Reversing an unfinished CSS transition shortens the rotation but not
  // the side swap. Coalesce further taps until both are in sync again.
  if (turn) {
    if (!queuedFlips.delete(turn)) {
      queuedFlips.add(turn);
      turn.finished.then(() => {
        if (queuedFlips.delete(turn) && flipper.isConnected && replayIsOpen()) toggleReplayHandView(seat);
      }, () => queuedFlips.delete(turn));
    }
    return;
  }
  if (replayIsOpen()) cancelReplayActionAnimation();
  state.replay.handViews = {
    ...defaultReplayHandViews(),
    ...state.replay.handViews,
    [normalizedSeat]: replayHandView(normalizedSeat) === "knowledge" ? "cards" : "knowledge"
  };
  if (replayIsOpen()) {
    render();
  }
}

function renderReplayHandButtons() {
  const show = replayIsOpen();
  selfFlipButton.classList.toggle("hidden", !show);
  opponentFlipButton.classList.toggle("hidden", !show);
  selfFlipButton.hidden = !show;
  opponentFlipButton.hidden = !show;
  if (!show) return;

  selfFlipButton.setAttribute("aria-pressed", String(replayHandView(state.mySeat) === "knowledge"));
  opponentFlipButton.setAttribute("aria-pressed", String(replayHandView(opponentSeat()) === "knowledge"));
  selfFlipButton.title = replayHandView(state.mySeat) === "knowledge" ? "Show cards" : "Show knowledge";
  opponentFlipButton.title = replayHandView(opponentSeat()) === "knowledge" ? "Show cards" : "Show knowledge";
  selfFlipButton.setAttribute("aria-label", `${selfFlipButton.title}, your hand`);
  opponentFlipButton.setAttribute("aria-label", `${opponentFlipButton.title}, partner’s hand`);
}

function stepReplay(delta) {
  setReplayIndex(state.replay.index + delta, { animateAction: true });
}

function setReplayIndex(index, options = {}) {
  const max = Math.max(0, (replayTimelineEvents().length || 1) - 1);
  const fromIndex = clamp(state.replay.index, 0, max);
  const targetIndex = clamp(index, 0, max);
  if (targetIndex === fromIndex) {
    renderReplayPanel();
    return;
  }
  cancelDiscardShifts();
  const active = state.replay.actionAnimation;
  const busy = active || state.pendingDrawAnimation;
  const plan = replayActionTransitionPlan(fromIndex, targetIndex);
  // Opposite arrows on the same move should retrace the flight under way.
  // Reflect the clock of the card, its shadow and both sides of the flip.
  const motion = active?.motion;
  const reversing = motion && plan && active.cardId === plan.result.cardId && active.direction !== plan.direction;
  const elapsed = reversing ? motion.effect.getTiming().duration - motion.currentTime : 0;
  // A strike still ahead on the old path is behind us on the new one.
  if (reversing) plan.pastContact = active.awaitingStrike;
  cancelReplayActionAnimation();
  if (options.animateAction && (!busy || reversing) && animateReplayActionTransition(plan)) {
    if (reversing) {
      const overlay = state.replay.actionAnimation?.overlay;
      for (const effect of overlay?.getAnimations({ subtree: true }) || []) effect.currentTime = elapsed;
    }
    return;
  }
  state.replay.index = targetIndex;
  if (replayIsOpen()) {
    render();
  }
}

function replayActionTransitionPlan(fromIndex, targetIndex, events = replayTimelineEvents()) {
  const direction = targetIndex === fromIndex + 1
    ? "forward"
    : targetIndex === fromIndex - 1
      ? "reverse"
      : null;
  if (!direction) return null;
  const event = direction === "forward" ? events[targetIndex] : events[fromIndex];
  const result = event?.result;
  if (!result || event.timelineType === "layout") return null;
  if (result.action !== "play" && result.action !== "discard") return null;
  if (!result.cardId || !result.card) return null;
  return {
    fromIndex,
    targetIndex,
    direction,
    event,
    result
  };
}

function animateReplayActionTransition(plan) {
  if (!plan) {
    return false;
  }
  if (plan.direction === "reverse") {
    return animateReplayActionReverseTransition(plan);
  }
  return animateReplayActionForwardTransition(plan);
}

function animateReplayActionForwardTransition(plan) {
  const sourceElement = cardElementForCardId(plan.result.cardId);
  if (!sourceElement) {
    return false;
  }

  const snapshot = {
    key: `replay:${plan.event.seq}:${plan.result.action}:${plan.result.cardId}`,
    result: plan.result,
    startRect: actionCardStartRect(sourceElement),
    concealed: sourceElement.classList.contains("concealed-card")
  };
  if (snapshot.startRect.width <= 0 || snapshot.startRect.height <= 0) {
    return false;
  }
  const overlay = createActionCardOverlay(snapshot, {
    knowledgeGrid: snapshot.concealed
      ? replayActionOverlayKnowledgeGrid(plan, replayTimelineEvents()[plan.fromIndex])
      : null
  });
  overlay.classList.add("replay-action-overlay");
  const ghost = plan.result.type === "firework" ? createFireworkGhost(plan.result) : null;

  // Commit the target state first, then measure the real landing elements —
  // predicted rects drift from the browser's actual layout.
  const replacement = plan.event.replacementCard || null;
  if (replacement) {
    state.pendingDrawAnimation = {
      key: snapshot.key,
      seat: plan.result.actorSeat,
      cardId: replacement.id
    };
  }
  const animation = {
    key: snapshot.key,
    direction: plan.direction,
    cardId: plan.result.cardId,
    result: plan.result,
    awaitingStrike: !plan.pastContact && isMissedPlayResult(plan.result),
    drawCard: replacement,
    drawSeat: plan.result.actorSeat,
    overlay,
    ghost,
    destElement: null
  };
  state.replay.actionAnimation = animation;
  state.replay.index = plan.targetIndex;
  render();

  const path = actionResultPath(plan.result);
  const destElement = actionResultElement(plan.result);
  if (!path || !destElement) {
    state.replay.actionAnimation = null;
    gameView.dataset.replayAction = "idle";
    ghost?.remove();
    overlay.remove();
    clearPendingDrawAnimation(snapshot.key);
    renderTableControls(tableDisplayRoom());
    return true;
  }
  animation.destElement = destElement;
  destElement.classList.add("replay-action-source-hidden");
  if (ghost) {
    document.body.append(ghost);
  }
  document.body.append(overlay);
  revealActionOverlay(overlay, snapshot.concealed);
  const motion = moveActionResultOverlay(overlay, snapshot.startRect, path, () => finishReplayActionFlight(snapshot.key),
    REPLAY_ACTION_ANIMATION_TIMINGS);
  animation.motion = motion;
  if (animation.awaitingStrike && motion) trackMissContact(animation, motion, REPLAY_ACTION_ANIMATION_TIMINGS);
  return true;
}

function createFireworkGhost(result) {
  const slot = fireworkElementForColor(result.card.color);
  if (!slot) return null;
  const rect = slot.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const previousRank = tableDisplayRoom()?.fireworks?.[result.card.color] || 0;
  const ghost = document.createElement("div");
  ghost.className = "firework-ghost firework-card-slot";
  ghost.dataset.fireworkColor = result.card.color;
  ghost.style.setProperty("--edges", Math.max(0, previousRank - 1));
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  if (previousRank > 0) {
    const card = document.createElement("div");
    card.className = "firework-card";
    card.append(createCardFace({ color: result.card.color, rank: previousRank }, { revealImmediately: true }));
    ghost.append(card);
  } else {
    const emptyCard = document.createElement("div");
    emptyCard.className = "firework-empty-card";
    ghost.append(emptyCard);
  }
  return ghost;
}

function animateReplayActionReverseTransition(plan) {
  const path = actionResultPath(plan.result);
  if (!path) {
    return false;
  }
  const shouldConcealAtHand = replayReverseTargetConcealed(plan);

  // Commit the earlier state first; the returning card re-enters the hand
  // hidden, and we fly the overlay to its real measured position.
  const animation = {
    key: `replay:${plan.event.seq}:reverse:${plan.result.action}:${plan.result.cardId}`,
    direction: plan.direction,
    cardId: plan.result.cardId,
    result: plan.result,
    awaitingStrike: !plan.pastContact && Boolean(path.deflectRect),
    drawCard: null,
    drawSeat: null,
    overlay: null,
    ghost: null,
    destElement: null
  };
  state.replay.actionAnimation = animation;
  state.replay.index = plan.targetIndex;
  state.replay.suppressedEnterCardIds = [plan.result.cardId];
  try {
    render();
  } finally {
    state.replay.suppressedEnterCardIds = [];
  }

  const destElement = cardElementForCardId(plan.result.cardId);
  const targetRect = destElement ? actionCardStartRect(destElement) : null;
  if (!targetRect || targetRect.width <= 0 || targetRect.height <= 0) {
    state.replay.actionAnimation = null;
    gameView.dataset.replayAction = "idle";
    renderTableControls(tableDisplayRoom());
    return true;
  }
  animation.destElement = destElement;
  destElement.classList.add("replay-action-source-hidden");

  const startRect = replayReverseStartRect(path.targetRect, targetRect);
  const snapshot = {
    key: animation.key,
    result: plan.result,
    startRect,
    concealed: false
  };
  const overlay = createActionCardOverlay(snapshot, {
    knowledgeGrid: shouldConcealAtHand
      ? replayActionOverlayKnowledgeGrid(plan, replayTimelineEvents()[plan.targetIndex])
      : null
  });
  overlay.classList.add("replay-action-overlay");
  document.body.append(overlay);
  animation.overlay = overlay;
  const duration = actionFlightDuration(path, REPLAY_ACTION_ANIMATION_TIMINGS);
  const motion = moveReplayReverseActionOverlay(overlay, startRect, targetRect, duration, path,
    shouldConcealAtHand, () => finishReplayActionFlight(animation.key));
  animation.motion = motion;
  if (animation.awaitingStrike && motion) trackMissContact(animation, motion, REPLAY_ACTION_ANIMATION_TIMINGS);
  return true;
}

function replayActionOverlayKnowledgeGrid(plan, event) {
  const seat = plan.result.actorSeat;
  if (replayHandView(seat) !== "knowledge") return null;

  const card = { ...plan.result.card, id: plan.result.cardId };
  const knowledge = event?.knowledge?.[seat]?.cards?.[plan.result.cardId];
  return knowledge ? renderKnowledgeGrid(card, knowledge) : null;
}

function actionResultElement(result) {
  if (result.type === "firework") {
    return fireworkElementForColor(result.card.color);
  }
  return discardElementForCard(result.cardId) || discardElementForCard(result.card.id);
}

function replayReverseTargetConcealed(plan) {
  const seat = plan.result.actorSeat;
  const hand = plan.event?.hands?.[seat] || [];
  const card = hand.find((item) => item.id === plan.result.cardId) || plan.result.card;
  return !cardHasDetails(card) || replayHandView(seat) === "knowledge";
}

function replayReverseStartRect(sourceRect, targetRect) {
  return {
    ...centeredRect(sourceRect, targetRect.width, targetRect.height),
    scale: actionOverlayTargetScale(targetRect, sourceRect)
  };
}

function moveReplayReverseActionOverlay(overlay, startRect, targetRect, duration, path, conceal, onLand) {
  // Reverse the exact forward trajectory, including the attempted stack on a miss.
  if (conceal) {
    const flipper = overlay.firstElementChild;
    const delay = duration - REPLAY_ACTION_FLIP_MS;
    flipper.animate?.([
      { transform: "rotateY(180deg)" }, { transform: "rotateY(0deg)" }
    ], {
      duration: REPLAY_ACTION_FLIP_MS, delay, fill: "forwards", easing: "cubic-bezier(.38,.04,.62,.96)"
    });
    const edge = { duration: 0, delay: delay + REPLAY_ACTION_FLIP_MS / 2, fill: "forwards" };
    flipper.firstElementChild.animate?.([{ opacity: 1 }], edge);
    flipper.lastElementChild.animate?.([{ opacity: 0 }], edge);
  }
  return moveActionResultOverlay(overlay, targetRect, { ...path, targetRect: startRect }, onLand,
    REPLAY_ACTION_ANIMATION_TIMINGS, startRect);
}

function finishReplayActionFlight(key) {
  const animation = state.replay.actionAnimation;
  if (!animation || animation.key !== key) return;
  state.replay.actionAnimation = null;
  animation.overlay?.remove();
  animation.ghost?.remove();
  unhideReplayActionDestination(animation.destElement);
  gameView.dataset.replayAction = "idle";
  if (animation.awaitingStrike && state.room) renderTableControls(tableDisplayRoom());
  if (animation.direction === "forward" && animation.result.type === "firework") {
    if (animation.result.rank === 5) window.tableFeedback?.burst?.(animation.destElement);
    else window.tableFeedback?.glint?.(animation.destElement);
  }
  if (animation.result.type === "firework" && state.room) renderDiscard(tableDisplayRoom(), true);
  if (animation.drawCard && state.room) {
    animateReplayReplacementDraw(animation.key, animation.drawSeat, animation.drawCard);
  }
}

function cancelReplayActionAnimation() {
  const animation = state.replay.actionAnimation;
  if (state.pendingDrawAnimation && replayIsOpen()) {
    clearPendingDrawAnimation(state.pendingDrawAnimation.key, { update: false });
  }
  if (!animation) return;
  state.replay.actionAnimation = null;
  animation.overlay?.remove();
  animation.ghost?.remove();
  animation.destElement?.classList.remove("replay-action-source-hidden");
  gameView.dataset.replayAction = "idle";
}

function unhideReplayActionDestination(element) {
  if (!element) return;
  element.classList.remove("replay-action-source-hidden");
  if (element.classList.contains("last-result-highlight")) element.classList.add("landed");
}

function resultIdentity(result) {
  if (!result) return "";
  return [
    result.action,
    result.type,
    result.cardId,
    result.color,
    result.rank
  ].join(":");
}

function renderFireworks(room) {
  const renderKey = fireworkRenderKey(room);
  if (renderKey === state.fireworkRenderKey) return;
  state.fireworkRenderKey = renderKey;

  renderStacks(fireworks, room);
}

function renderStacks(container, room) {
  const colors = room.colors || COLORS;
  colors.forEach((color, index) => {
    const value = room.fireworks[color.id] || 0;
    const isLastFirework = container === fireworks && room.lastResult?.type === "firework" && room.lastResult.color === color.id;
    const tile = container.children[index] || document.createElement("div");
    if (!tile.parentElement) {
      tile.className = "firework";
      tile.setAttribute("role", "img");
      tile.style.setProperty("--deal-delay", `${130 + index * 36}ms`);
      container.append(tile);
    }
    // Preserve every unchanged card, including any landing animation in progress.
    if (tile.firstElementChild?.dataset.fireworkColor !== color.id || tile.dataset.rank !== String(value)) {
      tile.dataset.rank = String(value);
      tile.classList.toggle("empty-firework", value === 0);
      tile.title = color.label;

      const slot = document.createElement("div");
      slot.className = "firework-card-slot";
      slot.dataset.fireworkColor = color.id;
      slot.style.setProperty("--edges", Math.max(0, value - 1));
      const card = document.createElement("div");
      card.className = value ? "firework-card" : "firework-empty-card";
      if (value) card.append(createCardFace({ color: color.id, rank: value }, { revealImmediately: true }));
      slot.append(card);
      tile.replaceChildren(slot);
    }
    tile.setAttribute("aria-label", `${color.label} firework ${value}${isLastFirework ? ", last play" : ""}`);
    tile.firstElementChild.classList.toggle("last-result-highlight", isLastFirework);
  });
  while (container.children.length > colors.length) container.lastElementChild.remove();
}

function fireworkRenderKey(room) {
  const colors = Array.isArray(room.colors) && room.colors.length > 0 ? room.colors : COLORS;
  const highlight = room.lastResult?.type === "firework"
    ? [room.lastResult.color, room.lastResult.rank, room.lastResult.cardId].join(":")
    : "";
  return [
    room.code,
    ...colors.map((color) => `${color.id}:${room.fireworks[color.id] || 0}`),
    highlight
  ].join("|");
}

function renderHand(surface, player, options) {
  if (!player) {
    surface.replaceChildren();
    return;
  }

  const existingElements = elementsByCardId(surface);
  const layouts = [];
  const canAnimateLayout = options.animateLayout === true && (options.replay || player.seat !== state.mySeat);
  const followPartner = canAnimateLayout && !options.replay;
  const replaySelection = options.replay ? replayClueSelectionForSeat(player.seat) : null;
  const cards = player.hand.map((card, index) => {
    const existingElement = existingElements.get(card.id);
    const element = existingElement || document.createElement("article");
    const visualMode = cardHasDetails(card) && !options.concealed ? "face" : "back";
    const isReplayClued = Boolean(replaySelection?.cardIds.includes(card.id));
    const isLocallySelected = selectedCardIds(player.seat).includes(card.id);
    const isPeerSelected = peerSelectedCardIds(player.seat).includes(card.id);
    // A replay clue is a clue on either hand. Only live, local choices lift a card.
    const isOwnSelected = !options.replay && player.seat === state.mySeat && isLocallySelected && canArrangeOwnCards();
    const isOtherSelected = options.replay
      ? isReplayClued
      : (player.seat !== state.mySeat && isLocallySelected && canSelectOpponentCards()) || isPeerSelected;
    const isPendingDraw = isPendingDrawCard(player.seat, card.id);
    const localLayout = !options.replay && player.seat === state.mySeat ? state.localLayouts[card.id] : null;
    const targetLayout = normalizeLayout(localLayout || card.layout || fallbackLayout(index));
    const knowledge = options.replay && visualMode === "back"
      ? replayKnowledgeForCard(card.id, options.knowledgeSeat)
      : null;
    layouts.push(targetLayout);
    const suppressNewCard = options.replay || state.replay.suppressedEnterCardIds?.includes(card.id);
    if (!existingElement) {
      element.className = "table-card";
    } else {
      // New cards must be measurable at their final position for a returning flight.
      const isOwnLayoutAnimating = player.seat === state.mySeat && Boolean(state.layoutAnimationCardIds[card.id]);
      element.classList.toggle("layout-animating", (canAnimateLayout && options.replay) || isOwnLayoutAnimating);
      element.classList.remove("concealed-card", "visible-card", "color-undefined");
      COLORS.forEach((color) => element.classList.remove(`color-${color.id}`));
    }
    element.classList.add(visualMode === "back" ? "concealed-card" : "visible-card");
    if (visualMode === "face") {
      element.classList.add(`color-${card.color}`);
    }
    element.dataset.seat = player.seat;
    element.dataset.cardId = card.id;
    const position = index + 1;
    const accessibleName = visualMode === "face"
      ? `${colorLabel(card.color)} ${card.rank}`
      : knowledge ? `Possible colors ${knowledge.colors.join(", ")}. Ranks ${knowledge.ranks.join(", ")}` : "Hidden card";
    element.setAttribute("aria-label", `${position}. ${accessibleName}`);
    element.setAttribute("role", options.replay ? "img" : "button");
    const selectable = !options.replay && (options.movable || canSelectOpponentCards());
    element.tabIndex = selectable && !isPendingDraw ? 0 : -1;
    if (options.replay) {
      element.removeAttribute("aria-disabled");
      element.removeAttribute("aria-pressed");
    } else {
      element.setAttribute("aria-disabled", String(element.tabIndex < 0));
    }
    syncCardSelectionClasses(element, index, isOwnSelected, isOtherSelected, options.replay);
    element.classList.toggle("draw-pending", isPendingDraw);
    if (options.replay) {
      syncReplayCardVisual(element, card, visualMode, knowledge);
    } else {
      syncCardVisual(element, card, visualMode);
    }
    element.classList.toggle("new-card", !suppressNewCard && !isPendingDraw && !existingElement && state.hasRenderedRoom && !state.seenCardIds.has(card.id));
    if (!existingElement) {
      if (!options.replay && !state.hasRenderedRoom) {
        element.style.setProperty("--deal-delay", `${index * 26}ms`);
        element.classList.add("dealing");
        element.addEventListener("animationend", () => element.classList.remove("dealing"), { once: true });
      }
      bindCardPointer(element, surface, player, card, options);
    }
    return element;
  });

  // Measure once after insertion so a fresh draw has real card dimensions.
  syncHandChildren(surface, cards);
  const size = surfaceSizeFor(surface);
  cards.forEach((card, index) => {
    if (followPartner && card.dataset.layoutX !== undefined) {
      followPartnerCard(card, layouts[index], size);
    } else {
      partnerMotions.delete(card);
      applyLayout(card, layouts[index], size);
    }
  });
}

function syncCardVisual(element, card, visualMode) {
  const nextColor = visualMode === "face" ? card.color : "";
  const nextRank = visualMode === "face" ? String(card.rank) : "";
  const needsVisual =
    element.dataset.replayCardVisual === "true" ||
    element.dataset.visualMode !== visualMode ||
    element.dataset.cardColor !== nextColor ||
    element.dataset.cardRank !== nextRank ||
    element.children.length === 0;

  element.classList.remove("is-revealed");
  if (needsVisual) {
    const target = document.createElement("span");
    target.className = "clue-mark";
    const choice = document.createElement("span");
    choice.className = "choice-mark";
    element.replaceChildren(visualMode === "face" ? createCardFace(card) : createCardBack(), target, choice);
  }

  element.dataset.visualMode = visualMode;
  element.dataset.cardColor = nextColor;
  element.dataset.cardRank = nextRank;
  element.dataset.replayCardVisual = "false";
}

function syncReplayCardVisual(element, card, visualMode, knowledge) {
  const needsVisual =
    element.dataset.replayCardVisual !== "true" ||
    element.dataset.cardColor !== card.color ||
    element.dataset.cardRank !== String(card.rank) ||
    element.children.length === 0;

  if (needsVisual) {
    element.replaceChildren(createReplayCardVisual(card));
  }

  // Keep the current deductions on the back through the whole flip.
  if (visualMode === "back") {
    const back = element.querySelector(".action-card-back-side .card-back");
    if (back) syncReplayKnowledgeGrid(back, card, knowledge);
  }

  element.classList.toggle("is-revealed", visualMode === "face");
  element.dataset.visualMode = visualMode;
  element.dataset.cardColor = card.color;
  element.dataset.cardRank = String(card.rank);
  element.dataset.replayCardVisual = "true";
}

function syncReplayKnowledgeGrid(back, card, knowledge) {
  const grid = back.querySelector(".knowledge-grid");
  if (!knowledge) {
    grid?.remove();
  } else if (!grid) {
    back.append(renderKnowledgeGrid(card, knowledge));
  } else {
    updateKnowledgeDots(grid, knowledge);
  }
}

function updateKnowledgeDots(grid, knowledge) {
  // A slider step usually changes only a few of the existing marks.
  for (const strip of grid.children) {
    for (const dot of strip.children) {
      const [kind, value] = dot.dataset.knowledgeKey.split(":");
      const possible = kind === "rank" ? knowledge.ranks?.includes(Number(value)) : knowledge.colors?.includes(value);
      const next = possible ? "possible" : "excluded";
      if (dot.dataset.state !== next) dot.dataset.state = next;
    }
  }
}

function createReplayCardVisual(card) {
  const flipper = document.createElement("div");
  flipper.className = "action-card-flipper replay-card-flipper";

  const back = document.createElement("div");
  back.className = "action-card-side action-card-back-side replay-card-side";
  back.append(createCardBack({ revealImmediately: true }));

  const face = document.createElement("div");
  face.className = "action-card-side action-card-face-side replay-card-side";
  face.append(createCardFace(card, { revealImmediately: true }));

  flipper.append(back, face);
  return flipper;
}

function renderKnowledgeGrid(card, knowledge) {
  if (!knowledge) return null;

  const grid = document.createElement("div");
  grid.className = "knowledge-grid";
  grid.setAttribute("aria-label", "Known possibilities");

  const colors = state.replay.data?.colors || COLORS;
  const colorStrip = document.createElement("div");
  colorStrip.className = "knowledge-color-strip";
  for (const color of colors) {
    const dot = document.createElement("span");
    dot.className = `knowledge-dot knowledge-color-dot color-${color.id}`;
    dot.dataset.knowledgeKey = `color:${color.id}`;
    dot.title = color.label;
    colorStrip.append(dot);
  }

  const rankStrip = document.createElement("div");
  rankStrip.className = "knowledge-rank-strip";
  for (const rank of [1, 2, 3, 4, 5]) {
    const dot = document.createElement("span");
    dot.className = "knowledge-dot knowledge-rank-dot";
    dot.dataset.knowledgeKey = `rank:${rank}`;
    dot.textContent = String(rank);
    rankStrip.append(dot);
  }

  grid.append(colorStrip, rankStrip);
  grid.dataset.cardId = card.id;
  updateKnowledgeDots(grid, knowledge);
  return grid;
}

function replayKnowledgeForCard(cardId, seat) {
  const normalizedSeat = normalizeSeatOption(seat, state.mySeat);
  return currentReplayEvent()?.knowledge?.[normalizedSeat]?.cards?.[cardId] || null;
}

function replayClueSelection() {
  const event = currentReplayEvent();
  if (event?.type !== "give-clue") return null;
  return {
    seat: event.targetSeat,
    cardIds: event.cardIds || [],
    clue: event.clue,
    committed: true
  };
}

function replayClueSelectionForSeat(seat) {
  const selection = replayClueSelection();
  return selection?.seat === seat ? selection : null;
}

function cardHasDetails(card) {
  return COLORS.some((color) => color.id === card.color) && Number.isFinite(Number(card.rank));
}

function createCardBack(options = {}) {
  const wrapper = document.createElement("div");
  wrapper.className = "card-back";
  if (options.revealImmediately) {
    wrapper.classList.add("asset-loaded");
  }
  const image = document.createElement("img");
  image.className = "card-back-art";
  image.alt = "";
  image.decoding = "sync";
  image.loading = "eager";
  image.src = cardBackAssetPath();
  revealCardImageWhenReady(wrapper, image);
  wrapper.append(image);
  return wrapper;
}

function createCardFace(card, options = {}) {
  const wrapper = document.createElement("div");
  wrapper.className = "card-face";
  if (options.revealImmediately) {
    wrapper.classList.add("asset-loaded");
  }

  const image = document.createElement("img");
  image.className = "card-art";
  image.alt = "";
  image.decoding = "sync";
  image.loading = "eager";
  image.src = cardAssetPath(card);
  revealCardImageWhenReady(wrapper, image);

  wrapper.append(image);
  return wrapper;
}

function revealCardImageWhenReady(wrapper, image) {
  image.addEventListener("error", () => image.remove(), { once: true });
  if (wrapper.classList.contains("asset-loaded")) return;
  if (image.complete && image.naturalWidth > 0) {
    wrapper.classList.add("asset-loaded");
  } else {
    image.fetchPriority = "high";
    image.addEventListener("load", () => wrapper.classList.add("asset-loaded"), { once: true });
  }
}

function cardAssetPath(card) {
  return `/assets/cards/${card.color}-${card.rank}.webp`;
}

function cardBackAssetPath() {
  return "/assets/cards/back.webp";
}

gameView.addEventListener("contextmenu", (event) => {
  if (event.target.closest(".player-area, .table-state, .rotation-wheel")) event.preventDefault();
});

// A second contact cancels the drag. Neither finger of a pinch should
// change the fan angle or move a neighboring card.
selfHand.addEventListener("pointerdown", (event) => {
  if (!state.activeDrag || event.pointerType !== "touch") return;
  event.stopPropagation();
  event.preventDefault();
  state.activeDrag.cancel?.();
}, true);

function bindCardPointer(element, surface, player, card, options) {
  let gesture = null;
  const activate = () => {
    if (element.tabIndex < 0 || replayIsOpen()) return;
    if (player.seat === state.mySeat && selectedCardIds(player.seat).includes(card.id)) {
      clearOwnChoice();
    } else {
      selectCard(player.seat, card.id, { multi: player.seat !== state.mySeat });
    }
  };
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) activate();
  });
  element.addEventListener("click", (event) => {
    // Assistive technology can dispatch a click without a pointer sequence.
    if (event.detail === 0) activate();
  });

  element.addEventListener("pointerdown", (event) => {
    if (event.isPrimary === false || state.activeDrag || !canArrangeOwnCards()) return;
    const alreadySelected = selectedCardIds(player.seat).includes(card.id);
    if (options.concealed) {
      selectCard(player.seat, card.id);
    } else {
      if (!canSelectOpponentCards()) return;
      selectCard(player.seat, card.id, { multi: true });
      return;
    }

    if (!options.movable) {
      return;
    }

    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    gesture = startCardGesture(event);
    // Wait until release to distinguish a second tap from a re-grip.
    gesture.clearOnTap = alreadySelected;
    clearLayoutAnimation(card.id);
    state.activeDrag = { seat: player.seat, cardId: card.id, cancel: () => finishGesture(false) };
    element.classList.remove("layout-animating");
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerCancel);
    element.addEventListener("lostpointercapture", onPointerCancel);
  });

  function startCardGesture(event) {
    const rect = surface.getBoundingClientRect();
    const layout = normalizeLayout(state.localLayouts[card.id] || card.layout);
    return {
      rect,
      surfaceSize: { width: rect.width, height: rect.height, cardWidth: element.offsetWidth, cardHeight: element.offsetHeight },
      pointerId: event.pointerId,
      moveStart: pointerSnapshot(event),
      tracking: false,
      layout,
      latestLayout: layout,
      moved: false,
      lastSyncAt: 0
    };
  }

  function sendMove(force) {
    if (!gesture) return;
    const now = Date.now();
    if (!force && now - gesture.lastSyncAt < CARD_LAYOUT_SYNC_MS) return;
    gesture.lastSyncAt = now;
    if (!force && gesture.sent && layoutsEqual(gesture.sent, gesture.latestLayout)) return;
    gesture.sent = gesture.latestLayout;
    sendLayouts([{ cardId: card.id, ...gesture.latestLayout }], force);
  }

  function onPointerMove(moveEvent) {
    if (gesture?.pointerId !== moveEvent.pointerId) return;
    moveEvent.preventDefault();

    // Ignore tap drift, then catch up to the fingertip without a jump.
    const offsetX = moveEvent.clientX - gesture.moveStart.x;
    const offsetY = moveEvent.clientY - gesture.moveStart.y;
    const distance = Math.hypot(offsetX, offsetY);
    if (!gesture.moved && distance < 4) return;
    if (distance >= 14) gesture.tracking = true;
    const gain = gesture.tracking ? 1 : 1 - clamp((14 - distance) / 10, 0, 1) ** 2;
    gesture.latestLayout = normalizeDragLayout({
      x: gesture.layout.x + offsetX * gain * 100 / gesture.rect.width,
      y: gesture.layout.y + offsetY * gain * 100 / gesture.rect.height,
      rotation: gesture.layout.rotation
    }, gesture.layout);
    gesture.moved = true;
    applyCardLayoutUpdate(surface, card, gesture.latestLayout, gesture.surfaceSize);
    if (manualRotationEnabled()) setRotationWheelAngle(gesture.latestLayout.rotation);
    sendMove(false);
  }

  function finishGesture(shouldCommit) {
    if (!gesture) return;
    const startLayout = gesture.layout;
    const moved = gesture.moved;
    const surfaceSize = gesture.surfaceSize;
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerCancel);
    element.removeEventListener("lostpointercapture", onPointerCancel);
    releaseCardPointer(element, gesture.pointerId);
    state.activeDrag = null;

    if (!shouldCommit) {
      card.layout = startLayout;
      rememberLocalLayout(card.id, startLayout);
      applyLayout(element, startLayout, surfaceSize);
      if (manualRotationEnabled()) setRotationWheelAngle(startLayout.rotation);
      if (moved) {
        gesture.latestLayout = startLayout;
        sendMove(true);
      }
    } else if (!moved && gesture.clearOnTap) {
      clearOwnChoice();
    } else if (moved) {
      sendMove(true);
    }

    gesture = null;
    if (state.pendingRoom) {
      state.pendingRoom = null;
      render();
    }
  }

  function onPointerUp(event) {
    if (gesture?.pointerId === event.pointerId) finishGesture(true);
  }

  function onPointerCancel(event) {
    if (gesture?.pointerId === event.pointerId) finishGesture(false);
  }
}

function renderRotationWheel() {
  const targets = selectedOwnLayoutTargets();
  const canShow = manualRotationEnabled() && canArrangeOwnCards();
  setRotationWheelVisible(canShow);
  const active = canShow && targets.length > 0;
  rotationWheel.tabIndex = active ? 0 : -1;
  rotationWheel.setAttribute("aria-disabled", String(!active));
  if (!canShow) return;

  const layout = targets.length > 0
    ? normalizeLayout(state.localLayouts[targets[0].card.id] || targets[0].card.layout)
    : normalizeLayout({ x: 50, y: 54, rotation: 0 });
  setRotationWheelAngle(layout.rotation);
}

function setRotationWheelVisible(canShow) {
  rotationWheel.setAttribute("aria-hidden", canShow ? "false" : "true");
  rotationWheel.classList.toggle("hidden", !canShow);
}

function handleManualRotationToggle() {
  if (!manualRotationEnabled()) {
    animateOwnCardsToAutoRotation();
  }
  renderRotationWheel();
}

function animateOwnCardsToAutoRotation() {
  if (!canArrangeOwnCards()) return;

  const player = playerForSeat(state.mySeat);
  if (!player) return;

  const surfaceSize = surfaceSizeFor(selfHand);
  player.hand.forEach((card) => {
    const layout = normalizeLayout(state.localLayouts[card.id] || card.layout);
    const next = normalizeLayout({
      ...layout,
      rotation: autoRotationForX(layout.x)
    });
    if (layoutsEqual(layout, next)) return;

    card.layout = next;
    rememberLocalLayout(card.id, next);

    const element = cardElementById(selfHand, card.id);
    if (element) {
      startLayoutAnimation(card.id, element, next, surfaceSize);
    }

    queueLayout(card.id, next);
  });
}

function startLayoutAnimation(cardId, element, layout, size) {
  window.clearTimeout(state.layoutAnimationTimers[cardId]);
  element.classList.add("layout-animating");
  void element.getBoundingClientRect();
  applyLayout(element, layout, size);
  // Finish on the actual last painted pose, even on a busy frame. A second
  // reset or re-grip can supersede this transition before it settles.
  const motion = element.getAnimations?.().find(animation => animation.transitionProperty === "transform");
  state.layoutAnimationCardIds[cardId] = motion || true;
  if (motion) {
    const finish = () => {
      if (state.layoutAnimationCardIds[cardId] === motion) clearLayoutAnimation(cardId);
    };
    motion.finished.then(finish, finish);
  } else {
    state.layoutAnimationTimers[cardId] = window.setTimeout(() => clearLayoutAnimation(cardId), CARD_LAYOUT_ANIMATION_MS);
  }
}

function clearLayoutAnimation(cardId) {
  window.clearTimeout(state.layoutAnimationTimers[cardId]);
  delete state.layoutAnimationCardIds[cardId];
  delete state.layoutAnimationTimers[cardId];
  const element = cardElementById(selfHand, cardId);
  if (element) {
    element.classList.remove("layout-animating");
  }
}

function handleRotationWheelPointerDown(event) {
  if (event.isPrimary === false) return;
  const targets = selectedOwnLayoutTargets();
  if (!manualRotationEnabled() || targets.length === 0 || !canArrangeOwnCards()) return;
  if (state.activeDrag) return;

  event.preventDefault();
  rotationWheel.setPointerCapture(event.pointerId);

  const wheelRect = rotationWheel.getBoundingClientRect();
  const center = rectCenter(wheelRect);
  const start = pointerSnapshot(event);
  const startAngle = pointerAngle(center, start);
  const centerTap = Math.hypot(start.x - center.x, start.y - center.y) < 12;
  const surfaceSize = surfaceSizeFor(selfHand);
  const gesture = {
    pointerId: event.pointerId,
    center,
    startAngle,
    lastSyncAt: 0,
    moved: false,
    targets: targets.map(({ card }) => ({
      card,
      layout: normalizeLayout(state.localLayouts[card.id] || card.layout)
    })),
    latestTargets: []
  };
  gesture.latestTargets = gesture.targets.map(({ card, layout }) => ({ card, layout }));
  state.activeDrag = { seat: state.mySeat, cardId: "rotation-wheel", cancel: () => finishRotation(false) };
  rotationWheel.classList.add("is-rotating");

  function sendRotation(force) {
    const now = Date.now();
    if (!force && now - gesture.lastSyncAt < CARD_LAYOUT_SYNC_MS) return;
    gesture.lastSyncAt = now;
    const changed = gesture.latestTargets.filter(({ layout }, index) =>
      force || !gesture.sent || !layoutsEqual(layout, gesture.sent[index].layout));
    gesture.sent = gesture.latestTargets;
    sendLayouts(changed.map(({ card, layout }) => ({ cardId: card.id, ...layout })), force);
  }

  function applyRotation(pointer) {
    // At the rim, even 3px of slop skips the first ten degrees.
    if (centerTap && !gesture.moved && Math.hypot(pointer.x - start.x, pointer.y - start.y) < 5) return;
    // Accumulate increments so crossing the angle seam never flips a card.
    const angle = pointerAngle(gesture.center, pointer);
    const delta = centerTap && !gesture.moved ? 0 : angleDelta(angle, gesture.startAngle);
    gesture.startAngle = angle;
    gesture.moved = true;
    gesture.latestTargets = gesture.latestTargets.map(({ card, layout }) => ({
      card,
      layout: normalizeLayout({
        ...layout,
        rotation: layout.rotation + delta
      })
    }));

    gesture.latestTargets.forEach(({ card, layout }) => {
      applyCardLayoutUpdate(selfHand, card, layout, surfaceSize);
    });
    setRotationWheelAngle(gesture.latestTargets[0].layout.rotation);
    sendRotation(false);
  }

  function finishRotation(shouldCommit) {
    rotationWheel.removeEventListener("pointermove", onPointerMove);
    rotationWheel.removeEventListener("pointerup", onPointerUp);
    rotationWheel.removeEventListener("pointercancel", onPointerCancel);
    rotationWheel.removeEventListener("lostpointercapture", onPointerCancel);
    releaseCardPointer(rotationWheel, gesture.pointerId);
    rotationWheel.classList.remove("is-rotating");
    state.activeDrag = null;

    if (!shouldCommit) {
      gesture.targets.forEach(({ card, layout }) => {
        applyCardLayoutUpdate(selfHand, card, layout, surfaceSize);
      });
      setRotationWheelAngle(gesture.targets[0].layout.rotation);
      if (gesture.moved) {
        gesture.latestTargets = gesture.targets;
        sendRotation(true);
      }
    } else if (gesture.moved) {
      sendRotation(true);
    } else if (centerTap) {
      adjustRotation(0, true);
    }

    if (state.pendingRoom) {
      state.pendingRoom = null;
      render();
    }
  }

  function onPointerMove(moveEvent) {
    if (moveEvent.pointerId !== gesture.pointerId) return;
    moveEvent.preventDefault();
    applyRotation(pointerSnapshot(moveEvent));
  }

  function onPointerUp(upEvent) {
    if (upEvent.pointerId !== gesture.pointerId) return;
    finishRotation(true);
  }

  function onPointerCancel(cancelEvent) {
    if (cancelEvent.pointerId !== gesture.pointerId) return;
    finishRotation(false);
  }

  rotationWheel.addEventListener("pointermove", onPointerMove);
  rotationWheel.addEventListener("pointerup", onPointerUp);
  rotationWheel.addEventListener("pointercancel", onPointerCancel);
  rotationWheel.addEventListener("lostpointercapture", onPointerCancel);
}

function manualRotationEnabled() {
  return manualRotationToggle.checked;
}

function normalizeDragLayout(layout, start) {
  const next = normalizeLayout(layout);
  if (manualRotationEnabled()) return next;
  const target = autoRotationForX(next.x);
  const initial = autoRotationForX(start.x);
  if (initial === start.rotation) return { ...next, rotation: target };

  // The opening fan and fresh draws are much straighter than the dial-free
  // curve. Start from the angle under the finger, including on a re-grip.
  const from = start.x - 50;
  const to = next.x - 50;
  if (from && from * to <= 0) return { ...next, rotation: target };
  if (from && Math.abs(layout.x - 50) <= Math.abs(from)) {
    return { ...next, rotation: start.rotation * Math.pow(to / from, 2.4) };
  }
  // Six percent of the hand takes a dealt outer card to its position
  // limit at about 86°. Continuing the drag can still turn it to 145°.
  const travel = Math.min(1, Math.abs(layout.x - start.x) / 11);
  const blend = travel * travel * (3 - 2 * travel);
  return { ...next, rotation: start.rotation + (target - start.rotation) * blend };
}

function selectedOwnLayoutTargets() {
  const player = playerForSeat(state.mySeat);
  if (!player) return [];
  const selectedIds = new Set(selectedCardIds(state.mySeat));
  return player.hand
    .filter((card) => selectedIds.has(card.id))
    .map((card) => ({ card }));
}

function applyCardLayoutUpdate(surface, card, layout, surfaceSize = surfaceSizeFor(surface)) {
  const next = normalizeLayout(layout);
  card.layout = next;
  rememberLocalLayout(card.id, next);
  const element = cardElementById(surface, card.id);
  if (element) {
    element.classList.remove("layout-animating");
    applyLayout(element, next, surfaceSize);
  }
  return next;
}

function setRotationWheelAngle(rotation) {
  const degrees = Math.round(rotation);
  rotationWheel.style.setProperty("--rotation-wheel-angle", `${rotation}deg`);
  rotationReading.textContent = `${degrees}°`;
  rotationWheel.setAttribute("aria-valuenow", String(degrees));
}

function handleRotationKey(event) {
  const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: 0 }[event.key];
  if (step === undefined || state.activeDrag) return;
  event.preventDefault();
  adjustRotation(step * (event.shiftKey ? 10 : 1), event.key === "Home");
}

function adjustRotation(delta, reset) {
  if (!manualRotationEnabled() || !canArrangeOwnCards()) return;
  const size = surfaceSizeFor(selfHand);
  for (const { card } of selectedOwnLayoutTargets()) {
    const layout = normalizeLayout(state.localLayouts[card.id] || card.layout);
    const rotation = reset ? 0 : layout.rotation + delta;
    const next = normalizeLayout({ ...layout, rotation });
    const element = cardElementById(selfHand, card.id);
    if (reset && element && layout.rotation !== 0) {
      card.layout = next;
      rememberLocalLayout(card.id, next);
      startLayoutAnimation(card.id, element, next, size);
    } else {
      applyCardLayoutUpdate(selfHand, card, next, size);
    }
    queueLayout(card.id, next);
  }
  renderRotationWheel();
}

function pointerSnapshot(event) {
  return {
    x: event.clientX,
    y: event.clientY
  };
}

function rectCenter(rect) {
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
}

function releaseCardPointer(element, pointerId) {
  if (element.hasPointerCapture?.(pointerId)) {
    element.releasePointerCapture(pointerId);
  }
}

function pointerAngle(first, second) {
  return (Math.atan2(second.y - first.y, second.x - first.x) * 180) / Math.PI;
}

function angleDelta(current, start) {
  let delta = current - start;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

function cardElementById(surface, cardId) {
  return [...surface.querySelectorAll(".table-card")].find((element) => element.dataset.cardId === cardId);
}

function elementsByCardId(surface) {
  const elements = new Map();
  surface.querySelectorAll(".table-card").forEach((element) => {
    if (element.dataset.cardId) {
      elements.set(element.dataset.cardId, element);
    }
  });
  return elements;
}

function syncHandChildren(surface, elements) {
  elements.forEach((element, index) => {
    const current = surface.children[index];
    if (current !== element) {
      surface.insertBefore(element, current || null);
    }
  });

  while (surface.children.length > elements.length) {
    surface.lastElementChild.remove();
  }
}

// Retarget the moving card rather than restarting an ease-out on each packet.
// Two successive filters smooth both the position and its rate of change.
const partnerMotions = new WeakMap();
function followPartnerCard(element, target, size) {
  const active = partnerMotions.get(element);
  if (active) {
    active.target = target;
    active.size = size;
    return;
  }
  const { layoutX, layoutY, layoutRotation } = element.dataset;
  const pose = { x: Number(layoutX), y: Number(layoutY), rotation: Number(layoutRotation) };
  if (layoutsEqual(pose, target)) return;
  const motion = { target, size };
  partnerMotions.set(element, motion);
  const lead = { ...pose };
  let last = performance.now();
  function frame(now) {
    if (partnerMotions.get(element) !== motion || !element.isConnected) return;
    const weight = 1 - Math.exp(-Math.max(0, now - last) / 36);
    last = now;
    let error = 0;
    for (const key of ["x", "y", "rotation"]) {
      lead[key] += (motion.target[key] - lead[key]) * weight;
      pose[key] += (lead[key] - pose[key]) * weight;
      error = Math.max(error, Math.abs(motion.target[key] - pose[key]));
    }
    if (error < 0.04) {
      partnerMotions.delete(element);
      applyLayout(element, motion.target, motion.size);
    } else {
      applyLayout(element, pose, motion.size);
      requestAnimationFrame(frame);
    }
  }
  requestAnimationFrame(frame);
}

// Rotations and positions stay in table coordinates. Reproject them locally
// when browser bars, rotation or replay controls change the available space.
if (window.ResizeObserver) {
  const handObserver = new ResizeObserver((entries) => {
    for (const { target: surface } of entries) {
      const size = surfaceSizeFor(surface);
      for (const card of surface.children) {
        const motion = partnerMotions.get(card);
        if (motion) motion.size = size;
        applyLayout(card, {
          x: card.dataset.layoutX, y: card.dataset.layoutY, rotation: card.dataset.layoutRotation
        }, size);
      }
    }
  });
  handObserver.observe(selfHand);
  handObserver.observe(opponentHand);
}

function surfaceSizeFor(surface) {
  const rect = surface.getBoundingClientRect();
  const card = surface.firstElementChild;
  return { width: rect.width, height: rect.height, cardWidth: card?.offsetWidth, cardHeight: card?.offsetHeight };
}

function cushionEdge(value, extent, inset) {
  const travel = Math.max(0, extent / 2 - inset);
  const zone = Math.min(travel, 9);
  const offset = value - extent / 2;
  const remaining = travel - Math.abs(offset);
  if (remaining >= zone) return value;
  if (!zone || remaining <= -zone) return extent / 2 + Math.sign(offset) * travel;
  return extent / 2 + Math.sign(offset) * (travel - (remaining + zone) ** 2 / (4 * zone));
}

function applyLayout(element, layout, surfaceSize = surfaceSizeFor(element.parentElement)) {
  const next = normalizeLayout(layout);
  const angle = next.rotation * Math.PI / 180;
  const sin = Math.abs(Math.sin(angle));
  const cos = Math.abs(Math.cos(angle));
  const width = surfaceSize.cardWidth || element.offsetWidth || 0;
  const height = surfaceSize.cardHeight || element.offsetHeight || 0;
  const insetX = Math.min(surfaceSize.width / 2, (width * cos + height * sin) / 2 + 6);
  const insetY = Math.min(surfaceSize.height / 2, (width * sin + height * cos) / 2 + 6);
  const x = cushionEdge(surfaceSize.width * next.x / 100, surfaceSize.width, insetX);
  const y = cushionEdge(surfaceSize.height * next.y / 100, surfaceSize.height, insetY);
  const clearance = y - (width * sin + height * cos) / 2;
  const transform = `translate3d(calc(${x}px - 50%), calc(${y}px - 50%), 0) rotate(${next.rotation}deg)`;
  element.style.setProperty("--card-layout-x", `${x}px`);
  element.style.setProperty("--card-layout-y", `${y}px`);
  element.style.setProperty("--lift", `${clamp(clearance - 7, 0, 8)}px`);
  element.style.setProperty("--card-layout-rotation", `${next.rotation}deg`);
  element.style.setProperty("--card-transform", transform);
  element.style.transform = transform;
  element.dataset.layoutX = String(next.x);
  element.dataset.layoutY = String(next.y);
  element.dataset.layoutRotation = String(next.rotation);
}

function layoutsEqual(first, second) {
  return first.x === second.x && first.y === second.y && first.rotation === second.rotation;
}

function rememberLocalLayout(cardId, layout) {
  state.localLayouts[cardId] = normalizeLayout(layout);
}

function pruneLocalLayouts() {
  if (!state.room) {
    state.localLayouts = {};
    return;
  }

  const ownPlayer = playerForSeat(state.mySeat);
  const validIds = new Set((ownPlayer?.hand || []).map((card) => card.id));
  for (const cardId of Object.keys(state.localLayouts)) {
    if (!validIds.has(cardId)) {
      delete state.localLayouts[cardId];
    }
  }
}

function normalizeLayout(layout) {
  const next = layout || fallbackLayout(0);
  const x = Number.isFinite(Number(next.x)) ? Number(next.x) : 50;
  const y = Number.isFinite(Number(next.y)) ? Number(next.y) : 54;
  const clampedX = clamp(x, 12, 88);
  const rotation = Number.isFinite(Number(next.rotation)) ? Number(next.rotation) : autoRotationForX(clampedX);
  return {
    x: clampedX,
    y: clamp(y, 24, 76),
    rotation: clamp(rotation, -145, 145)
  };
}

function autoRotationForX(x) {
  const distanceFromCenter = clamp((x - 50) / 36, -1, 1);
  return Math.sign(distanceFromCenter) * 145 * Math.pow(Math.abs(distanceFromCenter), 2.4);
}

function fallbackLayout(index) {
  const spread = HAND_SIZE === 1 ? 0 : index / (HAND_SIZE - 1);
  const x = Math.round(18 + spread * 64);
  return {
    x,
    y: 50 + Math.abs(index - 2) * 2,
    rotation: (index - 2) * 4
  };
}

function clearOwnChoice() {
  state.selectedCards[state.mySeat] = [];
  updateSelectionClasses();
}

function selectCard(seat, cardId, options = {}) {
  if (seat === state.mySeat) {
    if (!canArrangeOwnCards()) {
      state.selectedCards[seat] = [];
      updateSelectionClasses();
      return;
    }
    clearOpponentClueDraftIfNeeded();
  } else if (seat === opponentSeat()) {
    state.selectedCards[state.mySeat] = [];
  }

  const current = selectedCardIds(seat);
  if (options.multi || !current.includes(cardId)) window.tableFeedback?.play("pick");
  const nextSelectedCards = options.multi
    ? current.includes(cardId)
      ? current.filter((id) => id !== cardId)
      : [...current, cardId]
    : [cardId];

  state.selectedCards[seat] = nextSelectedCards;
  updateSelectionClasses();
  syncLiveClueSelection(seat);
}

function clearOpponentClueDraftIfNeeded() {
  const targetSeat = opponentSeat();
  if (!selectedCardIds(targetSeat).length) return;
  state.selectedCards[targetSeat] = [];
  syncLiveClueSelection(targetSeat);
}

function syncLiveClueSelection(seat, { retry = false } = {}) {
  if (seat !== opponentSeat() || !canSelectOpponentCards()) return;
  state.previewNumber = Math.max(state.previewNumber, state.room.previewNumber || 0) + 1;
  if (!state.isOnline) return;
  action({
    type: "clue-selection",
    targetSeat: seat,
    turnId: state.room.turnId,
    previewNumber: state.previewNumber,
    cardIds: selectedCardIds(seat)
  }, { silent: true, retry });
}

function selectedCardIds(seat) {
  const selected = state.selectedCards[seat];
  if (Array.isArray(selected)) return selected;
  return selected ? [selected] : [];
}

function peerSelectedCardIds(seat) {
  const selected = state.peerSelectedCards[seat];
  if (Array.isArray(selected)) return selected;
  return selected ? [selected] : [];
}

function isPendingDrawCard(seat, cardId) {
  return state.pendingDrawAnimation?.seat === seat && state.pendingDrawAnimation?.cardId === cardId;
}

function cancelLiveFlight() {
  cancelDiscardShifts();
  const flight = state.liveActionAnimation;
  state.finale = null;
  // A fast second move can take over before impact. Settle the first move's
  // counts before the new flight starts holding them for its own landing.
  if (flight && state.room) renderTableStats(state.room);
  if (flight?.deferCounts) updateDiscardCounts();
  flight?.overlay?.remove();
  flight?.ghost?.remove();
  flight?.destElement?.classList.remove("replay-action-source-hidden");
  clearPendingDrawAnimation(null, { update: false });
  state.liveActionAnimation = null;
}

// Measurements belong to the old viewport. Settle onto the committed board
// before a rotation or mobile browser bar change can expose a stale overlay.
window.addEventListener("resize", settleTableMotion);
window.addEventListener("pagehide", settleTableMotion);
function settleTableMotion() {
  state.activeDrag?.cancel?.();
  cancelDiscardShifts();
  if (!state.room || (!liveActionAnimationActive() && !state.replay.actionAnimation)) return;
  cancelReplayActionAnimation();
  cancelLiveFlight();
  ensureReplayOpenAtLatest();
  if (state.activeDrag) renderActiveDragSafeState();
  else render();
}

function resetLocalSelections(options = {}) {
  state.selectedCards = { A: [], B: [] };
  state.peerSelectedCards = { A: [], B: [] };
  state.previewNumber = 0;
  state.localLayouts = {};
  state.appliedClueSelectionKey = "";
  state.activeDrag = null;
  state.pendingAction = false;
  state.pendingRoom = null;
  if (!options.keepActionAnimations) cancelLiveFlight();
  if (options.update !== false) {
    updateSelectionClasses();
  }
}

function updateSelectionClasses() {
  if (replayIsOpen()) return;
  document.querySelectorAll(".table-card").forEach((element) => {
    const isLocallySelected = selectedCardIds(element.dataset.seat).includes(element.dataset.cardId);
    const isPeerSelected = peerSelectedCardIds(element.dataset.seat).includes(element.dataset.cardId);
    const isOwnSelected = element.dataset.seat === state.mySeat && isLocallySelected && canArrangeOwnCards();
    const isOtherSelected = (element.dataset.seat !== state.mySeat && isLocallySelected && canSelectOpponentCards()) || isPeerSelected;
    const index = [...element.parentElement.children].indexOf(element);
    syncCardSelectionClasses(element, index, isOwnSelected, isOtherSelected);
  });
  updateActionButtons();
  renderRotationWheel();
}

function syncCardSelectionClasses(element, index, isOwnSelected, isOtherSelected, replay = false) {
  const clue = state.room?.clueSelection;
  const committed = replay || (clue?.committed && clue.seat === element.dataset.seat && clue.cardIds.includes(element.dataset.cardId));
  element.classList.toggle("clue-committed", Boolean(isOtherSelected && committed));
  element.style.zIndex = String(10 + index + (isOwnSelected ? 200 : isOtherSelected ? 100 : 0));
  const isSelected = isOwnSelected || isOtherSelected;
  if (!replay) {
    element.setAttribute("aria-pressed", String(element.dataset.seat === state.mySeat ? isOwnSelected : isOtherSelected));
    const detail = isOtherSelected ? (committed ? "Clued" : "Clue preview") : "";
    element.setAttribute("aria-description", detail);
  }

  element.classList.toggle("selected", isSelected);
  element.classList.toggle("own-card-selected", isOwnSelected);
  element.classList.toggle("other-card-selected", isOtherSelected);
}

function updateActionButtons() {
  if (!state.room) return;
  if (!state.isOnline || replayIsOpen()) {
    selfPlayButton.disabled = true;
    selfDiscardButton.disabled = true;
    clueButton.disabled = true;
    clueButton.dataset.color = "";
    clueActionLabel.textContent = "Clue";
    return;
  }
  const isMyTurn = state.room.turnSeat === state.mySeat;
  const canAct = state.room.status !== "ended" && isMyTurn;
  const selectedActionCard = selectedCard(state.mySeat);
  selfPlayButton.disabled = state.pendingAction || !canAct || !selectedActionCard;
  selfDiscardButton.disabled = state.pendingAction || !canAct || !selectedActionCard;
  clueButton.disabled = state.pendingAction || !canAct || state.room.hints <= 0 || !hasValidOpponentClueSelection();
  const options = autoClueToggle.checked && !clueButton.disabled ? selectedOpponentClueCandidates() : [];
  const single = options.length === 1 ? options[0] : null;
  clueActionLabel.textContent = single?.label || "Clue";
  clueButton.dataset.color = single?.kind === "color" ? single.value : "";
}

async function actionSelected(seat, type) {
  if (!state.isOnline || state.pendingAction) return;
  const card = selectedCard(seat);
  if (!card) {
    showToast("Select a card first.");
    return;
  }

  state.pendingAction = true;
  updateActionButtons();
  const updated = await action({ type, seat, cardId: card.id });
  state.pendingAction = false;
  if (updated) {
    resetLocalSelections({ update: false, keepActionAnimations: true });
    applyRoomState(updated);
  } else {
    updateActionButtons();
  }
}

function isLocalDebugHost() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

async function giveClue() {
  const targetSeat = opponentSeat();
  const targetCardIds = selectedCardIds(targetSeat);
  if (targetCardIds.length === 0) {
    showToast("Select their cards first.");
    return;
  }

  const candidates = clueCandidatesForSelection(targetSeat, targetCardIds);
  if (candidates.length === 0) {
    showToast(clueSelectionError(targetSeat, targetCardIds));
    return;
  }

  const autoSendClue = autoClueToggle.checked && candidates.length === 1;
  const clue = autoSendClue ? candidates[0] : await chooseClueCandidate(candidates);
  if (!clue || !state.isOnline || state.pendingAction || !canSelectOpponentCards()) return;
  state.pendingAction = true;
  updateActionButtons();
  const updated = await action({
    type: "give-clue",
    targetSeat,
    cardIds: targetCardIds,
    clue: { kind: clue.kind, value: clue.value }
  });
  state.pendingAction = false;
  if (updated) {
    resetLocalSelections({ update: false });
    applyRoomState(updated);
  } else {
    updateActionButtons();
  }
}

function clueCandidatesForSelection(targetSeat, selectedIds) {
  const hand = playerForSeat(targetSeat)?.hand || [];
  return [
    ...rankClueCandidates(hand, selectedIds),
    ...colorClueCandidates(hand, selectedIds)
  ];
}

function rankClueCandidates(hand, selectedIds) {
  return [1, 2, 3, 4, 5]
    .map((rank) => {
      const matchingCards = hand.filter((card) => card.rank === rank);
      return clueCandidateFromCards("rank", rank, matchingCards, selectedIds);
    })
    .filter(Boolean);
}

function colorClueCandidates(hand, selectedIds) {
  return clueColors()
    .filter((color) => color.id !== "rainbow")
    .map((color) => {
      const matchingCards = hand.filter((card) => card.color === color.id || card.color === "rainbow");
      return clueCandidateFromCards("color", color.id, matchingCards, selectedIds);
    })
    .filter(Boolean);
}

function clueCandidateFromCards(kind, value, matchingCards, selectedIds) {
  if (matchingCards.length === 0) return null;
  const matchingIds = matchingCards.map((card) => card.id);
  if (!sameIdSet(selectedIds, matchingIds)) return null;
  return {
    kind,
    value,
    label: clueLabel(kind, value),
    errorLabel: clueErrorLabel(kind, value),
    matchingIds
  };
}

async function chooseClueCandidate(candidates) {
  return showClueChooser(candidates);
}

function showClueChooser(candidates) {
  closeClueChooserImmediately();
  return new Promise((resolve) => {
    state.clueChooserResolve = resolve;
    clueChooserOptions.replaceChildren();

    for (const candidate of candidates) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clue-choice-button";
      button.textContent = candidates.length === 1 && candidate.kind === "rank"
        ? `Clue ${candidate.label}` : candidate.label;
      if (candidate.kind === "color") button.dataset.color = candidate.value;
      button.addEventListener("click", () => closeClueChooser(candidate));
      clueChooserOptions.append(button);
    }

    openPopover({
      element: clueChooser,
      trigger: clueButton,
      onOpen: () => clueChooserOptions.querySelector("button")?.focus({ preventScroll: true })
    });
  });
}

function closeClueChooser(result) {
  closeClueChooserWithOptions(result);
}

function closeClueChooserImmediately() {
  closeClueChooserWithOptions(null, { immediate: true });
}

function closeClueChooserWithOptions(result, options = {}) {
  const resolve = state.clueChooserResolve;
  state.clueChooserResolve = null;
  if (resolve) resolve(result);

  closePopover({
    element: clueChooser,
    trigger: clueButton,
    immediate: options.immediate,
    onFinish: () => clueChooserOptions.replaceChildren()
  });
}

function clueSelectionError(targetSeat, selectedIds) {
  const hand = playerForSeat(targetSeat)?.hand || [];
  const partialCandidates = [
    ...partialRankClueCandidates(hand, selectedIds),
    ...partialColorClueCandidates(hand, selectedIds)
  ];
  const candidate = partialCandidates[0];
  if (candidate) {
    return `Select all ${candidate.errorLabel}.`;
  }
  return "No valid clue for those cards.";
}

function partialRankClueCandidates(hand, selectedIds) {
  return [1, 2, 3, 4, 5]
    .map((rank) => {
      const matchingIds = hand.filter((card) => card.rank === rank).map((card) => card.id);
      return partialClueCandidate("rank", rank, matchingIds, selectedIds);
    })
    .filter(Boolean);
}

function partialColorClueCandidates(hand, selectedIds) {
  return clueColors()
    .filter((color) => color.id !== "rainbow")
    .map((color) => {
      const matchingIds = hand
        .filter((card) => card.color === color.id || card.color === "rainbow")
        .map((card) => card.id);
      return partialClueCandidate("color", color.id, matchingIds, selectedIds);
    })
    .filter(Boolean);
}

function partialClueCandidate(kind, value, matchingIds, selectedIds) {
  if (matchingIds.length === 0 || selectedIds.length === 0) return null;
  if (!selectedIds.every((id) => matchingIds.includes(id))) return null;
  if (sameIdSet(selectedIds, matchingIds)) return null;
  return {
    kind,
    value,
    errorLabel: clueErrorLabel(kind, value)
  };
}

function sameIdSet(firstIds, secondIds) {
  if (firstIds.length !== secondIds.length) return false;
  const second = new Set(secondIds);
  return firstIds.every((id) => second.has(id));
}

function clueLabel(kind, value) {
  return kind === "rank" ? String(value) : colorLabel(value);
}

function clueErrorLabel(kind, value) {
  return kind === "rank" ? `${value}s` : `${colorLabel(value).toLowerCase()}s`;
}

function clueColors() {
  return Array.isArray(state.room?.colors) && state.room.colors.length > 0 ? state.room.colors : COLORS;
}

function renderClueLabels() {
  if (replayIsOpen()) {
    const replaySelection = replayClueSelection();
    renderSingleClueLabel(selfClueLabel, replaySelection?.seat === state.mySeat ? replaySelection : null);
    renderSingleClueLabel(opponentClueLabel, replaySelection?.seat === opponentSeat() ? replaySelection : null);
    return;
  }

  const selection = state.room?.clueSelection;
  if (!selection?.committed || !selection.clue?.label) {
    renderSingleClueLabel(selfClueLabel, null);
    renderSingleClueLabel(opponentClueLabel, null);
    return;
  }

  renderSingleClueLabel(selfClueLabel, selection.seat === state.mySeat ? selection : null);
  renderSingleClueLabel(opponentClueLabel, selection.seat === opponentSeat() ? selection : null);
}

function renderSingleClueLabel(selfClueLabel, selection) {
  if (!selection) {
    if (!selfClueLabel.classList.contains("is-visible")) return;
    selfClueLabel.classList.remove("is-visible");
    selfClueLabel.setAttribute("aria-hidden", "true");
    afterTransitions(selfClueLabel, () => {
      if (!selfClueLabel.classList.contains("is-visible")) {
        selfClueLabel.hidden = true;
        selfClueLabel.replaceChildren();
      }
    });
    return;
  }

  selfClueLabel.hidden = false;
  const { kind, value } = selection.clue;
  const label = clueLabel(kind, value);
  if (selfClueLabel.textContent !== label) selfClueLabel.textContent = label;
  selfClueLabel.dataset.color = kind === "color" ? value : "";
  selfClueLabel.setAttribute("aria-hidden", "false");
  selfClueLabel.classList.add("is-visible");
}

function selectedCard(seat) {
  if (seat === state.mySeat && !canSelectOwnCards()) return null;
  const player = playerForSeat(seat);
  if (!player) return null;
  const [cardId] = selectedCardIds(seat);
  return player.hand.find((card) => card.id === cardId) || null;
}

function actionAnimationSnapshot(nextRoom) {
  const result = nextRoom?.lastResult;
  if (!result?.card || !result.actorSeat || !result.cardId) return null;
  if (result.type !== "firework" && result.type !== "discard") return null;

  const key = actionResultAnimationKey(nextRoom, result);
  if (!key || key === state.lastAnimatedResultKey) return null;

  const surface = result.actorSeat === state.mySeat ? selfHand : opponentHand;
  const element = cardElementById(surface, result.cardId);
  if (!element) return null;

  const startRect = actionCardStartRect(element);
  if (startRect.width <= 0 || startRect.height <= 0) return null;

  return {
    key,
    result,
    replacement: replacementCardSnapshot(nextRoom, result),
    concealed: result.actorSeat === state.mySeat,
    startRect
  };
}

function canAnimateActionResultWithActiveDrag(nextRoom) {
  if (document.hidden) return false;
  if (!state.activeDrag) return true;
  if (state.liveActionAnimation) return false;

  const result = nextRoom?.lastResult;
  if (!result?.actorSeat || !result.cardId) return false;
  return result.actorSeat !== state.activeDrag.seat;
}

function replacementCardSnapshot(nextRoom, result) {
  const previousPlayer = state.room?.players.find((player) => player.seat === result.actorSeat);
  const nextPlayer = nextRoom?.players.find((player) => player.seat === result.actorSeat);
  if (!previousPlayer || !nextPlayer) return null;

  const previousIds = new Set(previousPlayer.hand.map((card) => card.id));
  const replacement = nextPlayer.hand.find((card) => !previousIds.has(card.id));
  if (!replacement) return null;

  return {
    seat: result.actorSeat,
    card: replacement,
    concealed: result.actorSeat === state.mySeat
  };
}

function actionCardStartRect(element) {
  const bounds = element.getBoundingClientRect();
  // offsetWidth rounds to a CSS pixel. Keep the subpixel size and the
  // angle currently on screen, even during a remote layout transition.
  const style = window.getComputedStyle(element);
  const width = cssPixels(style.width, bounds.width);
  const height = cssPixels(style.height, bounds.height);
  const matrix = style.transform && style.transform !== "none" ? new DOMMatrixReadOnly(style.transform) : null;
  return {
    ...centeredRect(bounds, width, height),
    rotation: matrix ? Math.atan2(matrix.b, matrix.a) * 180 / Math.PI : Number(element.dataset.layoutRotation) || 0
  };
}

function cardElementForCardId(cardId) {
  for (const element of document.querySelectorAll(".table-card")) {
    if (element.dataset.cardId === cardId) {
      return element;
    }
  }
  return null;
}

function actionResultAnimationKey(room, result) {
  if (!room || !result) return "";
  return [
    room.code,
    room.version,
    result.actorSeat,
    result.action,
    result.type,
    result.cardId,
    result.rank
  ].join(":");
}

function rectSnapshot(rect) {
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    rotation: 0
  };
}

function animateActionResult(animation) {
  if (!animation) return false;

  const path = actionResultPath(animation.result);
  const destElement = actionResultElement(animation.result);
  if (!path || !destElement) {
    state.liveActionAnimation = null;
    if (animation.deferCounts) updateDiscardCounts();
    renderTableControls(tableDisplayRoom());
    renderDiscard(tableDisplayRoom());
    return false;
  }

  state.lastAnimatedResultKey = animation.key;
  state.liveActionAnimation = animation;
  animation.destElement = destElement;
  destElement.classList.add("replay-action-source-hidden");
  if (animation.ghost) {
    document.body.append(animation.ghost);
  }
  const overlay = createActionCardOverlay(animation);
  animation.overlay = overlay;
  document.body.append(overlay);
  revealActionOverlay(overlay, animation.concealed);
  window.tableFeedback?.play("slide");
  const motion = moveActionResultOverlay(overlay, animation.startRect, path, () => finishActionOverlay(animation, overlay),
    ACTION_ANIMATION_TIMINGS);
  if (path.deflectRect && motion) trackMissContact(animation, motion, ACTION_ANIMATION_TIMINGS);
  return true;
}

// Count the strike on the frame the edge catches. Scrubbing backwards undoes
// the same strike at the same point on the path without repeating the effect.
function trackMissContact(animation, motion, timings) {
  const reverse = animation.direction === "reverse";
  const contactTime = reverse ? timings.misplaySecondLeg : timings.misplayDeflectAt;
  const contact = () => {
    if (!animation.overlay.isConnected || motion.playState === "idle") return;
    // Frame clocks can report 549.9 ms and 550.0 ms on the two phones.
    if (Math.round(motion.currentTime) < contactTime) {
      window.requestAnimationFrame(contact);
      return;
    }
    animation.awaitingStrike = false;
    const table = tableDisplayRoom();
    setStatText(bombCount, table.bombs + "/" + table.maxBombs);
    if (reverse || document.hidden) return;
    const slot = fireworkElementForColor(animation.result.card.color);
    if (slot) {
      slot.animate?.([{ translate: "0 0" }, { translate: "0 1.5px", offset: .24 }, { translate: "0 0" }],
        { duration: 155, easing: "ease-out" });
      window.tableFeedback?.strike?.(slot, bombCount, animation.overlay);
    }
    if (state.liveActionAnimation === animation) window.tableFeedback?.play("miss");
  };
  window.requestAnimationFrame(contact);
}

function actionResultPath(result) {
  const targetRect = actionResultTargetRect(result);
  if (!targetRect) return null;
  if (!isMissedPlayResult(result)) {
    return { targetRect, discard: result.action === "discard" };
  }

  const attemptedTarget = fireworkElementForColor(result.card.color);
  if (!attemptedTarget) {
    return { targetRect };
  }

  return {
    targetRect,
    deflectRect: fireworkTargetRect(result.card.color) || rectSnapshot(attemptedTarget.getBoundingClientRect())
  };
}

function isMissedPlayResult(result) {
  return result.type === "discard" && result.action === "play";
}

function createActionCardOverlay(snapshot, options = {}) {
  const overlay = document.createElement("article");
  overlay.className = "action-card-overlay";
  overlay.dataset.resultType = snapshot.result.type;
  placeActionCardOverlay(overlay, snapshot.startRect);
  if (!snapshot.concealed) {
    overlay.classList.add("is-revealed");
  }

  const flipper = document.createElement("div");
  flipper.className = "action-card-flipper";

  const back = document.createElement("div");
  back.className = "action-card-side action-card-back-side";
  const backCard = createCardBack({ revealImmediately: true });
  if (options.knowledgeGrid) {
    backCard.append(options.knowledgeGrid);
  }
  back.append(backCard);

  const face = document.createElement("div");
  face.className = "action-card-side action-card-face-side";
  face.append(createCardFace(snapshot.result.card, { revealImmediately: true }));

  flipper.append(back, face);
  overlay.append(flipper);
  return overlay;
}

function placeActionCardOverlay(overlay, rect) {
  overlay.style.left = `${rect.left}px`;
  overlay.style.top = `${rect.top}px`;
  overlay.style.width = `${rect.width}px`;
  overlay.style.height = `${rect.height}px`;
  overlay.style.transform = actionOverlayTransform({ x: 0, y: 0, rotation: rect.rotation, scale: rect.scale ?? 1 });
}

function revealActionOverlay(overlay, concealed) {
  if (!concealed) return;
  // Commit the back so the CSS flip and the lift start together.
  overlay.getBoundingClientRect();
  overlay.classList.add("is-revealed");
}

function actionFlightDuration(path, timings) {
  if (path.deflectRect) return timings.misplayDeflectAt + timings.misplaySecondLeg;
  return path.discard ? timings.discard : timings.move;
}

function moveActionResultOverlay(overlay, startRect, path, onLand, timings, reverseOrigin = null) {
  const shadows = [];
  const frames = actionFlightFrames(startRect, path, timings, reverseOrigin || startRect, shadows);
  const timing = {
    duration: actionFlightDuration(path, timings),
    direction: reverseOrigin ? "reverse" : "normal"
  };
  // A separate, pre-blurred layer follows the same timeline. Never repaint a
  // changing blur radius or put a filter on the 3D card itself.
  if (overlay.animate) {
    const shadow = document.createElement("div");
    shadow.className = "flight-shadow";
    overlay.append(shadow);
    shadow.animate(shadows, timing);
  }
  return animateFlight(overlay, frames, timing, onLand);
}

function smoothStep(t) {
  return t * t * (3 - 2 * t);
}

function flightSteps(duration) {
  return Math.max(1, Math.round(duration * 120 / 1000));
}

// Sample once in local coordinates. The compositor interpolates only
// transforms, with no layout reads or writes on individual display frames.
function actionFlightFrames(startRect, path, timings, origin = startRect, shadows = []) {
  const placement = (rect) => ({
    x: rect.left - origin.left + (rect.width - origin.width) / 2,
    y: rect.top - origin.top + (rect.height - origin.height) / 2,
    rotation: rect.rotation || 0,
    scale: rect.scale ?? actionOverlayTargetScale(origin, rect)
  });
  const from = placement(startRect);
  const to = placement(path.targetRect);
  const frames = [];
  const add = (offset, pose, elevation) => {
    frames.push({ offset, transform: actionOverlayTransform(pose) });
    // Counter the card's angle to keep the light fixed above the table.
    const angle = pose.rotation * Math.PI / 180;
    const drop = 19 * elevation / pose.scale;
    shadows.push({
      offset, opacity: .34 * elevation,
      transform: `translate3d(${drop * Math.sin(angle)}px, ${drop * Math.cos(angle)}px, 0) scale(${1 + .12 * elevation})`
    });
  };

  const duration = actionFlightDuration(path, timings);
  const miss = path.deflectRect;
  const end = miss ? placement(miss) : to;
  const direction = Math.sign(to.x - end.x) || 1;
  if (miss) {
    // Catch the edge at a visible angle, leaving the top of the stack exposed
    // on either phone. Keep the rebound clear of the stat strip above it.
    end.y += miss.height * (from.y > end.y ? .20 : .10);
    end.x += clamp((to.x - end.x) * .12, -4, 4);
    end.rotation = direction * 5;
  }
  const approach = miss ? timings.misplayDeflectAt : duration;
  const steps = flightSteps(approach);
  const dx = end.x - from.x;
  const dy = end.y - from.y;
  const lift = Math.min(37, Math.hypot(dx, dy) * .15);
  const discard = path.discard;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // A play rises, squares up and drops onto the stack. A discard banks
    // sideways in a low flick, keeping its momentum through the reveal.
    const pickup = 6.75 * t * (1 - t) ** 2;
    const travel = discard ? t : Math.min(1, t / .93);
    // A missed play still carries momentum when the leading edge catches.
    const p = miss ? t * t * (2.27 - 1.27 * t)
      : smoothStep(travel * (1 - (discard ? .12 : .44) * (1 - travel)));
    const arc = 4 * p * (1 - p);
    const height = discard ? .38 * arc : (miss ? 2.6 : 4) * t * (1 - t);
    const turn = smoothStep(Math.min(1, t * 2.1));
    const shrink = smoothStep(clamp((t - .28) / .72, 0, 1));
    const bank = discard ? 12 * arc : 3 * pickup;
    add(t * (approach / duration), {
      x: from.x + dx * p + (discard ? clamp(dx * .18, -30, 30) * arc : 0),
      y: from.y + dy * p + clamp(dy * .14, -16, 12) * pickup - lift * height,
      rotation: from.rotation + (end.rotation - from.rotation) * turn + Math.sign(dx) * bank,
      scale: from.scale + (end.scale - from.scale) * shrink + (discard ? .025 : .085) * pickup
    }, height * smoothStep(clamp((t - .2) / .22, 0, 1)));
  }

  if (miss) {
    const fallSteps = flightSteps(timings.misplaySecondLeg);
    const skid = clamp((to.x - end.x) * .1, -3.3, 3.3);
    for (let i = 1; i <= fallSteps; i++) {
      const t = i / fallSteps;
      // Skid a few pixels during contact, then tip and slide down to the row.
      // The lateral motion leads the fall. Ease off just before the pile.
      const u = Math.max(0, (t - .135) / .865);
      const p = smoothStep(u);
      const pressure = t < .135 ? smoothStep(t / .135) : 1 - p;
      const bank = 6.75 * t * (1 - t) ** 2;
      const gravity = u * u * (2 - u) + u ** 6 * (1 - u);
      add((approach + timings.misplaySecondLeg * t) / duration, {
        x: end.x + (to.x - end.x) * p + skid * pressure,
        y: end.y + (to.y - end.y) * gravity + 2 * pressure - 5 * bank,
        rotation: end.rotation * (1 - p) + direction * (7 * bank + 1.5 * pressure),
        scale: end.scale + (to.scale - end.scale) * p - .015 * pressure
      }, .34 * bank);
    }
  }
  return frames;
}

function animateFlight(overlay, frames, timing, onLand) {
  const finalFrame = timing.direction === "reverse" ? frames[0] : frames[frames.length - 1];
  overlay.style.transition = "none";
  overlay.style.transform = finalFrame.transform;
  overlay.classList.add("is-moving");
  // Keep the landing pose until the browser delivers the finish event.
  const flight = overlay.animate?.(frames, { ...timing, fill: "backwards" });
  const finish = () => {
    if (overlay.isConnected) onLand?.();
  };
  if (flight) flight.onfinish = finish;
  else window.setTimeout(finish, 0);
  return flight;
}

function actionOverlayTransform({ x, y, rotation, scale }) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${Number(rotation) || 0}deg) scale(${scale ?? 1})`;
}

function actionOverlayTargetScale(startRect, targetRect) {
  return targetRect.height / startRect.height;
}

function landingSound(result) {
  if (result.type === "discard") return "discard";
  return result.card.rank === 5 ? "five" : "land";
}

function waitForLanding(landing) {
  state.finale = landing;
  landing.catch(() => {}).then(() => {
    if (state.finale !== landing) return;
    state.finale = null;
    ensureReplayOpenAtLatest();
    render();
  });
}

function finishActionOverlay(animation, overlay) {
  if (!overlay.isConnected) return;
  overlay.remove();
  animation.ghost?.remove();
  unhideReplayActionDestination(animation.destElement);
  if (state.liveActionAnimation?.key === animation.key) {
    state.liveActionAnimation = null;
    if (animation.deferCounts) updateDiscardCounts();
    if (!state.room) return;
    const result = animation.result;
    const sound = landingSound(result);
    const lane = state.room.colors.findIndex(color => color.id === result.card.color);
    const pan = result.type === "firework" ? .24 * (2 * lane / (state.room.colors.length - 1) - 1) : 0;
    window.tableFeedback?.play(sound, pan);
    if (sound === "land") window.tableFeedback?.glint?.(animation.destElement);
    const burst = sound === "five" && window.tableFeedback?.burst(animation.destElement);
    if (state.room.status === "ended") {
      // Let the final card settle before the backdrop starts dimming the table.
      const landing = burst || animation.destElement.getAnimations?.({ subtree: true })
        .find(effect => effect.animationName === "land")?.finished;
      if (landing) waitForLanding(landing);
    }
    renderTableControls(tableDisplayRoom());
    renderDiscard(tableDisplayRoom());
  }
  if (!animation.replacement && state.room) {
    ensureReplayOpenAtLatest();
    if (state.activeDrag) {
      renderActiveDragSafeState();
    } else if (replayIsOpen()) {
      render();
    }
  }
  if (animation.replacement) animateDrawIntoHand(animation.key, animation.replacement);
}

function animateReplayReplacementDraw(key, seat, card) {
  const concealed = !cardHasDetails(card) || replayHandView(seat) === "knowledge";
  animateDrawIntoHand(key, {
    seat,
    card,
    concealed,
    knowledgeGrid: concealed ? renderKnowledgeGrid(card, replayKnowledgeForCard(card.id, seat)) : null
  });
}

function animateDrawIntoHand(key, replacement) {
  const pending = state.pendingDrawAnimation;
  if (pending?.key !== key) return;
  const surface = replacement.seat === state.mySeat ? selfHand : opponentHand;
  const targetElement = cardElementById(surface, replacement.card.id);
  const sourceRect = deckSourceRect();
  if (!targetElement || !sourceRect) {
    clearPendingDrawAnimation(key);
    return;
  }

  const targetRect = actionCardStartRect(targetElement);
  if (targetRect.width <= 0 || targetRect.height <= 0) {
    clearPendingDrawAnimation(key);
    return;
  }

  const startRect = {
    ...centeredRect(sourceRect, targetRect.width, targetRect.height),
    scale: sourceRect.height / targetRect.height
  };
  const overlay = createDrawCardOverlay(replacement, startRect);
  pending.overlay = overlay;
  document.body.append(overlay);
  const frames = drawFlightFrames(startRect, targetRect);
  animateFlight(overlay, frames, { duration: DRAW_CARD_MOVE_MS }, () => {
    if (state.pendingDrawAnimation === pending) clearPendingDrawAnimation(key);
  });
}

// A draw leaves the deck along the row and fans into the hand. Let it grow
// early so its last few frames are mostly movement, with a level landing.
function drawFlightFrames(startRect, targetRect) {
  const dx = targetRect.left - startRect.left;
  const dy = targetRect.top - startRect.top;
  const bow = clamp(dx * .12, -22, 22);
  const lift = clamp(dy * .10, -24, 24);
  const frames = [];
  const steps = flightSteps(DRAW_CARD_MOVE_MS);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = smoothStep(t * (1 + .38 * (1 - t)));
    const arc = 4 * p * (1 - p);
    frames.push({
      opacity: smoothStep(Math.min(1, t * 5)),
      transform: actionOverlayTransform({
        x: dx * p + bow * arc,
        y: dy * p - lift * arc,
        rotation: targetRect.rotation * smoothStep(t) + Math.sign(dx) * 4 * arc,
        scale: 1 - (1 - startRect.scale) * (1 - t) ** 2
      })
    });
  }
  return frames;
}

function createDrawCardOverlay(replacement, rect) {
  const overlay = document.createElement("article");
  overlay.className = "draw-card-overlay";
  placeActionCardOverlay(overlay, rect);
  const concealed = replacement.concealed || !cardHasDetails(replacement.card);
  const visual = concealed
    ? createCardBack({ revealImmediately: true })
    : createCardFace(replacement.card, { revealImmediately: true });
  if (concealed && replacement.knowledgeGrid) {
    visual.append(replacement.knowledgeGrid);
  }
  overlay.append(visual);
  return overlay;
}

function deckSourceRect() {
  const source = deckTile.querySelector(".deck rect") || deckTile.querySelector(".icon") || deckTile;
  if (!source) return null;
  return rectSnapshot(source.getBoundingClientRect());
}

function centeredRect(sourceRect, width, height) {
  return {
    left: sourceRect.left + sourceRect.width / 2 - width / 2,
    top: sourceRect.top + sourceRect.height / 2 - height / 2,
    width,
    height,
    rotation: 0
  };
}

function clearPendingDrawAnimation(key, options = {}) {
  if (!state.pendingDrawAnimation) return;
  if (key && state.pendingDrawAnimation.key !== key) return;
  // A concurrent gesture suppresses the normal re-render of that hand.
  // Reveal the real card before withdrawing its travelling copy.
  const pending = state.pendingDrawAnimation;
  const own = pending.seat === state.mySeat;
  const arrived = cardElementById(own ? selfHand : opponentHand, pending.cardId);
  if (arrived) {
    arrived.classList.remove("draw-pending");
    if (!replayIsOpen()) {
      const enabled = own ? canArrangeOwnCards() : canSelectOpponentCards();
      arrived.tabIndex = enabled ? 0 : -1;
      arrived.setAttribute("aria-disabled", String(!enabled));
    }
  }
  pending.overlay?.remove();
  state.pendingDrawAnimation = null;
  if (options.update !== false && state.room) {
    ensureReplayOpenAtLatest();
    if (state.activeDrag) {
      state.pendingRoom = state.room;
      renderActiveDragSafeState();
    } else {
      render();
    }
  }
}

function actionResultTargetRect(result) {
  if (result.type === "firework") {
    return fireworkTargetRect(result.card.color);
  }

  const target = discardElementForCard(result.cardId) || discardElementForCard(result.card.id) || discardEndTargetRect(result.card);
  if (!target) return null;
  return target instanceof Element ? rectSnapshot(target.getBoundingClientRect()) : target;
}

function fireworkTargetRect(color) {
  const target = fireworkElementForColor(color);
  if (!target) return null;
  return {
    ...rectSnapshot(target.getBoundingClientRect()),
    rotation: 0
  };
}

function fireworkElementForColor(color) {
  return fireworks.querySelector(`.firework-card-slot[data-firework-color="${color}"]`);
}

function discardElementForCard(cardId) {
  return [...document.querySelectorAll(".discard-row .mini-card")].find((element) => element.dataset.cardId === cardId);
}

function discardBucketForCard(card, room = tableDisplayRoom()) {
  return isDiscardStillNeeded(card, room) ? neededDiscardPile : spentDiscardPile;
}

function discardEndTargetRect(card) {
  const bucket = discardBucketForCard(card);
  if (!bucket) return null;

  const cards = [...bucket.querySelectorAll(".mini-card")];
  const lastCard = cards[cards.length - 1];
  const bucketRect = bucket.getBoundingClientRect();
  const styles = window.getComputedStyle(bucket);
  const borderLeft = cssPixels(styles.borderLeftWidth);
  const borderTop = cssPixels(styles.borderTopWidth);
  const borderRight = cssPixels(styles.borderRightWidth);
  const paddingLeft = cssPixels(styles.paddingLeft);
  const paddingTop = cssPixels(styles.paddingTop);
  const paddingRight = cssPixels(styles.paddingRight);
  const columnGap = cssPixels(styles.columnGap || styles.gap, 5);
  const rowGap = cssPixels(styles.rowGap || styles.gap, 5);
  const cardRect = lastCard?.getBoundingClientRect();
  const cardWidth = cardRect?.width || DISCARD_CARD_WIDTH;
  const cardHeight = cardRect?.height || DISCARD_CARD_HEIGHT;
  const leftEdge = bucketRect.left + borderLeft + paddingLeft;

  if (!cardRect) {
    return {
      left: leftEdge,
      top: bucketRect.top + borderTop + paddingTop,
      width: cardWidth,
      height: cardHeight,
      rotation: 0
    };
  }

  const nextLeft = cardRect.right + columnGap;
  const rightEdge = bucketRect.right - borderRight - paddingRight;
  if (nextLeft + cardWidth <= rightEdge + 0.5) {
    return {
      left: nextLeft,
      top: cardRect.top,
      width: cardWidth,
      height: cardHeight,
      rotation: 0
    };
  }

  return {
    left: leftEdge,
    top: cardRect.bottom + rowGap,
    width: cardWidth,
    height: cardHeight,
    rotation: 0
  };
}

function markSeenCards(room = state.room) {
  const nextIds = new Set();
  for (const player of room.players) {
    for (const card of player.hand) {
      nextIds.add(card.id);
    }
  }
  state.seenCardIds = nextIds;
  state.hasRenderedRoom = true;
}

function clearMissingSelections() {
  if (!state.room) return;
  for (const player of state.room.players) {
    const validIds = new Set(player.hand.map((card) => card.id));
    state.selectedCards[player.seat] = selectedCardIds(player.seat).filter((id) => validIds.has(id));
    state.peerSelectedCards[player.seat] = peerSelectedCardIds(player.seat).filter((id) => validIds.has(id));
  }
  pruneLocalLayouts();
}

function applySharedSelection() {
  const selectionKey = [
    selectionKeyPart(state.room?.clueSelection),
    selectionKeyPart(state.room?.cluePreview)
  ].join("|");
  if (selectionKey === state.appliedClueSelectionKey) return;

  state.peerSelectedCards = { A: [], B: [] };
  state.appliedClueSelectionKey = selectionKey;
  for (const selection of sharedSelectionsForView()) {
    const player = playerForSeat(selection.seat);
    if (!player) continue;
    const validIds = new Set(player.hand.map((card) => card.id));
    const selectedIds = selection.cardIds.filter((id) => validIds.has(id));
    state.peerSelectedCards[selection.seat] = uniqueIds([
      ...peerSelectedCardIds(selection.seat),
      ...selectedIds
    ]);
  }
  return true;
}

function sharedSelectionsForView() {
  // The giver already sees their current local draft. Echoing an older
  // preview would briefly turn a deselected card back on.
  const preview = state.room?.cluePreview;
  return [state.room?.clueSelection, preview?.seat === state.mySeat ? preview : null]
    .filter((selection) => selection && selection.cardIds.length > 0);
}

function selectionKeyPart(selection) {
  if (!selection) return "";
  return `${selection.seat}:${selection.cardIds.join(",")}:${selection.committed ? "committed" : "preview"}`;
}

function uniqueIds(ids) {
  return [...new Set(ids)];
}

function hasSelectedOpponentCards() {
  return selectedCardIds(opponentSeat()).length > 0;
}

function hasValidOpponentClueSelection() {
  return selectedOpponentClueCandidates().length > 0;
}

function selectedOpponentClueCandidates() {
  const targetCardIds = selectedCardIds(opponentSeat());
  if (targetCardIds.length === 0) return [];
  return clueCandidatesForSelection(opponentSeat(), targetCardIds);
}

function canSelectOpponentCards() {
  return state.room && state.room.status !== "ended" && state.room.turnSeat === state.mySeat && state.room.hints > 0;
}

function canArrangeOwnCards() {
  return state.room && state.room.status !== "ended" && state.isOnline;
}

function canSelectOwnCards() {
  return canArrangeOwnCards() && state.room.turnSeat === state.mySeat;
}

function renderDiscard(room, animate = !replayIsOpen() || Boolean(state.replay.actionAnimation)) {
  const flight = state.liveActionAnimation || state.replay.actionAnimation;
  // A needed copy becomes safe only when the new firework touches down.
  if (flight?.result?.type === "firework" && room.lastResult?.cardId === flight.result.cardId) {
    const retired = inspectDiscards.querySelector(".last-result-highlight");
    if (retired) {
      retired.classList.remove("last-result-highlight");
      state.discardRenderKey = null;
    }
    return;
  }
  const cards = room.discard;
  const renderKey = discardRenderKey(room, cards);
  if (renderKey === state.discardRenderKey) return;
  state.discardRenderKey = renderKey;

  const existingElements = discardElementsByCardId();
  const shifts = [];
  cancelDiscardShifts();
  if (animate) {
    for (const card of existingElements.values()) {
      if (card.animate) shifts.push({ card, pile: card.parentElement, rect: card.getBoundingClientRect() });
    }
  }
  const needed = [];
  const spent = [];
  for (const card of cards) {
    let element = existingElements.get(card.id);
    if (!element) {
      element = createMiniCard(card);
    }
    updateMiniCard(element, card, isLastDiscard(card, room));
    (isDiscardStillNeeded(card, room) ? needed : spent).push(element);
  }
  syncDiscardChildren(neededDiscardPile, needed);
  syncDiscardChildren(spentDiscardPile, spent);
  for (const pile of [neededDiscardPile, spentDiscardPile]) {
    pile.style.setProperty("--spaces", Math.max(1, pile.children.length - 1));
  }
  // The destination has to exist to measure it. Announce its count only
  // once the card touches down (or an interruption settles the table).
  if (state.liveActionAnimation) state.liveActionAnimation.deferCounts = true;
  else updateDiscardCounts();
  inspectDiscards.disabled = !cards.length;
  inspectDiscards.setAttribute("aria-label", `Discards, ${needed.length} needed, ${spent.length} safe`);
  // Keep the latest discard in view and in bounds for the landing animation.
  alignDiscardRows();
  // Batch measurements before attaching transfer copies or starting animations.
  if (shifts.length) {
    const edges = new Map([neededDiscardPile, spentDiscardPile].map((pile) => [pile, pile.getBoundingClientRect().left]));
    for (const shift of shifts) {
      if (shift.card.isConnected) shift.after = shift.card.getBoundingClientRect();
    }
    for (const shift of shifts) {
      if (shift.after) animateDiscardShift(shift, edges);
    }
  }
  if (discardSheet.open) renderDiscardSheet(room);
}

function updateDiscardCounts() {
  setStatText(document.querySelector("#neededCount"), neededDiscardPile.children.length);
  setStatText(document.querySelector("#spentCount"), spentDiscardPile.children.length);
}

function alignDiscardRows() {
  for (const pile of [neededDiscardPile, spentDiscardPile]) {
    pile.scrollLeft = pile.scrollWidth;
    pile.classList.toggle("has-overflow", pile.scrollWidth > pile.clientWidth);
  }
}

if (window.ResizeObserver) {
  const pileObserver = new ResizeObserver(alignDiscardRows);
  pileObserver.observe(neededDiscardPile);
  pileObserver.observe(spentDiscardPile);
}

const discardShifts = new Map();

function cancelDiscardShifts() {
  for (const [animation, copy] of discardShifts) {
    animation.cancel();
    copy?.remove();
  }
  discardShifts.clear();
}

function shiftDiscard(element, frames, copy = null) {
  const animation = element.animate(frames, { duration: 245, easing: "cubic-bezier(.18,.72,.28,1)" });
  discardShifts.set(animation, copy);
  animation.onfinish = animation.oncancel = () => {
    discardShifts.delete(animation);
    copy?.remove();
  };
}

// Move existing discards by their actual displacement, including any scroll
// to fit the most recent discard. A transfer can cross two clipping regions.
function animateDiscardShift({ card, pile, rect: before, after }, edges) {
  const dx = before.left - after.left;
  const dy = before.top - after.top;
  if (Math.abs(dx) + Math.abs(dy) < 1) return;
  if (pile === card.parentElement) {
    if (Math.max(before.right, after.right) < edges.get(pile)) return;
    shiftDiscard(card, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }]);
    return;
  }
  const visible = (rect, pile) => rect.left >= edges.get(pile) - 1;
  if (!visible(after, card.parentElement)) return;
  if (!visible(before, pile)) {
    shiftDiscard(card, [{ opacity: 0 }, { opacity: 1 }]);
    return;
  }
  const copy = card.cloneNode(true);
  copy.className = "mini-card transfer";
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    position: "fixed", left: `${after.left}px`, top: `${after.top}px`, width: `${after.width}px`
  });
  document.body.append(copy);
  shiftDiscard(copy, [
    { transform: `translate(${dx}px, ${dy}px)` },
    { transform: `translate(${dx * .5}px, ${dy * .5 - 8}px)` },
    { transform: "none" }
  ], copy);
  shiftDiscard(card, [{ opacity: 0 }, { opacity: 0 }]);
}

function renderDiscardSheet(room) {
  const contents = document.querySelector("#discardContents");
  const colors = (room.colors || COLORS).map((color) => color.id);
  const cards = [...room.discard].sort((a, b) =>
    colors.indexOf(a.color) - colors.indexOf(b.color) || a.rank - b.rank
  );
  contents.replaceChildren();
  for (const group of ["Needed", "Safe"]) {
    const pile = cards.filter((card) => isDiscardStillNeeded(card, room) === (group === "Needed"));
    if (!pile.length) continue;
    const heading = document.createElement("h3");
    heading.textContent = `${group} · ${pile.length}`;
    const grid = document.createElement("div");
    grid.className = "discard-grid";
    grid.replaceChildren(...pile.map((card) => createMiniCard(card)));
    contents.append(heading, grid);
  }
}

function discardRenderKey(room, cards) {
  return [
    room.code,
    ...cards.map((card) => [
      card.id,
      isDiscardStillNeeded(card, room) ? "needed" : "spent",
      isLastDiscard(card, room) ? "last" : ""
    ].join(":"))
  ].join("|");
}

function createMiniCard(card, highlighted = false) {
  const item = document.createElement("div");
  item.className = "mini-card";
  item.setAttribute("role", "img");
  updateMiniCard(item, card, highlighted);
  item.replaceChildren(createCardFace(card, { revealImmediately: true }));
  return item;
}

function updateMiniCard(item, card, highlighted = false) {
  item.classList.toggle("last-result-highlight", highlighted);
  item.dataset.cardId = card.id;
  const label = colorLabel(card.color);
  item.title = `${label} ${card.rank}`;
  item.setAttribute("aria-label", `${label} ${card.rank}`);
}

function discardElementsByCardId() {
  const elements = new Map();
  document.querySelectorAll(".discard-row .mini-card").forEach((element) => {
    if (element.dataset.cardId) {
      elements.set(element.dataset.cardId, element);
    }
  });
  return elements;
}

function syncDiscardChildren(pile, elements) {
  elements.forEach((element, index) => {
    const current = pile.children[index];
    if (current !== element) {
      pile.insertBefore(element, current || null);
    }
  });

  while (pile.children.length > elements.length) {
    pile.lastElementChild.remove();
  }
}

function isLastDiscard(card, room = state.room) {
  return room.lastResult?.type === "discard" && room.lastResult.cardId === card.id;
}

function isDiscardStillNeeded(card, room = tableDisplayRoom()) {
  return card.rank > (room?.fireworks?.[card.color] || 0);
}

function playerForSeat(seat, room = state.room) {
  if (!room) return null;
  return room.players.find((player) => player.seat === seat);
}

function opponentSeat(seat = state.mySeat) {
  return seat === "A" ? "B" : "A";
}

function otherPlayerConnected() {
  return Boolean(state.room?.presence?.[opponentSeat()]);
}

function colorLabel(colorId) {
  const color = COLORS.find((item) => item.id === colorId);
  return color ? color.label : colorId;
}

function turnStatusText(isMyTurn) {
  if (state.room?.status === "ended") {
    return `Game over ${state.room.score}/${state.room.maxScore}`;
  }
  if (state.room?.finalTurnsRemaining !== null && state.room?.finalTurnsRemaining !== undefined) {
    return isMyTurn ? "Your final turn" : "Their final turn";
  }
  return isMyTurn ? "Your turn" : "Their turn";
}

function setConnection(isOnline) {
  state.isOnline = isOnline;
  // Lock actions immediately, but don't flash a notice on a routine stream
  // refresh. Repeated retries share the same deadline. Keep the turn state
  // intact so restoring the title doesn't replay the turn animation.
  const showingNotice = gameView.dataset.connection === "reconnecting";
  if (isOnline || state.room?.status !== "playing") {
    window.clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
    gameView.dataset.connection = isOnline ? "online" : "offline";
    if (showingNotice && state.room) renderTurnLabel();
  } else if (!showingNotice && state.reconnectTimer === null) {
    gameView.dataset.connection = "offline";
    state.reconnectTimer = window.setTimeout(() => {
      state.reconnectTimer = null;
      if (state.isOnline || state.room?.status !== "playing") return;
      gameView.dataset.connection = "reconnecting";
      renderTurnLabel();
    }, RECONNECT_NOTICE_MS);
  }
  updateRoomCodeLabel();
  updateActionButtons();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove("hidden");
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => {
    toast.classList.add("hidden");
  }, 3000);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cssPixels(value, fallback = 0) {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixels : fallback;
}
