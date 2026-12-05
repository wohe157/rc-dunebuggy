# rcdb

Requires TinyGo ≥ 0.41 (first release with ESP32-C3 PWM support).

The car firmware lives in `car/`:

```sh
cd car

# Build
tinygo build -target=esp32c3-supermini .

# Flash and monitor serial output
tinygo flash -target=esp32c3-supermini -monitor .
# If the monitor fails to connect right after flashing, run `tinygo monitor` separately.
```
