package main

import (
	"machine"
	"time"

	"tinygo.org/x/bluetooth"
)

// BLE protocol: one write-only characteristic. Each write is 2 bytes:
// int8 throttle and int8 steering, both in [-100, 100]. Use write-with-response:
// bluetooth v0.17.0's HCI backend silently drops write-without-response.
// The controller must keep writing (e.g. at 20 Hz) even when nothing changes;
// if writes stop for remoteTimeout, the motor stops.
const (
	remoteName    = "rcdb"
	remoteTimeout = 500 * time.Millisecond
)

var (
	remoteServiceUUID = must(bluetooth.ParseUUID("cd9c6513-2b65-4849-aad3-c856cd46a17d"))
	remoteControlUUID = must(bluetooth.ParseUUID("be671491-cf52-4397-97d6-b8b924b97fdf"))
)

// Remote receives throttle and steering over BLE and shows the connection
// state on led: blinking while disconnected, on while connected.
type Remote struct {
	motor        *Motor
	steering     *Steering
	led          machine.Pin
	connected    bool
	disconnected bool // a connection was lost; see Run
	lastCmd      time.Time
}

func NewRemote(motor *Motor, steering *Steering, led machine.Pin) (*Remote, error) {
	led.Configure(machine.PinConfig{Mode: machine.PinOutput})
	r := &Remote{motor: motor, steering: steering, led: led}

	adapter := bluetooth.DefaultAdapter
	if err := adapter.Enable(); err != nil {
		return nil, err
	}
	adapter.SetConnectionStateHandler(func(_ bluetooth.Device, state bluetooth.ConnectionState) {
		r.connected = state.Connected
		r.disconnected = !state.Connected
		r.lastCmd = time.Now()
		r.stop()
	})

	adv := adapter.DefaultAdvertisement()
	if err := adv.Configure(bluetooth.AdvertisementOptions{LocalName: remoteName}); err != nil {
		return nil, err
	}
	err := adapter.AddService(&bluetooth.Service{
		UUID: remoteServiceUUID,
		Characteristics: []bluetooth.CharacteristicConfig{{
			UUID:       remoteControlUUID,
			Flags:      bluetooth.CharacteristicWritePermission,
			WriteEvent: r.onWrite,
		}},
	})
	if err != nil {
		return nil, err
	}
	if err := adv.Start(); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *Remote) onWrite(_ bluetooth.Connection, _ int, value []byte) {
	if len(value) < 2 {
		return
	}
	r.lastCmd = time.Now()
	r.motor.SetThrottle(float32(int8(value[0])) / 100)
	r.steering.SetAngle(float32(int8(value[1])) / 100 * 90)
}

func (r *Remote) stop() {
	r.motor.SetThrottle(0)
	r.steering.SetAngle(0)
}

// Run drives the LED and the failsafe; it never returns.
func (r *Remote) Run() {
	for tick := 0; ; tick++ {
		if r.disconnected {
			// bluetooth v0.17.0's HCI backend never restarts advertising after a
			// disconnect, and a second adv.Start() would add a competing poller.
			// Rebooting is the simplest way to become connectable again.
			machine.CPUReset()
		}
		if r.connected {
			r.led.High()
			if r.motor.Throttle() != 0 && time.Since(r.lastCmd) > remoteTimeout {
				r.motor.SetThrottle(0)
			}
		} else {
			r.led.Set(tick/5%2 == 0) // toggle every 500 ms
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err.Error())
	}
	return v
}
