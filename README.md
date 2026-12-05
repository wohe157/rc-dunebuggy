# rcdb

## Car

The car firmware lives in `car/`. Requires TinyGo ≥ 0.41 (first release with ESP32-C3 PWM support).

```sh
cd car

# Build
tinygo build -target=esp32c3-supermini .

# Flash and monitor serial output
tinygo flash -target=esp32c3-supermini -monitor .
# If the monitor fails to connect right after flashing, run `tinygo monitor` separately.
```

## Remote

The web remote lives in `remote/`: a static page that connects to the car over Web Bluetooth.

Requires Chrome, Chromium or Edge (Firefox and iPhone browsers have no Web Bluetooth). On Linux, enable `chrome://flags/#enable-experimental-web-platform-features` and relaunch the browser.

Run it locally for testing:

```sh
cd remote
python3 -m http.server 8000
```

Then open <http://localhost:8000> (Web Bluetooth only works on `localhost` or HTTPS). Use the sliders or the arrow keys.
