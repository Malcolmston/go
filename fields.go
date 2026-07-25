package yaml

import (
	"fmt"
	"reflect"
	"strings"
	"sync"
)

// structField describes one YAML-visible field of a Go struct.
type structField struct {
	Name      string
	Index     []int
	OmitEmpty bool
	Flow      bool
	// Inline records that the field's own fields were hoisted into the parent.
	Inline bool
}

// structInfo is the cached YAML view of a struct type.
type structInfo struct {
	FieldsMap  map[string]*structField
	FieldsList []*structField
	// InlineMap is the index of a `yaml:",inline"` map field, or -1.
	InlineMap int
}

var structCache sync.Map // reflect.Type -> *structInfo

// getStructInfo computes (and caches) the YAML field layout of a struct type.
// Field names default to the lowercased Go field name, matching the convention
// established by gopkg.in/yaml.v3.
func getStructInfo(t reflect.Type) (*structInfo, error) {
	if v, ok := structCache.Load(t); ok {
		return v.(*structInfo), nil
	}
	sinfo := &structInfo{FieldsMap: map[string]*structField{}, InlineMap: -1}
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		if f.PkgPath != "" && !f.Anonymous {
			continue // unexported
		}
		info := structField{Index: []int{i}}
		tag := f.Tag.Get("yaml")
		if tag == "" && !strings.Contains(string(f.Tag), ":") {
			tag = string(f.Tag)
		}
		if tag == "-" {
			continue
		}
		inline := false
		name, opts, _ := strings.Cut(tag, ",")
		for _, opt := range strings.Split(opts, ",") {
			switch opt {
			case "omitempty":
				info.OmitEmpty = true
			case "flow":
				info.Flow = true
			case "inline":
				inline = true
			case "":
			default:
				return nil, fmt.Errorf("yaml: unsupported flag %q in tag %q of type %s", opt, tag, t)
			}
		}
		if inline {
			ft := f.Type
			for ft.Kind() == reflect.Pointer {
				ft = ft.Elem()
			}
			switch ft.Kind() {
			case reflect.Map:
				if sinfo.InlineMap != -1 {
					return nil, fmt.Errorf("yaml: multiple ,inline maps in struct %s", t)
				}
				if ft.Key().Kind() != reflect.String {
					return nil, fmt.Errorf("yaml: option ,inline needs a map with string keys in struct %s", t)
				}
				sinfo.InlineMap = i
			case reflect.Struct:
				inner, err := getStructInfo(ft)
				if err != nil {
					return nil, err
				}
				for _, sub := range inner.FieldsList {
					if _, dup := sinfo.FieldsMap[sub.Name]; dup {
						return nil, fmt.Errorf("yaml: duplicated key %q in struct %s", sub.Name, t)
					}
					c := *sub
					c.Index = append([]int{i}, sub.Index...)
					c.Inline = true
					sinfo.FieldsMap[c.Name] = &c
					sinfo.FieldsList = append(sinfo.FieldsList, &c)
				}
			default:
				return nil, fmt.Errorf("yaml: option ,inline needs a struct or map value, not %s in %s", ft.Kind(), t)
			}
			continue
		}
		if name != "" {
			info.Name = name
		} else {
			info.Name = strings.ToLower(f.Name)
		}
		if _, dup := sinfo.FieldsMap[info.Name]; dup {
			return nil, fmt.Errorf("yaml: duplicated key %q in struct %s", info.Name, t)
		}
		fi := info
		sinfo.FieldsMap[info.Name] = &fi
		sinfo.FieldsList = append(sinfo.FieldsList, &fi)
	}
	structCache.Store(t, sinfo)
	return sinfo, nil
}

// isZeroValue reports whether v should be skipped under `omitempty`.
func isZeroValue(v reflect.Value) bool {
	switch v.Kind() {
	case reflect.String, reflect.Array, reflect.Map, reflect.Slice:
		return v.Len() == 0
	case reflect.Bool:
		return !v.Bool()
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return v.Int() == 0
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		return v.Uint() == 0
	case reflect.Float32, reflect.Float64:
		return v.Float() == 0
	case reflect.Pointer, reflect.Interface:
		return v.IsNil()
	case reflect.Struct:
		vt := v.Type()
		for i := 0; i < v.NumField(); i++ {
			if vt.Field(i).PkgPath != "" {
				continue
			}
			if !isZeroValue(v.Field(i)) {
				return false
			}
		}
		return true
	case reflect.Invalid:
		return true
	}
	return false
}
