package main

import "machine"

func main() {
	motor, err := NewMotor(machine.PWM0, machine.GPIO0, machine.GPIO1)
	if err != nil {
		println("motor:", err.Error())
	}
	steering, err := NewSteering(machine.PWM1, machine.GPIO3)
	if err != nil {
		println("steering:", err.Error())
	}
	select {}
}
