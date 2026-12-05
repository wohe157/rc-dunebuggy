# rc-dunebuggy

A small remote-controlled dune buggy built around an ESP32-C3 SuperMini, programmed in Go with [TinyGo](https://tinygo.org/). You drive it from a web page in your browser, over Bluetooth Low Energy. No app, no separate transmitter.

> **Hobby project.** This is something I build for fun in my spare time. Expect rough edges, no support guarantees, and changes whenever I feel like tinkering.

## How it works

```
┌──────────────────────┐   Web Bluetooth (BLE)   ┌──────────────────────────┐
│  remote/ (browser)   │ ──────────────────────> │  car/ (ESP32-C3, TinyGo) │
│  sliders, arrow keys │  throttle + steering    │  motor + steering servo  │
└──────────────────────┘      20× per second     └──────────────────────────┘
```

- **Car** (`car/`): firmware that drives the DC motor through an H-bridge with PWM, steers with a servo, and accepts throttle and steering commands over BLE.
- **Remote** (`remote/`): a static web page (plain HTML, CSS and JavaScript) with a throttle slider, a steering slider and a connection button. On a PC the arrow keys work too.
- **Schematic** (`cad/`): KiCad project, with a PDF export for viewing without KiCad.

**Safety:** the car stops the motor if it receives no command for 500 ms, for example when the browser tab goes to the background or the connection drops.

## Hardware

| Part | Role |
|---|---|
| ESP32-C3 SuperMini | Microcontroller with built-in BLE |
| L9110S | H-bridge motor driver |
| 2× DC motor | Propulsion |
| SG90 micro servo (9 g) | Steering |
| TP4056 | Battery charging |
| MT3608 | Boost converter |
| Battery cell + DPDT switch | Power |

Pin mapping:

| GPIO | Connected to |
|---|---|
| 0, 1 | L9110S inputs (motor reverse / forward) |
| 3 | Servo signal |
| 8 | Onboard LED: blinks while waiting for a connection, stays on while connected |

See [`cad/rc-dunebuggy-schematic.pdf`](cad/rc-dunebuggy-schematic.pdf) for the full schematic.

## Getting started

### Car firmware

Requires [TinyGo](https://tinygo.org/getting-started/install/) 0.41 or newer (the first release with ESP32-C3 PWM support).

```sh
cd car

# Build
tinygo build -target=esp32c3-supermini .

# Flash and monitor serial output
tinygo flash -target=esp32c3-supermini -monitor .
# If the monitor fails to connect right after flashing, run `tinygo monitor` separately.
```

### Web remote

Requires a browser with Web Bluetooth: Chrome, Chromium or Edge. Firefox and browsers on iPhone/iPad don't support it. On Linux, enable `chrome://flags/#enable-experimental-web-platform-features` and relaunch the browser.

Run it locally:

```sh
cd remote
python3 -m http.server 8000
```

Then open <http://localhost:8000> (Web Bluetooth only works on `localhost` or HTTPS), click **Connect** and pick `rcdb`.

### Deploy the remote

To use the remote from a phone, it needs to be served over HTTPS. `scripts/deploy-remote.sh` publishes `remote/` to a public S3 bucket in your AWS account:

```sh
aws login                    # once per session
./scripts/deploy-remote.sh
```

On the first run it creates a bucket named `rc-dunebuggy-<account-id>-<region>-an`. Every run uploads the current `remote/` and prints the HTTPS URL to open.

## BLE protocol

The car advertises as `rcdb` and exposes one writable characteristic.

| | UUID |
|---|---|
| Service | `cd9c6513-2b65-4849-aad3-c856cd46a17d` |
| Control characteristic | `be671491-cf52-4397-97d6-b8b924b97fdf` |

Each write is 2 bytes: a signed throttle byte and a signed steering byte, both from -100 to 100. Positive throttle drives forward and positive steering turns right. Use write *with* response, and keep writing (the page sends 20 per second) to stay clear of the 500 ms failsafe.

## Known limitations

- TinyGo's Bluetooth library (v0.17.0) ignores BLE writes sent without response, so the car only accepts writes with response.
- The same library doesn't restart advertising after a disconnect, so the car reboots on disconnect to become connectable again (about a second).
- Before the first connection, the page can't tell whether the car is in range. After that, the connection button shows it, if the browser supports watching for the car.

## Disclaimer

This project was built with the help of an LLM (Claude), which assisted with writing code and documentation under my direction. Treat the code as a hobby project, not as production-grade or safety-critical software.

## License

[MIT](LICENSE)
