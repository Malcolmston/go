package rsccompile

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeClientFiles(t *testing.T, files map[string]string) string {
	t.Helper()
	root := t.TempDir()
	for name, body := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func TestCompileBrowserModules(t *testing.T) {
	root := writeClientFiles(t, map[string]string{
		"Counter.tsx":             "'use client';\nimport {useState} from 'react';\nimport {inc} from './lib/helper.ts';\nexport type Props = {start:number};\nexport default function Counter({start}:Props){const [n,setN]=useState(start);return <button onClick={()=>setN(inc(n))}>{n}</button>}",
		"Badge.jsx":               "'use client';\nexport function Badge(){return <b>Badge</b>}",
		"lib/helper.ts":           "import {base} from './base.mjs';\nexport const inc=(n:number):number=>n+base;",
		"lib/base.mjs":            "export const base=1;",
		"plain.js":                "import {inc} from './lib/helper'; export const next=inc(1);",
		"styles.css":              "body{}",
		"types.d.ts":              "export interface Foo {bar: string}",
		"node_modules/ignored.js": "invalid%%%syntax",
	})
	compiled, err := Compile(root, "/client")
	if err != nil {
		t.Fatal(err)
	}
	exports := compiled.Result.Exports()
	if len(exports) != 2 || exports[0].Name != "Badge" || exports[0].Module.URL != "/client/Badge.js" ||
		exports[1].Name != "default" || exports[1].GoName != "Counter" || exports[1].Module.URL != "/client/Counter.js" {
		t.Fatalf("incorrect runtime exports: %+v", exports)
	}
	dst := t.TempDir()
	if err := compiled.Write(dst); err != nil {
		t.Fatal(err)
	}
	read := func(name string) string {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(dst, name))
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	tsx := read("Counter.js")
	for _, part := range []string{"react/jsx-runtime", "\"react\"", "./lib/helper.js"} {
		if !strings.Contains(tsx, part) {
			t.Errorf("compiled TSX missing %q:\n%s", part, tsx)
		}
	}
	if strings.Contains(tsx, "<button") || strings.Contains(tsx, "start:number") {
		t.Errorf("raw JSX/types survived: %s", tsx)
	}
	if got := read("lib/helper.js"); !strings.Contains(got, "./base.mjs") {
		t.Errorf("MJS import changed: %s", got)
	}
	if got := read("plain.js"); !strings.Contains(got, "./lib/helper.js") {
		t.Errorf("extensionless import not rewritten: %s", got)
	}
	if got := read("styles.css"); got != "body{}" {
		t.Errorf("asset changed: %s", got)
	}
	for _, name := range []string{"Counter.tsx", "lib/helper.ts", "types.d.ts", "node_modules/ignored.js"} {
		if _, err := os.Stat(filepath.Join(dst, name)); !os.IsNotExist(err) {
			t.Errorf("unneeded raw file emitted: %s", name)
		}
	}
}
func TestCompileFailsActionablyBeforeWrite(t *testing.T) {
	cases := []struct {
		name  string
		files map[string]string
		want  string
	}{
		{"collision", map[string]string{"A.jsx": "export const A=<b/>", "A.js": "export const B=1"}, "same browser path"},
		{"syntax", map[string]string{"A.tsx": "'use client';\nexport function A(){return <b>"}, "A.js"},
		{"missing import", map[string]string{"A.ts": "import {a} from './missing'; export {a}"}, "cannot resolve relative client module"},
		{"outside import", map[string]string{"A.ts": "import {a} from '../outside'; export {a}"}, "leaves the client directory"},
		{"ignored import", map[string]string{"A.ts": "import {a} from './node_modules/a.js'; export {a}", "node_modules/a.js": "export const a=1"}, "cannot resolve relative client module"},
		{"commonjs require", map[string]string{"A.js": "export const a=require('pkg')"}, "CommonJS require"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := writeClientFiles(t, c.files)
			if _, err := Compile(root, "/client"); err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("error=%v, want %q", err, c.want)
			}
		})
	}
}
