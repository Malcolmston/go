package registrydemo

import "testing"

func TestGreeting(t *testing.T) {
	if got := Greeting(); got != "Hello from GoPorted!" {
		t.Fatalf("unexpected greeting: %q", got)
	}
}
