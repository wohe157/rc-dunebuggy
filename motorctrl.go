package main

import "machine"

// Motor drives a DC motor through an L9110S H-bridge (active-high inputs) using PWM.
type Motor struct {
	pwm      *machine.LEDCPWM
	chA, chB uint8 // PWM channels driving pinA / pinB
	throttle float32
}

// NewMotor configures pwm at 20 kHz (above audible range) and attaches pinA and pinB.
func NewMotor(pwm *machine.LEDCPWM, pinA, pinB machine.Pin) (*Motor, error) {
	if err := pwm.Configure(machine.PWMConfig{Period: 1e9 / 20_000}); err != nil {
		return nil, err
	}
	chA, err := pwm.Channel(pinA)
	if err != nil {
		return nil, err
	}
	chB, err := pwm.Channel(pinB)
	if err != nil {
		return nil, err
	}
	m := &Motor{pwm: pwm, chA: chA, chB: chB}
	m.SetThrottle(0)
	return m, nil
}

// SetThrottle sets the throttle, clamped to [-1, 1].
// p > 0 drives pinB with duty p, p < 0 drives pinA with duty -p, 0 coasts.
func (m *Motor) SetThrottle(p float32) {
	if p != p { // NaN
		p = 0
	}
	p = max(-1, min(1, p))
	m.throttle = p

	top := float32(m.pwm.Top())
	var dutyA, dutyB uint32
	if p < 0 {
		dutyA = uint32(-p * top)
	} else {
		dutyB = uint32(p * top)
	}
	m.pwm.Set(m.chA, dutyA)
	m.pwm.Set(m.chB, dutyB)
}

func (m *Motor) Throttle() float32 {
	return m.throttle
}
