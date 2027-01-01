package chalk

import "testing"

func TestChalkFiveChainAndPalette(t *testing.T) {
	tests := []struct{ name, got, want string }{
		{"red green", New().Level(LevelBasic).Red().Green().Sprint("x"), "\x1b[31m\x1b[32mx\x1b[39m\x1b[39m"},
		{"double bold", New().Level(LevelBasic).Bold().Bold().Sprint("x"), "\x1b[1m\x1b[1mx\x1b[22m\x1b[22m"},
		{"background chain", New().Level(LevelBasic).BgRed().BgBlue().Sprint("x"), "\x1b[41m\x1b[44mx\x1b[49m\x1b[49m"},
		{"chain CRLF", New().Level(LevelBasic).Bold().Bold().Sprint("a\r\nb"), "\x1b[1m\x1b[1ma\x1b[22m\x1b[22m\r\n\x1b[1m\x1b[1mb\x1b[22m\x1b[22m"},
		{"nested reopen", New().Level(LevelBasic).Red().Sprint("a\x1b[32mb\x1b[39mc"), "\x1b[31ma\x1b[32mb\x1b[39m\x1b[31mc\x1b[39m"},
		{"explicit palette", New().Level(LevelBasic).Ansi256(42).Sprint("x"), "\x1b[38;5;42mx\x1b[39m"},
		{"explicit background palette", New().Level(LevelBasic).BgAnsi256(42).Sprint("x"), "\x1b[48;5;42mx\x1b[49m"},
		{"background grey", New().Level(LevelBasic).BgGrey().Sprint("x"), "\x1b[100mx\x1b[49m"},
		{"apply", New().Level(LevelBasic).Red().Apply("a", 2, nil, "b"), "\x1b[31ma 2  b\x1b[39m"},
		{"apply null", New().Level(LevelNone).Red().Apply(nil), "null"},
		{"sprint unchanged", New().Level(LevelNone).Red().Sprint("a", "b"), "ab"},
		{"hex run", New().Level(LevelTrueColor).Hex("#ff880").Sprint("x"), "\x1b[38;2;255;255;136mx\x1b[39m"},
		{"rgb rounding", New().Level(LevelBasic).RGB(127, 127, 127).Sprint("x"), "\x1b[37mx\x1b[39m"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if tc.got != tc.want {
				t.Fatalf("got %q, want %q", tc.got, tc.want)
			}
		})
	}
}

func TestChalkFiveNameLists(t *testing.T) {
	if len(ModifierNames()) != 9 || len(ForegroundColorNames()) != 18 || len(BackgroundColorNames()) != 18 || len(ColorNames()) != 36 {
		t.Fatal("incomplete name inventory")
	}
	names := BackgroundColorNames()
	names[0] = "changed"
	if BackgroundColorNames()[0] != "bgBlack" {
		t.Fatal("name list is not isolated")
	}
}
