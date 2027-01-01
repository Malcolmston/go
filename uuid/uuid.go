package uuid

import (
	"crypto/md5"
	"crypto/rand"
	"crypto/sha1"
	"encoding/hex"
	"errors"
	"strings"
)

const Nil = "00000000-0000-0000-0000-000000000000"
const Max = "ffffffff-ffff-ffff-ffff-ffffffffffff"
const DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
const URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8"

type UUID [16]byte

func (u UUID) String() string {
	s := hex.EncodeToString(u[:])
	return s[:8] + "-" + s[8:12] + "-" + s[12:16] + "-" + s[16:20] + "-" + s[20:]
}
func Validate(s string) bool { _, e := Parse(s); return e == nil }
func Parse(s string) (UUID, error) {
	var u UUID
	if len(s) != 36 || s[8] != '-' || s[13] != '-' || s[18] != '-' || s[23] != '-' {
		return u, errors.New("invalid UUID")
	}
	b, e := hex.DecodeString(strings.ReplaceAll(s, "-", ""))
	if e != nil || len(b) != 16 {
		return u, errors.New("invalid UUID")
	}
	copy(u[:], b)
	if u.String() == Nil || u.String() == Max {
		return u, nil
	}
	if u[6]>>4 < 1 || u[6]>>4 > 8 || u[8]&0xc0 != 0x80 {
		return UUID{}, errors.New("invalid UUID version or variant")
	}
	return u, nil
}
func Version(s string) (int, error) {
	u, e := Parse(s)
	if e != nil {
		return 0, e
	}
	return int(u[6] >> 4), nil
}
func Stringify(b []byte) (string, error) {
	if len(b) != 16 {
		return "", errors.New("UUID requires 16 bytes")
	}
	var u UUID
	copy(u[:], b)
	s := u.String()
	if !Validate(s) {
		return "", errors.New("invalid UUID bytes")
	}
	return s, nil
}
func V4FromBytes(b [16]byte) UUID { b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; return UUID(b) }
func V4() (UUID, error) {
	var b [16]byte
	_, e := rand.Read(b[:])
	if e != nil {
		return UUID{}, e
	}
	return V4FromBytes(b), nil
}
func V3(name, namespace string) (UUID, error) {
	ns, e := Parse(namespace)
	if e != nil {
		return UUID{}, e
	}
	h := md5.New()
	h.Write(ns[:])
	h.Write([]byte(name))
	var u UUID
	copy(u[:], h.Sum(nil))
	u[6] = (u[6] & 15) | 48
	u[8] = (u[8] & 63) | 128
	return u, nil
}
func V5(name, namespace string) (UUID, error) {
	ns, e := Parse(namespace)
	if e != nil {
		return UUID{}, e
	}
	h := sha1.New()
	h.Write(ns[:])
	h.Write([]byte(name))
	var u UUID
	copy(u[:], h.Sum(nil))
	u[6] = (u[6] & 15) | 80
	u[8] = (u[8] & 63) | 128
	return u, nil
}
