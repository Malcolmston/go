# chalk parity coverage

- upstream oracle: **chalk@5.3.0** (`parity/chalk/node/package.json`, pinned exactly, installed under `parity/chalk/node/node_modules/`)
- Go port under test: **github.com/malcolmston/chalk** at standalone commit `b62577389fb732c061b8cbdf84b1a1712f5794bb`; the parity module uses a relative replacement to the aggregator's Chalk gitlink instead of the historical published module v0.4.0. The generated report records the actual checkout revision
- cases: **680** across 14 files in `cases/`; **657** match, **17** differ, **6** documented deviations
- case-level parity: **97.48%** (657/674 compared cases; deviations excluded from the denominator)
- every case is run at a *forced* colour level (0, 1, 2 and/or 3) on both sides -- upstream via `new Chalk({level})`, Go via `chalk.SetLevel` -- so no result depends on terminal detection.

## How the upstream inventory was derived

Mechanically, from the installed package -- not from the README. `parity/chalk/node/enum.mjs` is the script; it was run as:

```sh
cd parity/chalk/node && node enum.mjs
```

It prints three lists:

```js
import * as mod from 'chalk';
const c = mod.default;
Object.keys(mod).sort()                        // module exports
[...Object.keys(c), ...Object.getOwnPropertyNames(c)]  // instance own props
// plus Object.getOwnPropertyNames() walked up the prototype chain
```

Result: **13** module exports (`Chalk`, `backgroundColorNames`, `backgroundColors`, `chalkStderr`, `colorNames`, `colors`, `default`, `foregroundColorNames`, `foregroundColors`, `modifierNames`, `modifiers`, `supportsColor`, `supportsColorStderr`), **3** own properties on the default instance (`length`, `level`, `name`), and **53** prototype members (52 styles plus `constructor`).

The Go side was enumerated with:

```sh
GOWORK=off go doc -all github.com/malcolmston/chalk
```

## Upstream symbols

`differs` means at least one case that exercises the symbol diverged; the note says how. A symbol with no case is `untested`, never `match`.

| upstream symbol | Go symbol | status | cases | note |
| --- | --- | --- | --- | --- |
| `chalk.ansi256` | `(*chalk.Style).Ansi256` | differs | `ansi256-0-l0`, `ansi256-0-l1`, `ansi256-0-l2` (+57 more) | explicit palette codes are preserved at all positive levels; out-of-range indices are clamped instead of emitted raw |
| `chalk.bgAnsi256` | `(*chalk.Style).BgAnsi256` | match | `bgansi256-0-l0`, `bgansi256-0-l1`, `bgansi256-0-l2` (+49 more) | |
| `chalk.bgBlack` | `(*chalk.Style).BgBlack` | match | `bgBlack-l0`, `bgBlack-l1`, `bgBlack-l3` |  |
| `chalk.bgBlackBright` | `(*chalk.Style).BgBrightBlack` | match | `bgBlackBright-l0`, `bgBlackBright-l1`, `bgBlackBright-l3` |  |
| `chalk.bgBlue` | `(*chalk.Style).BgBlue` | match | `bgBlue-l0`, `bgBlue-l1`, `bgBlue-l3` (+11 more) | |
| `chalk.bgBlueBright` | `(*chalk.Style).BgBrightBlue` | match | `bgBlueBright-l0`, `bgBlueBright-l1`, `bgBlueBright-l3` |  |
| `chalk.bgCyan` | `(*chalk.Style).BgCyan` | match | `bgCyan-l0`, `bgCyan-l1`, `bgCyan-l3` |  |
| `chalk.bgCyanBright` | `(*chalk.Style).BgBrightCyan` | match | `bgCyanBright-l0`, `bgCyanBright-l1`, `bgCyanBright-l3` |  |
| `chalk.bgGray` | `(*chalk.Style).BgGray` | match | `bgGray-l0`, `bgGray-l1`, `bgGray-l3` (+4 more) |  |
| `chalk.bgGreen` | `(*chalk.Style).BgGreen` | match | `bgGreen-l0`, `bgGreen-l1`, `bgGreen-l3` |  |
| `chalk.bgGreenBright` | `(*chalk.Style).BgBrightGreen` | match | `bgGreenBright-l0`, `bgGreenBright-l1`, `bgGreenBright-l3` |  |
| `chalk.bgGrey` | `(*chalk.Style).BgGrey` | match | `bgGrey-l0`, `bgGrey-l1`, `bgGrey-l3` (+1 more) | |
| `chalk.bgHex` | `(*chalk.Style).BgHex` | match | `bghex-f80-l0`, `bghex-f80-l1`, `bghex-f80-l2` (+37 more) | |
| `chalk.bgMagenta` | `(*chalk.Style).BgMagenta` | match | `bgMagenta-l0`, `bgMagenta-l1`, `bgMagenta-l3` |  |
| `chalk.bgMagentaBright` | `(*chalk.Style).BgBrightMagenta` | match | `bgMagentaBright-l0`, `bgMagentaBright-l1`, `bgMagentaBright-l3` |  |
| `chalk.bgRed` | `(*chalk.Style).BgRed` | match | `bgRed-l0`, `bgRed-l1`, `bgRed-l3` (+4 more) | |
| `chalk.bgRedBright` | `(*chalk.Style).BgBrightRed` | match | `bgRedBright-l0`, `bgRedBright-l1`, `bgRedBright-l3` |  |
| `chalk.bgRgb` | `(*chalk.Style).BgRGB` | match | `bgrgb-0-0-0-l0`, `bgrgb-0-0-0-l1`, `bgrgb-0-0-0-l2` (+41 more) | |
| `chalk.bgWhite` | `(*chalk.Style).BgWhite` | match | `bgWhite-l0`, `bgWhite-l1`, `bgWhite-l3` (+4 more) |  |
| `chalk.bgWhiteBright` | `(*chalk.Style).BgBrightWhite` | match | `bgWhiteBright-l0`, `bgWhiteBright-l1`, `bgWhiteBright-l3` |  |
| `chalk.bgYellow` | `(*chalk.Style).BgYellow` | match | `bgYellow-l0`, `bgYellow-l1`, `bgYellow-l3` |  |
| `chalk.bgYellowBright` | `(*chalk.Style).BgBrightYellow` | match | `bgYellowBright-l0`, `bgYellowBright-l1`, `bgYellowBright-l3` |  |
| `chalk.black` | `(*chalk.Style).Black` | match | `fg-black-l0`, `fg-black-l1`, `fg-black-l2` (+1 more) |  |
| `chalk.blackBright` | `(*chalk.Style).BrightBlack` | match | `fg-blackBright-l0`, `fg-blackBright-l1`, `fg-blackBright-l3` |  |
| `chalk.blue` | `(*chalk.Style).Blue` | match | `chain-04-l0`, `chain-04-l1`, `chain-04-l2` (+29 more) | |
| `chalk.blueBright` | `(*chalk.Style).BrightBlue` | match | `fg-blueBright-l0`, `fg-blueBright-l1`, `fg-blueBright-l3` |  |
| `chalk.bold` | `(*chalk.Style).Bold` | match | `chain-00-l0`, `chain-00-l1`, `chain-00-l2` (+31 more) | |
| `chalk.cyan` | `(*chalk.Style).Cyan` | match | `fg-cyan-l0`, `fg-cyan-l1`, `fg-cyan-l2` (+1 more) |  |
| `chalk.cyanBright` | `(*chalk.Style).BrightCyan` | match | `fg-cyanBright-l0`, `fg-cyanBright-l1`, `fg-cyanBright-l3` |  |
| `chalk.dim` | `(*chalk.Style).Dim` | match | `chain-09-l0`, `chain-09-l1`, `chain-09-l2` (+8 more) |  |
| `chalk.gray` | `(*chalk.Style).Gray` | match | `chain-19-l0`, `chain-19-l1`, `chain-19-l2` (+4 more) |  |
| `chalk.green` | `(*chalk.Style).Green` | match | `chain-03-l0`, `chain-03-l1`, `chain-03-l2` (+15 more) | |
| `chalk.greenBright` | `(*chalk.Style).BrightGreen` | match | `fg-greenBright-l0`, `fg-greenBright-l1`, `fg-greenBright-l3` |  |
| `chalk.grey` | `(*chalk.Style).Grey` | match | `fg-grey-l0`, `fg-grey-l1`, `fg-grey-l3` |  |
| `chalk.hex` | `(*chalk.Style).Hex` | match | `chain-10-l0`, `chain-10-l1`, `chain-10-l2` (+82 more) | |
| `chalk.hidden` | `(*chalk.Style).Hidden` | match | `mod-hidden-l0`, `mod-hidden-l1`, `mod-hidden-l2` (+1 more) |  |
| `chalk.inverse` | `(*chalk.Style).Inverse` | match | `chain-18-l0`, `chain-18-l1`, `chain-18-l2` (+5 more) |  |
| `chalk.italic` | `(*chalk.Style).Italic` | match | `chain-09-l0`, `chain-09-l1`, `chain-09-l2` (+5 more) |  |
| `chalk.magenta` | `(*chalk.Style).Magenta` | match | `fg-magenta-l0`, `fg-magenta-l1`, `fg-magenta-l2` (+1 more) |  |
| `chalk.magentaBright` | `(*chalk.Style).BrightMagenta` | match | `fg-magentaBright-l0`, `fg-magentaBright-l1`, `fg-magentaBright-l3` |  |
| `chalk.overline` | `(*chalk.Style).Overline` | match | `mod-overline-l0`, `mod-overline-l1`, `mod-overline-l2` (+1 more) |  |
| `chalk.red` | `(*chalk.Style).Red` | match | `chain-00-l0`, `chain-00-l1`, `chain-00-l2` (+163 more) | |
| `chalk.redBright` | `(*chalk.Style).BrightRed` | match | `fg-redBright-l0`, `fg-redBright-l1`, `fg-redBright-l3` |  |
| `chalk.reset` | `(*chalk.Style).Reset` | match | `chain-07-l0`, `chain-07-l1`, `chain-07-l2` (+9 more) |  |
| `chalk.rgb` | `(*chalk.Style).RGB` | differs | `chain-12-l0`, `chain-12-l1`, `chain-12-l2` (+51 more) | out-of-range channels are clamped to valid 0–255 instead of emitted raw |
| `chalk.strikethrough` | `(*chalk.Style).Strikethrough` | match | `chain-09-l0`, `chain-09-l1`, `chain-09-l2` (+5 more) |  |
| `chalk.underline` | `(*chalk.Style).Underline` | match | `chain-02-l0`, `chain-02-l1`, `chain-02-l2` (+12 more) |  |
| `chalk.visible` | `(*chalk.Style).Visible` | match | `chain-16-l0`, `chain-16-l1`, `chain-16-l2` (+9 more) |  |
| `chalk.white` | `(*chalk.Style).White` | match | `fg-white-l0`, `fg-white-l1`, `fg-white-l2` (+1 more) |  |
| `chalk.whiteBright` | `(*chalk.Style).BrightWhite` | match | `fg-whiteBright-l0`, `fg-whiteBright-l1`, `fg-whiteBright-l3` |  |
| `chalk.yellow` | `(*chalk.Style).Yellow` | match | `fg-yellow-l0`, `fg-yellow-l1`, `fg-yellow-l2` (+4 more) |  |
| `chalk.yellowBright` | `(*chalk.Style).BrightYellow` | match | `fg-yellowBright-l0`, `fg-yellowBright-l1`, `fg-yellowBright-l3` |  |
| `Chalk` | `chalk.New + chalk.SetLevel` | differs | every case (level round-trip: `level-0` .. `level-3`, `level-invalid-*`) | every case constructs one; chalk rejects a level outside 0..3 while `SetLevel` accepts any int |
| `Chalk.prototype.constructor` | `chalk.New` | match | every case | the same class object as the `Chalk` row above |
| `chalk.level` | `chalk.GetLevel / chalk.SetLevel` | differs | `enabled-0`, `enabled-1`, `enabled-2` (+16 more) | value round-trips for 0..3; the port also accepts out-of-range levels |
| `chalk.length` | — | untested | — | `Function.prototype.length`, not part of the API |
| `chalk.name` | — | untested | — | `Function.prototype.name`, not part of the API |
| `backgroundColorNames (module export)` | `chalk.BackgroundColorNames` | match | `names-backgroundColorNames` | fresh Go slice compared against sorted upstream array |
| `backgroundColors (module export)` | `chalk.BackgroundColorNames` | untested | — | upstream alias for the corresponding name list; the alias itself has no case |
| `chalkStderr (module export)` | — | missing | — | no stderr-specific instance in the port |
| `colorNames (module export)` | `chalk.ColorNames` | match | `names-colorNames` | fresh Go slice compared against sorted upstream array |
| `colors (module export)` | `chalk.ColorNames` | untested | — | upstream alias for the corresponding name list; the alias itself has no case |
| `default (module export)` | `chalk.Red / chalk.Bold / ... (package-level shortcuts)` | untested | — | the auto-detecting default instance; every case builds an explicit `new Chalk({level})` instead, so this is not compared |
| `foregroundColorNames (module export)` | `chalk.ForegroundColorNames` | match | `names-foregroundColorNames` | fresh Go slice compared against sorted upstream array |
| `foregroundColors (module export)` | `chalk.ForegroundColorNames` | untested | — | upstream alias for the corresponding name list; the alias itself has no case |
| `modifierNames (module export)` | `chalk.ModifierNames` | match | `names-modifierNames` | fresh Go slice compared against sorted upstream array |
| `modifiers (module export)` | `chalk.ModifierNames` | untested | — | upstream alias for the corresponding name list; the alias itself has no case |
| `supportsColor (module export)` | `chalk.SupportsColor, chalk.HasBasic, chalk.Has256, chalk.HasTrueColor` | untested | — | result of environment sniffing; cannot be forced on the upstream side, so deliberately not compared |
| `supportsColorStderr (module export)` | — | missing | — | the port detects from stdout only |
| `a styler called as a template tag (tagged-template usage)` | — | missing | `template-chain`, `template-interp`, `template-plain` | chalk 5 dropped its template parser (now `chalk-template`) but a styler is still callable as a tag; the port has no equivalent -- deviation, see API-DEVIATIONS.md |

## Go-only symbols (extra)

| Go symbol | status | cases | note |
| --- | --- | --- | --- |
| `chalk.Strip` | extra | `strip-basic`, `strip-nested`, `strip-plain` | deviation: chalk leaves this to `strip-ansi` |
| `chalk.VisibleLength` | extra | — | deviation: chalk leaves this to `string-width` |
| `chalk.Enabled, chalk.SetEnabled, chalk.ResetDetection` | extra | `enabled-0` .. `enabled-3` | `Enabled` compared against `chalk.level > 0`; the other two have no upstream analogue |
| `chalk.HasBasic, chalk.Has256, chalk.HasTrueColor, chalk.SupportsColor` | extra | — | finer-grained than upstream's single `supportsColor` object |
| `(*chalk.Style).Level` | extra | `level-pin-*` | per-style level pin; upstream needs a new `Chalk` instance instead |
| `(*chalk.Style).HSL, .HSV, .HWB, .BgHSL, .BgHSV, .BgHWB` | extra | — | colour models chalk does not offer |
| `chalk.HSL, chalk.HSV, chalk.HWB` | extra | — | package-level forms of the above |
| `chalk.HexToRGB, chalk.RGBToHex, chalk.RGBToAnsi16, chalk.RGBToAnsi256, chalk.Ansi256ToRGB, chalk.Ansi256ToAnsi16, chalk.HSLToRGB, chalk.RGBToHSL, chalk.HSVToRGB, chalk.RGBToHSV, chalk.HWBToRGB, chalk.RGBToHWB` | extra | — | colour-conversion helpers; chalk keeps the equivalents inside its vendored `ansi-styles`, unreachable through its `exports` map, so they are not compared |
| `(*chalk.Style).Sprint, .Sprintf, .Sprintln, .Print, .Printf, .Println` | extra | render cases with children go through `Sprint`; scalar argument cases use `Apply` | Go-native formatting methods; the added `Apply` matches upstream scalar argument joining |
| `chalk.Red, chalk.Bold, ... (68 package-level shortcuts)` | extra | — | one-off forms of the `Style` methods; the parity cases exercise the `Style` methods, which share the same implementation |

## Totals

| status | upstream symbols |
| --- | --- |
| match | 55 |
| differs | 4 |
| missing | 3 |
| untested | 8 |
| **total upstream symbols** | **70** |
| extra (Go-only) | 10 rows |

**Symbol parity: 93.2%** -- 55 of the 59 symbols actually compared (`match` / (`match` + `differs`)). 3 symbols are missing from the port and 8 could not be compared.

**Case parity: 97.48%** -- 657 of 674 compared cases (680 cases in total, 6 of them documented deviations that are counted separately). Regenerate with:

```sh
git submodule update --init chalk
cd parity/chalk && GOWORK=off go test -count=1 .
```

## Error-message differences

Cases are compared on *whether* a call failed, not on the message text. The differences observed:

- `new Chalk({level: 4})` -> `The \`level\` option should be an integer from 0 to 3`; `chalk.SetLevel(4)` accepts it and reports level 4 back (`level-invalid-4`, `level-invalid-99`, `level-invalid-neg1`).
- Both implementations accept malformed hex using the same parsing behavior. Out-of-range RGB channels and palette indices remain deliberate Go clamping differences: 14 strict mismatches. Invalid level values remain 3 further mismatches.
