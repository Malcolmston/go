package main

import (
 "bytes"
 "encoding/json"
 "fmt"
 "io"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "time"

 "golang.org/x/mod/modfile"
 "golang.org/x/mod/module"
 "golang.org/x/mod/semver"
 "golang.org/x/mod/sumdb/dirhash"
 modzip "golang.org/x/mod/zip"
)

type download struct {
 Path, Version, Info, GoMod, Zip, Sum, GoModSum, Error string
}
func check(err error) { if err != nil { panic(err) } }
func require(ok bool, message string) { if !ok { panic(message) } }
func read(p string) []byte { b,e:=os.ReadFile(p);check(e);return b }
func run(dir,name string,args ...string) []byte {
 c:=exec.Command(name,args...); c.Dir=dir
 b,e:=c.Output(); if e!=nil { panic(fmt.Sprintf("%s failed: %v",name,e)) };return b
}
func main() {
 require(len(os.Args)==6,"usage: stage repo module version commit output")
 repo,mp,version,commit,out:=os.Args[1],os.Args[2],os.Args[3],os.Args[4],os.Args[5]
 check(module.Check(mp,version)); require(semver.IsValid(version)&&semver.Canonical(version)==version,"noncanonical version")
 gm:=run(repo,"git","show",commit+":go.mod")
 parsed,e:=modfile.Parse("go.mod",gm,nil);check(e)
 require(parsed.Module!=nil&&parsed.Module.Mod.Path==mp,"module declaration mismatch")
 require(len(gm)<=16<<20,"go.mod too large")
 temp,e:=os.MkdirTemp("","goported-stage-");check(e);defer os.RemoveAll(temp)
 localZip:=filepath.Join(temp,"source.zip")
 f,e:=os.Create(localZip);check(e)
 check(modzip.CreateFromVCS(f,module.Version{Path:mp,Version:version},repo,commit,""));check(f.Close())
 localSum,e:=dirhash.HashZip(localZip,dirhash.Hash1);check(e)
 localModSum,e:=dirhash.Hash1([]string{"go.mod"},func(string)(io.ReadCloser,error){return io.NopCloser(bytes.NewReader(gm)),nil});check(e)
 // Independent Go checksum database verification. A new release which is not
 // yet discoverable through the canonical public module path must not publish.
 c:=exec.Command("go","mod","download","-json",mp+"@"+version)
 c.Dir=temp
 c.Env=append(os.Environ(),"GOENV=off","GOWORK=off","GOTOOLCHAIN=local","GOPROXY=https://proxy.golang.org","GOSUMDB=sum.golang.org","GOPRIVATE=","GONOPROXY=none","GONOSUMDB=none","GOMODCACHE="+filepath.Join(temp,"modcache"))
 raw,e:=c.Output(); if e!=nil { panic("canonical module/checksum unavailable; publish blocked") }
 var d download;check(json.Unmarshal(raw,&d))
 require(d.Error==""&&d.Path==mp&&d.Version==version&&d.Sum==localSum&&d.GoModSum==localModSum,"source does not match checksum-verified canonical module")
 require(bytes.Equal(read(d.GoMod),gm),"go.mod bytes differ")
 var info struct { Version string; Time time.Time };check(json.Unmarshal(read(d.Info),&info));require(info.Version==version&&!info.Time.IsZero(),"invalid version info")
 gitTime,e:=time.Parse(time.RFC3339,strings.TrimSpace(string(run(repo,"git","show","-s","--format=%cI",commit))));check(e);require(gitTime.Equal(info.Time),"version timestamp does not match commit")
 check(os.Mkdir(out,0700))
 for ext,source:=range map[string]string{"info":d.Info,"mod":d.GoMod,"zip":d.Zip} { check(os.WriteFile(filepath.Join(out,"release."+ext),read(source),0600)) }
 manifest:=map[string]string{"module":mp,"version":version,"commit":commit,"sum":localSum,"goModSum":localModSum}
 b,e:=json.Marshal(manifest);check(e);check(os.WriteFile(filepath.Join(out,"source.json"),b,0600))
 fmt.Printf("Validated source, version, and Go checksum for %s@%s\n",mp,version)
}
