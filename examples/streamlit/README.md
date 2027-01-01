# streamlit example

A runnable validation program for the published Go module
[`goported.com/streamlit`](https://github.com/Malcolmston/streamlit) —
a Streamlit-style data-app framework whose public API lives in the `st`
subpackage.

- **Resolved module version: `goported.com/streamlit v0.5.0`**
- Consumed as a published module: no `replace` directive, no reference to the
  sibling `../../streamlit` working tree.

## What it demonstrates

The program declares one realistic app function (`func(*st.Session)`) that uses
the library's primary features, mounts it with `st.Handler` on an
`httptest.NewServer` bound to a random localhost port, drives it over the real
`POST /api/run` JSON protocol, asserts on the returned `*st.Element` trees, and
shuts the server down. It always terminates and exits non-zero if any check
fails.

Features exercised:

| Area | API |
| --- | --- |
| Page config / regions | `SetPageConfig`, `Sidebar`, root `sidebar`/`main` split |
| Text & markdown | `Title`, `Subheader`, `Header`, `Markdown`, `Caption`, `Latex`, `Code`, `Text`, `Info`/`Success`/`Warning` |
| Charts (server-rendered SVG) | `LineChart`, `AreaChart`, `BarChart`, `PieChart`, `ScatterChart`, `Histogram`, `Map` + `st.MapPoint` |
| Dataframes | `DataFrame` (struct-slice reflection, sortable), `Table` (`[][]string`), `JSON` |
| Layout | `Columns`, `Tabs`, `Expander`, `BorderedContainer`, `Status` |
| Widgets | `SelectBox`, `Slider`, `Checkbox`, `NumberInput`, `SegmentedControl`, `MultiSelect`, `Radio`, `Pills`, `Toggle`, `TextInput`, `TextArea`, `ColorPicker`, `DateInput`, `SelectSlider`, `Feedback`, `Button`, `PrimaryButton`, `DownloadButton`, `LinkButton` |
| Forms | `Form`, `FormSubmitButton` (staged values committed atomically) |
| Metrics & effects | `Metric`, `MetricColored`, `Progress`, `Badge`, `Help`, `Toast`, `Balloons` |
| Caching | `Session.Cache` with TTL, `st.CacheClear` |
| Session state | `s.State.Set/GetInt`, cross-rerun persistence, per-session isolation |
| Control flow | `Session.Stop` truncating a run without leaking a panic |
| Server | `st.Handler`, `/api/run`, `/api/upload`, embedded `/`, `/app.js`, `/style.css` |

## Slider behavior

The smoothing slider starts with a range of 0 to 10. The example submits 7
and checks that the value changes while both bounds stay in place. It then
sends 999 through the widget event API. In v0.5.0, the slider keeps the
submitted value and raises its upper bound to 999. The lower bound stays at 0.

## How to run

```sh
cd examples/streamlit
GOWORK=off go mod download
GOWORK=off go run .
```

`GOWORK=off` selects the published module pinned in this example's `go.mod`.
The app runs entirely on loopback after the initial module download.

## Reading the results

Each check prints the observed result. The driver sends widget events to
`POST /api/run` using the same session ID to verify persistence, then starts
a second session to check isolation. It also checks that the upload endpoint
rejects a non-multipart request and that the server returns the embedded
frontend files. The program exits with a nonzero status if any check fails.
