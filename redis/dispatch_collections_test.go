package redis

import (
	"reflect"
	"testing"
	"time"
)

func TestExtendedDispatcherCommands(t *testing.T) {
	s := NewWithClock(NewManualClock(time.Unix(1000, 0)))
	cases := []struct {
		args []string
		want any
	}{
		{[]string{"MSET", "a", "1", "b", "2"}, SimpleString("OK")},
		{[]string{"MGET", "a", "missing", "b"}, []any{"1", nil, "2"}},
		{[]string{"MSETNX", "a", "changed", "c", "3"}, int64(0)},
		{[]string{"MGET", "a", "c"}, []any{"1", nil}},
		{[]string{"SET", "ttl", "old", "EX", "10"}, SimpleString("OK")},
		{[]string{"SET", "ttl", "new", "KEEPTTL", "GET"}, "old"},
		{[]string{"PTTL", "ttl"}, int64(10000)},
		{[]string{"SET", "ttl", "no", "NX", "GET"}, "new"},
		{[]string{"GETEX", "ttl", "PERSIST"}, "new"},
		{[]string{"TTL", "ttl"}, int64(-1)},
		{[]string{"SETEX", "expiry", "10", "v"}, SimpleString("OK")},
		{[]string{"EXPIRE", "expiry", "20", "NX"}, int64(0)},
		{[]string{"EXPIRE", "expiry", "20", "XX", "GT"}, int64(1)},
		{[]string{"EXPIRETIME", "expiry"}, int64(1020)},
		{[]string{"EXPIREAT", "expiry", "1100"}, int64(1)},
		{[]string{"PEXPIRETIME", "expiry"}, int64(1100000)},
		{[]string{"GETDEL", "expiry"}, "v"},
		{[]string{"EXISTS", "expiry"}, int64(0)},
		{[]string{"RPUSH", "l", "a", "b", "a"}, int64(3)},
		{[]string{"LPOS", "l", "a", "COUNT", "0"}, []any{int64(0), int64(2)}},
		{[]string{"LSET", "l", "1", "B"}, SimpleString("OK")},
		{[]string{"LMOVE", "l", "l2", "LEFT", "RIGHT"}, "a"},
		{[]string{"LPOP", "l", "5"}, []any{"B", "a"}},
		{[]string{"LPOP", "l", "1"}, nil},
		{[]string{"LMPOP", "2", "l", "l2", "RIGHT"}, []any{"l2", []any{"a"}}},
		{[]string{"HMSET", "h", "x", "1", "y", "v"}, SimpleString("OK")},
		{[]string{"HINCRBY", "h", "x", "2"}, int64(3)},
		{[]string{"HMGET", "h", "x", "missing", "y"}, []any{"3", nil, "v"}},
		{[]string{"HSETNX", "h", "x", "4"}, int64(0)},
		{[]string{"SADD", "s", "m"}, int64(1)},
		{[]string{"SMISMEMBER", "s", "m", "n"}, []any{int64(1), int64(0)}},
		{[]string{"SPOP", "s"}, "m"},
		{[]string{"ZADD", "z", "NX", "1", "a"}, int64(1)},
		{[]string{"ZADD", "z", "NX", "2", "a"}, int64(0)},
		{[]string{"ZADD", "z", "INCR", "1", "a"}, "2"},
		{[]string{"ZADD", "z", "CH", "5", "a"}, int64(1)},
		{[]string{"ZADD", "z", "+inf", "b"}, int64(1)},
		{[]string{"ZCOUNT", "z", "0", "+inf"}, int64(2)},
		{[]string{"ZPOPMAX", "z"}, []any{"b", "inf"}},
		{[]string{"COPY", "z", "z2"}, int64(1)},
		{[]string{"RENAME", "z2", "z3"}, SimpleString("OK")},
		{[]string{"SCAN", "0", "MATCH", "z*", "COUNT", "100"}, []any{"0", []any{"z", "z3"}}},
		{[]string{"BITPOS", "unknown", "0"}, int64(0)},
	}
	for _, c := range cases {
		v, e := s.Do(c.args...)
		if e != nil || !reflect.DeepEqual(v, c.want) {
			t.Fatalf("%v got %#v %v; want %#v", c.args, v, e, c.want)
		}
	}
}

func TestExtendedDispatcherInvalidOptionsAreAtomic(t *testing.T) {
	s := New()
	_, _ = s.Do("SET", "k", "old")
	_, _ = s.Do("HSET", "h", "n", "9223372036854775807")
	for _, a := range [][]string{
		{"SET", "k", "new", "EX", "0"}, {"SET", "k", "new", "PX", "1", "KEEPTTL"},
		{"SET", "k", "new", "NX", "XX"}, {"MSET", "k", "new", "dangling"},
		{"GETEX", "k", "PX", "0"}, {"HMGET", "k", "x"}, {"HINCRBY", "h", "n", "1"},
		{"ZADD", "z", "NX", "XX", "1", "a"}, {"ZADD", "z", "NaN", "a"}, {"ZADD", "z", "INCR", "1", "a", "2", "b"},
		{"LMPOP", "-1", "l", "LEFT"}, {"SCAN", "0", "COUNT", "0"},
	} {
		if _, e := s.Do(a...); e == nil {
			t.Errorf("%v should fail", a)
		}
	}
	if v, _, _ := s.Get("k"); v != "old" {
		t.Fatal("invalid command mutated key")
	}
	if v, _, _ := s.HGet("h", "n"); v != "9223372036854775807" {
		t.Fatal("hash increment overflow mutated field")
	}
	if s.Exists("z") != 0 {
		t.Fatal("invalid sorted-set commands created key")
	}
}
