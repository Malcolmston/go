package nanoid

import (
	"crypto/rand"
	"errors"
	"io"
)

const Alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-"
const DefaultSize = 21

func New(size int) (string, error)                     { return Custom(Alphabet, size) }
func Default() (string, error)                         { return New(DefaultSize) }
func Custom(alphabet string, size int) (string, error) { return custom(rand.Reader, alphabet, size) }
func custom(reader io.Reader, alphabet string, size int) (string, error) {
	if len(alphabet) == 0 || len(alphabet) > 255 || size < 0 || size > 4096 {
		return "", errors.New("invalid alphabet or size")
	}
	for _, b := range []byte(alphabet) {
		if b > 127 {
			return "", errors.New("only ASCII alphabets supported")
		}
	}
	out := make([]byte, 0, size)
	limit := 256 - (256 % len(alphabet))
	var buf [128]byte
	for len(out) < size {
		if _, e := io.ReadFull(reader, buf[:]); e != nil {
			return "", e
		}
		for _, b := range buf {
			if int(b) < limit {
				out = append(out, alphabet[int(b)%len(alphabet)])
				if len(out) == size {
					break
				}
			}
		}
	}
	return string(out), nil
}
