package main

import (
	"fmt"
	"github.com/malcolmston/icaljs"
)

func main() {
	c, e := icaljs.Parse("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:demo\nSUMMARY:Example\nDTSTART:20240301T120000Z\nEND:VEVENT\nEND:VCALENDAR")
	if e != nil {
		panic(e)
	}
	events, e := c.Events()
	if e != nil {
		panic(e)
	}
	fmt.Println(events[0].Summary, events[0].Start)
}
