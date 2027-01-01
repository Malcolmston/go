package paritycase
import("encoding/json";"fmt";lib "github.com/malcolmston/micromatch")
var _=fmt.Errorf
type Input struct{Op string;Values,Patterns []string;Dot,NoCase,MatchBase bool}
func Eval(raw json.RawMessage)(any,error){var i Input;if e:=json.Unmarshal(raw,&i);e!=nil{return nil,e};o:=lib.Options{Dot:i.Dot,NoCase:i.NoCase,MatchBase:i.MatchBase};switch i.Op{case "match":return lib.Match(i.Values,i.Patterns,o),nil;case "not":return lib.Not(i.Values,i.Patterns,o),nil;case "some":return lib.Some(i.Values,i.Patterns,o),nil;case "every":return lib.Every(i.Values,i.Patterns,o),nil};return nil,fmt.Errorf("unknown")}
