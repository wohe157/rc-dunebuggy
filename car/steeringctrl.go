package main

import "machine"

// SG90 servo timing: 50 Hz, 1.5 ms pulse is center, ±1 ms for ±90°.
// Tune servoRangeUs if the servo doesn't reach (or buzzes at) its end stops.
const (
	servoPeriodUs = 20_000
	servoCenterUs = 1500
	servoRangeUs  = 1000
)

// Steering drives an SG90 servo with an angle in degrees.
type Steering struct {
	pwm   *machine.LEDCPWM
	ch    uint8
	angle float32
}

// NewSteering configures pwm at 50 Hz and attaches pin. pwm must not be shared
// with the motor, which needs a different frequency.
func NewSteering(pwm *machine.LEDCPWM, pin machine.Pin) (*Steering, error) {
	if err := pwm.Configure(machine.PWMConfig{Period: servoPeriodUs * 1000}); err != nil {
		return nil, err
	}
	ch, err := pwm.Channel(pin)
	if err != nil {
		return nil, err
	}
	s := &Steering{pwm: pwm, ch: ch}
	s.SetAngle(0)
	return s, nil
}

// SetAngle sets the steering angle in degrees, clamped to [-90, 90].
func (s *Steering) SetAngle(deg float32) {
	if deg != deg { // NaN
		deg = 0
	}
	deg = max(-90, min(90, deg))
	s.angle = deg

	pulseUs := servoCenterUs + deg/90*servoRangeUs
	s.pwm.Set(s.ch, uint32(pulseUs/servoPeriodUs*float32(s.pwm.Top()+1)))
}

func (s *Steering) Angle() float32 {
	return s.angle
}
