// Protocol: see car/remotectrl.go. Each write is 2 bytes: int8 throttle and
// int8 steering, both in [-100, 100]. Writes must use write-with-response and
// keep coming, or the car's failsafe stops the motor after 500 ms.
const CAR_NAME = "rcdb";
const SERVICE_UUID = "cd9c6513-2b65-4849-aad3-c856cd46a17d";
const CONTROL_UUID = "be671491-cf52-4397-97d6-b8b924b97fdf";
const SEND_INTERVAL_MS = 50;  // 20 Hz
const SEEN_TIMEOUT_MS = 3000; // car counts as available if advertised this recently

const KEY_THROTTLE = 100;              // arrow up/down
const KEY_STEERING = Math.round(20 / 90 * 100); // arrow left/right = 20°

const button = document.getElementById("connect");

// ---- Inputs ----------------------------------------------------------------

const touch = { throttle: 0, steering: 0 };
const keys = new Set();

// Spring-loaded slider: value in [-100, 100], back to 0 on release.
// Vertical: up is positive. Horizontal: right is positive.
// The slider reports input via onChange; show() draws the thumb (see render()).
// The thumb's center travels from half a thumb inside one end to the other,
// so the thumb never sticks out of the track.
function slider(el, vertical, onChange) {
  const thumb = el.querySelector(".thumb");
  const set = onChange;
  const show = (v) => {
    const frac = (vertical ? 100 - v : v + 100) / 200; // 0 = top/left end
    thumb.style[vertical ? "top" : "left"] =
      `calc(var(--thumb-size) / 2 + (100% - var(--thumb-size)) * ${frac})`;
  };
  const fromPointer = (e) => {
    const r = el.getBoundingClientRect();
    const size = vertical ? r.width : r.height; // thumb is as big as the track is thick
    const travel = (vertical ? r.height : r.width) - size;
    const pos = vertical ? r.bottom - e.clientY : e.clientX - r.left;
    const frac = (pos - size / 2) / travel;
    set(Math.round(Math.max(-100, Math.min(100, frac * 200 - 100))));
  };
  let pointer = null; // the one finger driving this slider
  el.addEventListener("pointerdown", (e) => {
    if (pointer !== null) return;
    pointer = e.pointerId;
    el.setPointerCapture(pointer);
    el.classList.add("active");
    fromPointer(e);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId === pointer) fromPointer(e);
  });
  const reset = () => {
    pointer = null;
    el.classList.remove("active");
    set(0);
  };
  const release = (e) => { if (e.pointerId === pointer) reset(); };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  return { reset, show };
}

const throttleSlider = slider(document.getElementById("throttle"), true, (v) => { touch.throttle = v; render(); });
const steeringSlider = slider(document.getElementById("steering"), false, (v) => { touch.steering = v; render(); });

// The thumbs always show what is sent, so held arrow keys move them too.
function render() {
  const [throttle, steering] = command();
  throttleSlider.show(throttle);
  steeringSlider.show(steering);
}

const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
addEventListener("keydown", (e) => {
  if (ARROWS.includes(e.key)) { keys.add(e.key); e.preventDefault(); render(); }
});
addEventListener("keyup", (e) => { keys.delete(e.key); render(); });

// Stop everything when the page loses focus or is hidden.
function resetInputs() {
  keys.clear();
  throttleSlider.reset();
  steeringSlider.reset();
  render();
}
addEventListener("blur", resetInputs);
document.addEventListener("visibilitychange", () => { if (document.hidden) resetInputs(); });

// Keys override the sliders while held.
function command() {
  const axis = (neg, pos, size, fallback) =>
    keys.has(neg) || keys.has(pos) ? ((keys.has(pos) ? size : 0) - (keys.has(neg) ? size : 0)) : fallback;
  return [
    axis("ArrowDown", "ArrowUp", KEY_THROTTLE, touch.throttle),
    axis("ArrowLeft", "ArrowRight", KEY_STEERING, touch.steering),
  ];
}

// ---- Connection ------------------------------------------------------------

let device = null;      // the car, once known
let control = null;     // GATT characteristic while connected
let lastSeen = 0;       // last advertisement from the car (ms)
let watchingCar = false; // watchAdvertisements() on a known car succeeded
let session = 0;        // bumped on every connect/disconnect; stale work checks it

function setState(state, label) {
  button.dataset.state = state;
  button.textContent = label;
}

// Availability is only known while watching a known car; otherwise a plain Connect.
function showIdle() {
  if (!watchingCar) return setState("idle", "Connect");
  const seen = Date.now() - lastSeen < SEEN_TIMEOUT_MS;
  setState(seen ? "available" : "unavailable", seen ? "Car available · Connect" : "Car not found");
}

// Watch a car this page connected to before, to show whether it's in range.
// (requestLEScan could find a never-paired car, but its scan finds nothing on
// Linux Chromium, so the first connection always goes through the picker.)
async function watchCar() {
  if (!device || !device.watchAdvertisements) return;
  try {
    await device.watchAdvertisements();
    watchingCar = true;
  } catch (e) {
    console.warn("watchAdvertisements:", e);
  }
}

function warn(text) {
  const el = document.getElementById("warning");
  el.textContent = text;
  el.hidden = false;
}

async function init() {
  if (!navigator.bluetooth) {
    warn(window.isSecureContext
      ? "This browser has no Web Bluetooth. Use Chrome or Edge (on Linux, enable " +
        "chrome://flags/#enable-experimental-web-platform-features). Firefox and iPhone browsers don't support it."
      : "Web Bluetooth needs a secure page: open this over HTTPS or http://localhost.");
    return setState("unsupported", "No Web Bluetooth");
  }
  if (navigator.bluetooth.getDevices) {
    device = (await navigator.bluetooth.getDevices()).find((d) => d.name === CAR_NAME) || null;
  }
  if (device) setupDevice(device);
  showIdle();
  setInterval(() => {
    const state = button.dataset.state;
    if (!control && state !== "connecting") showIdle();
  }, 500);
}

function setupDevice(d) {
  d.addEventListener("advertisementreceived", () => { lastSeen = Date.now(); });
  d.addEventListener("gattserverdisconnected", () => {
    session++;
    control = null;
    showIdle();
    watchCar(); // the car reboots and advertises again
  });
  watchCar();
}

async function connect() {
  const id = ++session;
  setState("connecting", "Connecting…");
  try {
    if (!device) {
      device = await navigator.bluetooth.requestDevice({
        filters: [{ name: CAR_NAME }],
        optionalServices: [SERVICE_UUID],
      });
      setupDevice(device);
    }
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    const ch = await service.getCharacteristic(CONTROL_UUID);
    if (id !== session || !device.gatt.connected) throw new Error("disconnected while connecting");
    control = ch;
    setState("connected", "Connected");
    sendLoop(ch, id);
  } catch (e) {
    console.warn("connect:", e);
    if (id !== session) return; // a newer connect/disconnect owns the state now
    if (device && device.gatt.connected) device.gatt.disconnect();
    control = null;
    showIdle();
  }
}

// Writes one command at a time (the car only accepts write-with-response).
async function sendLoop(ch, id) {
  while (id === session) {
    const start = performance.now();
    try {
      await ch.writeValueWithResponse(Int8Array.from(command()));
    } catch (e) {
      console.warn("write:", e);
    }
    const wait = SEND_INTERVAL_MS - (performance.now() - start);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
}

button.addEventListener("click", () => {
  const state = button.dataset.state;
  if (control) device.gatt.disconnect();
  else if (state !== "connecting" && state !== "unsupported") connect();
});

init();
