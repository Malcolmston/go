package puppeteer

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// This is a small, explicit browser-backed differential check, separate from
// the ordinary static parser tests and the Cheerio-based parity report.
func TestLiveBrowserOracle(t *testing.T) {
	if os.Getenv("PUPPETEER_BROWSER_PARITY") != "1" {
		t.Skip("set PUPPETEER_BROWSER_PARITY=1 and PUPPETEER_CHROME_PATH, npm ci in parity/browser")
	}
	if os.Getenv("PUPPETEER_CHROME_PATH") == "" {
		t.Fatal("PUPPETEER_CHROME_PATH must point to an installed Chromium")
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("<title>Initial</title>"))
	}))
	defer srv.Close()
	url := srv.URL + "/"
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "oracle.mjs", url)
	cmd.Dir = "parity/browser"
	output, err := cmd.Output()
	if err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			t.Fatalf("upstream failed: %v\n%s", err, ee.Stderr)
		}
		t.Fatal(err)
	}
	var upstream struct {
		Browser, Title, Heading, RelativeURL, Content, ScriptHeading string
		Count                                                        int
		PreservedURL, ImmediateWait, DynamicWait                     bool
	}
	if err := json.Unmarshal(output, &upstream); err != nil {
		t.Fatalf("oracle output: %v: %s", err, output)
	}
	b, _ := Launch(nil)
	defer b.Close()
	p := b.NewPage()
	if _, err := p.Goto(url); err != nil {
		t.Fatal(err)
	}
	html := "<title>Fixture</title><h1 class=\"target\">Static</h1><a href=\"/next\">Next</a>"
	p.SetContent(html)
	els, err := p.QuerySelectorAll(".target")
	if err != nil || len(els) != 1 {
		t.Fatalf("port selector count: %v %v", len(els), err)
	}
	el, err := p.WaitForSelector(".target", nil)
	if err != nil || el == nil {
		t.Fatalf("port immediate wait: %v", err)
	}
	links := p.Links()
	if len(links) != 1 {
		t.Fatalf("port links: %v", links)
	}
	if p.Title() != upstream.Title || el.TextContent() != upstream.Heading || len(els) != upstream.Count ||
		(p.URL() == url) != upstream.PreservedURL || links[0] != upstream.RelativeURL || !upstream.ImmediateWait {
		t.Fatalf("unexpected static behavior difference: %+v", upstream)
	}
	// Three measured scope differences. Never count these as matching.
	if p.Content() == upstream.Content || !strings.Contains(upstream.Content, "<html>") {
		t.Fatalf("expected browser serialization versus raw port content: %+v", upstream)
	}
	p.SetContent("<h1>Static</h1><script>document.querySelector(\"h1\").textContent=\"Dynamic\"</script>")
	heading, err := p.QuerySelector("h1")
	if err != nil || heading == nil || heading.TextContent() != "Static" || upstream.ScriptHeading != "Dynamic" {
		t.Fatalf("expected lack of JS execution: %+v", upstream)
	}
	p.SetContent("<script>setTimeout(()=>{const el=document.createElement(\"div\");el.id=\"later\";document.body.append(el)},20)</script>")
	if _, err := p.WaitForSelector("#later", nil); err == nil || !upstream.DynamicWait {
		t.Fatalf("expected dynamic waiting difference: %+v", upstream)
	}
	t.Logf("actual puppeteer-core 24.18.0 / %s: 6 shared static checks matched; 3 scope differences reproduced (serialization, script execution, live DOM waiting)", upstream.Browser)
}
