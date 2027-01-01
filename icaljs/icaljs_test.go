package icaljs

import "testing"

func TestEvents(t *testing.T) {
	s := "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:xyz\r\nSUMMARY:Hello\r\n  World\r\nDESCRIPTION:One\\, two\\nNext\r\nDTSTART:20240229T100000Z\r\nDTEND:20240229T110000Z\r\nCATEGORIES:One,Two\\,Three\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
	c, e := Parse(s)
	if e != nil {
		t.Fatal(e)
	}
	v, e := c.Events()
	if e != nil || len(v) != 1 {
		t.Fatal(v, e)
	}
	if v[0].Summary != "Hello World" || v[0].Start != "2024-02-29T10:00:00Z" || v[0].Description != "One, two\nNext" || len(v[0].Categories) != 2 || v[0].Categories[1] != "Two,Three" {
		t.Fatal(v)
	}
}
func TestStructure(t *testing.T) {
	for _, s := range []string{"BEGIN:A\nEND:B", "BEGIN:A", "SUMMARY:X", "BEGIN:A\nA;X=\"unclosed:value\nEND:A"} {
		if _, e := Parse(s); e == nil {
			t.Errorf("accepted %q", s)
		}
	}
}
