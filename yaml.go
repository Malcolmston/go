package yaml

import (
	"io"
	"reflect"
)

// Unmarshal decodes the first document of a YAML stream into v, which must be a
// non-nil pointer.
//
// Mappings decode into structs, maps or any; sequences into slices, arrays or
// any; scalars are resolved with the YAML 1.2 core schema (null, bool, int,
// float, otherwise string). Decoding a document into *Node yields the document
// tree instead, preserving tags, styles, anchors and comments.
//
// Fields that cannot be decoded do not abort the operation: they are collected
// into a *TypeError which is returned once the rest of the document has been
// stored.
func Unmarshal(data []byte, v any) error {
	rv := reflect.ValueOf(v)
	if rv.Kind() != reflect.Pointer || rv.IsNil() {
		return ErrInvalidUnmarshal
	}
	docs, err := newParser(data).parse()
	if err != nil {
		return err
	}
	if len(docs) == 0 {
		return nil
	}
	d := newDecoder()
	d.unmarshal(docs[0], rv.Elem())
	return d.finish()
}

// Marshal encodes v as a YAML document.
//
// Struct fields are named by their lowercased Go name unless a `yaml` tag says
// otherwise; the tag supports "omitempty", "flow", "inline" and "-". Strings
// that would be ambiguous as plain scalars are quoted, and multi-line strings
// are written as literal block scalars where that round-trips exactly.
func Marshal(v any) ([]byte, error) {
	e := &encoder{}
	n, err := e.marshal(reflect.ValueOf(v), false)
	if err != nil {
		return nil, err
	}
	em := newEmitter()
	if err := em.emitDocument(n); err != nil {
		return nil, err
	}
	return em.buf.Bytes(), nil
}

// Decoder reads a stream of YAML documents from an io.Reader.
type Decoder struct {
	docs []*Node
	idx  int
	err  error
	r    io.Reader
	read bool
}

// NewDecoder returns a Decoder reading the YAML stream in r. The whole stream
// is read on the first call to Decode.
func NewDecoder(r io.Reader) *Decoder { return &Decoder{r: r} }

// Decode reads the next document from the stream and stores it in v. It returns
// io.EOF once every document has been consumed.
func (d *Decoder) Decode(v any) error {
	if !d.read {
		d.read = true
		data, err := io.ReadAll(d.r)
		if err != nil {
			d.err = err
		} else {
			d.docs, d.err = newParser(data).parse()
		}
	}
	if d.err != nil {
		err := d.err
		d.err = nil
		return err
	}
	if d.idx >= len(d.docs) {
		return io.EOF
	}
	doc := d.docs[d.idx]
	d.idx++
	rv := reflect.ValueOf(v)
	if rv.Kind() != reflect.Pointer || rv.IsNil() {
		return ErrInvalidUnmarshal
	}
	dec := newDecoder()
	dec.unmarshal(doc, rv.Elem())
	return dec.finish()
}

// Encoder writes a stream of YAML documents to an io.Writer.
type Encoder struct {
	w      io.Writer
	em     *emitter
	closed bool
	err    error
}

// NewEncoder returns an Encoder writing to w. Documents after the first are
// separated by a "---" marker. Close must be called to flush the stream.
func NewEncoder(w io.Writer) *Encoder {
	return &Encoder{w: w, em: newEmitter()}
}

// SetIndent sets the number of spaces added per nesting level. It panics if
// spaces is not positive.
func (e *Encoder) SetIndent(spaces int) {
	if spaces <= 0 {
		panic("yaml: cannot indent by fewer than one space")
	}
	e.em.indent = spaces
}

// Encode writes v to the stream as one YAML document.
func (e *Encoder) Encode(v any) error {
	if e.closed {
		return ErrClosed
	}
	if e.err != nil {
		return e.err
	}
	enc := &encoder{}
	n, err := enc.marshal(reflect.ValueOf(v), false)
	if err != nil {
		return err
	}
	if err := e.em.emitDocument(n); err != nil {
		return err
	}
	if _, err := e.w.Write(e.em.buf.Bytes()); err != nil {
		e.err = err
		return err
	}
	e.em.buf.Reset()
	return nil
}

// Close finishes the stream. It is safe to call more than once; subsequent
// calls return nil.
func (e *Encoder) Close() error {
	if e.closed {
		return nil
	}
	e.closed = true
	if e.err != nil {
		return e.err
	}
	if e.em.buf.Len() > 0 {
		_, err := e.w.Write(e.em.buf.Bytes())
		e.em.buf.Reset()
		return err
	}
	return nil
}

// Parse parses a YAML stream and returns one document Node per document. It is
// the lowest-level entry point, useful for inspecting or rewriting a document
// without converting it to Go values.
func Parse(data []byte) ([]*Node, error) {
	return newParser(data).parse()
}
