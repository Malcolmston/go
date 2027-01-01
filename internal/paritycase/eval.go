package paritycase
import("testing/fstest";"encoding/json";"fmt";lib "github.com/malcolmston/glob")
var _=fmt.Errorf
type Input struct{Pattern string;Files []string;Dot,NoDir,NoCase bool}
func Eval(raw json.RawMessage)(any,error){var i Input;if e:=json.Unmarshal(raw,&i);e!=nil{return nil,e};root:=fstest.MapFS{};for _,p:=range i.Files{root[p]=&fstest.MapFile{Data:[]byte("x")}};return lib.GlobFS(root,i.Pattern,lib.Options{Dot:i.Dot,NoDir:i.NoDir,NoCase:i.NoCase})}
