package redis

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

// registerCollectionCommands exposes existing typed operations through the
// same RESP-compatible dispatcher as the core commands.
func registerCollectionCommands() {
	for name, h := range map[string]handler{
		"PING": cmdPing, "ECHO": cmdEcho, "SELECT": cmdSelect,
		"EXPIREAT":    func(s *Store, a []string) (any, error) { return expireCommand(s, a, false, true) },
		"PEXPIREAT":   func(s *Store, a []string) (any, error) { return expireCommand(s, a, true, true) },
		"EXPIRETIME":  func(s *Store, a []string) (any, error) { return expireTimeCommand(s, a, false) },
		"PEXPIRETIME": func(s *Store, a []string) (any, error) { return expireTimeCommand(s, a, true) },
		"OBJECT":      cmdObject, "SORT": cmdSort, "SCAN": func(s *Store, a []string) (any, error) { return scanCommand(s, a, "") },
		"HSCAN":   func(s *Store, a []string) (any, error) { return scanCommand(s, a, "H") },
		"SSCAN":   func(s *Store, a []string) (any, error) { return scanCommand(s, a, "S") },
		"ZSCAN":   func(s *Store, a []string) (any, error) { return scanCommand(s, a, "Z") },
		"ZINCRBY": cmdZIncrBy, "ZCOUNT": cmdZCount, "ZPOPMIN": func(s *Store, a []string) (any, error) { return zpopCommand(s, a, false) },
		"ZPOPMAX":         func(s *Store, a []string) (any, error) { return zpopCommand(s, a, true) },
		"ZREMRANGEBYRANK": cmdZRemRangeByRank, "ZREMRANGEBYSCORE": cmdZRemRangeByScore,
		"ZRANGEBYLEX":    func(s *Store, a []string) (any, error) { return zlexCommand(s, a, false) },
		"ZREVRANGEBYLEX": func(s *Store, a []string) (any, error) { return zlexCommand(s, a, true) },
		"ZLEXCOUNT":      cmdZLexCount, "ZRANGESTORE": cmdZRangeStore,
		"ZREVRANGEBYSCORE": cmdZRevRangeByScore,
		"MSET":             cmdMSet, "MSETNX": cmdMSetNX, "MGET": cmdMGet,
		"SETEX": cmdSetExpiry, "PSETEX": func(s *Store, a []string) (any, error) { return setExpiry(s, a, "PX", "psetex") },
		"SETNX": cmdSetNX, "GETDEL": cmdGetDel, "GETEX": cmdGetEx,
		"GETRANGE": cmdGetRange, "SUBSTR": cmdGetRange, "SETRANGE": cmdSetRange, "INCRBYFLOAT": cmdIncrFloat,
		"LSET": cmdLSet, "LINSERT": cmdLInsert, "LTRIM": cmdLTrim, "LREM": cmdLRem, "LPOS": cmdLPos,
		"LMOVE": cmdLMove, "RPOPLPUSH": cmdRPopLPush, "LMPOP": cmdLMPop,
		"LPUSHX":  func(s *Store, a []string) (any, error) { return pushX(s, a, true) },
		"RPUSHX":  func(s *Store, a []string) (any, error) { return pushX(s, a, false) },
		"HINCRBY": cmdHIncrBy, "HINCRBYFLOAT": cmdHIncrByFloat, "HMGET": cmdHMGet, "HMSET": cmdHMSet,
		"HSETNX": cmdHSetNX, "HSTRLEN": cmdHStrlen, "HRANDFIELD": cmdHRandField,
		"SMOVE": cmdSMove, "SPOP": func(s *Store, a []string) (any, error) { return randomSet(s, a, true) },
		"SRANDMEMBER": func(s *Store, a []string) (any, error) { return randomSet(s, a, false) },
		"SMISMEMBER":  cmdSMIsMember,
		"SINTERSTORE": func(s *Store, a []string) (any, error) { return setStore(a, s.SInterStore) },
		"SUNIONSTORE": func(s *Store, a []string) (any, error) { return setStore(a, s.SUnionStore) },
		"SDIFFSTORE":  func(s *Store, a []string) (any, error) { return setStore(a, s.SDiffStore) },
		"SINTERCARD":  cmdSInterCard, "RENAME": cmdRename, "RENAMENX": cmdRenameNX, "COPY": cmdCopy,
		"TOUCH": cmdTouch, "UNLINK": cmdUnlink, "RANDOMKEY": cmdRandomKey,
	} {
		dispatchTable[name] = h
	}
}
func replyInt(n int, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	return int64(n), nil
}
func replyBool(b bool, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	if b {
		return int64(1), nil
	}
	return int64(0), nil
}
func replyOK(err error) (any, error) {
	if err != nil {
		return nil, err
	}
	return SimpleString("OK"), nil
}
func replyOpt(v string, ok bool, err error) (any, error) {
	if err != nil || !ok {
		return nil, err
	}
	return v, nil
}
func replyStrings(v []string, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	return toStringSlice(v), nil
}
func replyNullable(v []*string) []any {
	out := make([]any, len(v))
	for i, x := range v {
		if x != nil {
			out[i] = *x
		}
	}
	return out
}

func parseExpiry(unit, raw, command string) (time.Duration, time.Time, error) {
	n, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, time.Time{}, ErrNotInteger
	}
	invalid := fmt.Errorf("ERR invalid expire time in '%s' command", command)
	if n <= 0 {
		return 0, time.Time{}, invalid
	}
	switch strings.ToUpper(unit) {
	case "EXAT":
		return 0, time.Unix(n, 0), nil
	case "PXAT":
		return 0, time.UnixMilli(n), nil
	case "EX", "PX":
		u := time.Millisecond
		if strings.EqualFold(unit, "EX") {
			u = time.Second
		}
		if n > math.MaxInt64/int64(u) {
			return 0, time.Time{}, invalid
		}
		return time.Duration(n) * u, time.Time{}, nil
	}
	return 0, time.Time{}, ErrSyntax
}
func cmdMSet(s *Store, a []string) (any, error)   { return replyOK(s.MSet(a...)) }
func cmdMSetNX(s *Store, a []string) (any, error) { return replyBool(s.MSetNX(a...)) }
func cmdMGet(s *Store, a []string) (any, error) {
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	return replyNullable(s.MGet(a...)), nil
}
func cmdSetExpiry(s *Store, a []string) (any, error) { return setExpiry(s, a, "EX", "setex") }
func setExpiry(s *Store, a []string, unit, command string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	d, _, err := parseExpiry(unit, a[1], command)
	if err != nil {
		return nil, err
	}
	s.Set(a[0], a[2], SetOptions{PX: d})
	return SimpleString("OK"), nil
}
func cmdSetNX(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	return replyBool(s.SetNX(a[0], a[1]))
}
func cmdGetDel(s *Store, a []string) (any, error) {
	if len(a) != 1 {
		return nil, ErrWrongArgs
	}
	return replyOpt(s.GetDel(a[0]))
}
func cmdGetEx(s *Store, a []string) (any, error) {
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	var o GetExOptions
	switch len(a) {
	case 1:
	case 2:
		if !strings.EqualFold(a[1], "PERSIST") {
			return nil, ErrSyntax
		}
		o.Persist = true
	case 3:
		d, at, err := parseExpiry(a[1], a[2], "getex")
		if err != nil {
			return nil, err
		}
		o.PX, o.At = d, at
	default:
		return nil, ErrSyntax
	}
	return replyOpt(s.GetEx(a[0], o))
}
func cmdGetRange(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	start, e := strconv.Atoi(a[1])
	stop, f := strconv.Atoi(a[2])
	if e != nil || f != nil {
		return nil, ErrNotInteger
	}
	return s.GetRange(a[0], start, stop)
}
func cmdSetRange(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.Atoi(a[1])
	if e != nil {
		return nil, ErrNotInteger
	}
	return replyInt(s.SetRange(a[0], n, a[2]))
}
func cmdIncrFloat(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	d, e := strconv.ParseFloat(a[1], 64)
	if e != nil {
		return nil, ErrNotFloat
	}
	v, e := s.IncrByFloat(a[0], d)
	if e != nil {
		return nil, e
	}
	return formatFloatHuman(v), nil
}
func cmdLSet(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	i, e := strconv.Atoi(a[1])
	if e != nil {
		return nil, ErrNotInteger
	}
	return replyOK(s.LSet(a[0], i, a[2]))
}
func cmdLInsert(s *Store, a []string) (any, error) {
	if len(a) != 4 {
		return nil, ErrWrongArgs
	}
	before := strings.EqualFold(a[1], "BEFORE")
	if !before && !strings.EqualFold(a[1], "AFTER") {
		return nil, ErrSyntax
	}
	return replyInt(s.LInsert(a[0], before, a[2], a[3]))
}
func cmdLTrim(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	start, e := strconv.Atoi(a[1])
	stop, f := strconv.Atoi(a[2])
	if e != nil || f != nil {
		return nil, ErrNotInteger
	}
	return replyOK(s.LTrim(a[0], start, stop))
}
func cmdLRem(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.Atoi(a[1])
	if e != nil {
		return nil, ErrNotInteger
	}
	if n == math.MinInt {
		n = -math.MaxInt
	}
	return replyInt(s.LRem(a[0], n, a[2]))
}
func cmdLPos(s *Store, a []string) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	rank, count := 1, 1
	array := false
	for i := 2; i < len(a); i += 2 {
		if i+1 >= len(a) {
			return nil, ErrSyntax
		}
		n, e := strconv.Atoi(a[i+1])
		if e != nil {
			return nil, ErrNotInteger
		}
		switch strings.ToUpper(a[i]) {
		case "RANK":
			if n == 0 || n == math.MinInt {
				return nil, ErrOutOfRange
			}
			rank = n
		case "COUNT":
			if n < 0 {
				return nil, ErrOutOfRange
			}
			count = n
			array = true
		default:
			return nil, ErrSyntax
		}
	}
	v, e := s.LPos(a[0], a[1], rank, count)
	if e != nil {
		return nil, e
	}
	if array {
		out := make([]any, len(v))
		for i, n := range v {
			out[i] = int64(n)
		}
		return out, nil
	}
	if len(v) == 0 {
		return nil, nil
	}
	return int64(v[0]), nil
}
func parseListEnd(a string) (ListEnd, error) {
	switch strings.ToUpper(a) {
	case "LEFT":
		return ListLeft, nil
	case "RIGHT":
		return ListRight, nil
	default:
		return ListLeft, ErrSyntax
	}
}
func cmdLMove(s *Store, a []string) (any, error) {
	if len(a) != 4 {
		return nil, ErrWrongArgs
	}
	from, e := parseListEnd(a[2])
	to, f := parseListEnd(a[3])
	if e != nil || f != nil {
		return nil, ErrSyntax
	}
	return replyOpt(s.LMove(a[0], a[1], from, to))
}
func cmdRPopLPush(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	return replyOpt(s.RPopLPush(a[0], a[1]))
}
func cmdLMPop(s *Store, a []string) (any, error) {
	if len(a) < 3 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.Atoi(a[0])
	if e != nil || n < 1 || n > len(a)-2 {
		return nil, ErrSyntax
	}
	end, e := parseListEnd(a[n+1])
	if e != nil {
		return nil, e
	}
	count := 1
	if len(a) != n+2 {
		if len(a) != n+4 || !strings.EqualFold(a[n+2], "COUNT") {
			return nil, ErrSyntax
		}
		count, e = strconv.Atoi(a[n+3])
		if e != nil || count < 1 {
			return nil, ErrOutOfRange
		}
	}
	dir := DirLeft
	if end == ListRight {
		dir = DirRight
	}
	key, v, ok, e := s.LMPop(dir, count, a[1:n+1]...)
	if e != nil || !ok {
		return nil, e
	}
	return []any{key, toStringSlice(v)}, nil
}
func pushX(s *Store, a []string, left bool) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	if left {
		return replyInt(s.LPushX(a[0], a[1:]...))
	}
	return replyInt(s.RPushX(a[0], a[1:]...))
}
func cmdHIncrBy(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.ParseInt(a[2], 10, 64)
	if e != nil {
		return nil, ErrNotInteger
	}
	return s.HIncrBy(a[0], a[1], n)
}
func cmdHIncrByFloat(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	d, e := strconv.ParseFloat(a[2], 64)
	if e != nil {
		return nil, ErrNotFloat
	}
	v, e := s.HIncrByFloat(a[0], a[1], d)
	if e != nil {
		return nil, e
	}
	return formatFloatHuman(v), nil
}
func cmdHMGet(s *Store, a []string) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	it, e := s.hashItem(a[0], false)
	if e != nil {
		return nil, e
	}
	out := make([]any, len(a)-1)
	if it != nil {
		for i, f := range a[1:] {
			if v, ok := it.hash[f]; ok {
				out[i] = v
			}
		}
	}
	return out, nil
}
func cmdHMSet(s *Store, a []string) (any, error) {
	if len(a) < 3 || len(a)%2 == 0 {
		return nil, ErrWrongArgs
	}
	_, e := s.HSet(a[0], a[1:]...)
	return replyOK(e)
}
func cmdHSetNX(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	return replyBool(s.HSetNX(a[0], a[1], a[2]))
}
func cmdHStrlen(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	return replyInt(s.HStrlen(a[0], a[1]))
}
func cmdHRandField(s *Store, a []string) (any, error) {
	if len(a) < 1 || len(a) > 3 {
		return nil, ErrWrongArgs
	}
	n := 1
	withValues := false
	if len(a) > 1 {
		var e error
		n, e = strconv.Atoi(a[1])
		if e != nil || n == math.MinInt {
			return nil, ErrNotInteger
		}
	}
	if len(a) == 3 {
		if !strings.EqualFold(a[2], "WITHVALUES") {
			return nil, ErrSyntax
		}
		withValues = true
	}
	// The negative-count form can repeat an arbitrary number of fields;
	// bound the single-response allocation in this in-memory implementation.
	if n < -1000000 {
		return nil, ErrOutOfRange
	}
	v, e := s.HRandField(a[0], n, withValues)
	if e != nil {
		return nil, e
	}
	if len(a) > 1 {
		return toStringSlice(v), nil
	}
	if len(v) == 0 {
		return nil, nil
	}
	return v[0], nil
}
func cmdSMove(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	return replyBool(s.SMove(a[0], a[1], a[2]))
}
func randomSet(s *Store, a []string, pop bool) (any, error) {
	if len(a) < 1 || len(a) > 2 {
		return nil, ErrWrongArgs
	}
	n := 1
	if len(a) == 2 {
		var e error
		n, e = strconv.Atoi(a[1])
		if e != nil || n < -1000000 {
			return nil, ErrNotInteger
		}
		if pop && n < 0 {
			return nil, ErrOutOfRange
		}
	}
	var v []string
	var e error
	if pop {
		v, e = s.SPop(a[0], n)
	} else {
		v, e = s.SRandMember(a[0], n)
	}
	if e != nil {
		return nil, e
	}
	if len(a) == 2 {
		return toStringSlice(v), nil
	}
	if len(v) == 0 {
		return nil, nil
	}
	return v[0], nil
}
func cmdSMIsMember(s *Store, a []string) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	v, e := s.SMIsMember(a[0], a[1:]...)
	if e != nil {
		return nil, e
	}
	out := make([]any, len(v))
	for i, b := range v {
		n, _ := replyBool(b, nil)
		out[i] = n
	}
	return out, nil
}
func setStore(a []string, op func(string, ...string) (int, error)) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	return replyInt(op(a[0], a[1:]...))
}
func cmdSInterCard(s *Store, a []string) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.Atoi(a[0])
	if e != nil || n < 1 || n > len(a)-1 {
		return nil, ErrSyntax
	}
	limit := 0
	if len(a) != n+1 {
		if len(a) != n+3 || !strings.EqualFold(a[n+1], "LIMIT") {
			return nil, ErrSyntax
		}
		limit, e = strconv.Atoi(a[n+2])
		if e != nil || limit < 0 {
			return nil, ErrOutOfRange
		}
	}
	return replyInt(s.SInterCard(limit, a[1:n+1]...))
}
func cmdRename(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	return replyOK(s.Rename(a[0], a[1]))
}
func cmdRenameNX(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	return replyBool(s.RenameNX(a[0], a[1]))
}
func cmdCopy(s *Store, a []string) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	replace := false
	if len(a) == 3 && strings.EqualFold(a[2], "REPLACE") {
		replace = true
	} else if len(a) != 2 {
		return nil, ErrSyntax
	}
	return replyBool(s.Copy(a[0], a[1], replace))
}
func cmdTouch(s *Store, a []string) (any, error) {
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	return int64(s.Touch(a...)), nil
}
func cmdUnlink(s *Store, a []string) (any, error) {
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	return int64(s.Unlink(a...)), nil
}
func cmdRandomKey(s *Store, a []string) (any, error) {
	if len(a) != 0 {
		return nil, ErrWrongArgs
	}
	v, ok := s.RandomKey()
	return replyOpt(v, ok, nil)
}

func cmdPing(s *Store, a []string) (any, error) {
	if len(a) == 0 {
		return SimpleString("PONG"), nil
	}
	if len(a) == 1 {
		return a[0], nil
	}
	return nil, ErrWrongArgs
}
func cmdEcho(s *Store, a []string) (any, error) {
	if len(a) != 1 {
		return nil, ErrWrongArgs
	}
	return a[0], nil
}
func cmdSelect(s *Store, a []string) (any, error) {
	if len(a) != 1 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.Atoi(a[0])
	if e != nil {
		return nil, ErrNotInteger
	}
	if n != 0 {
		return nil, ErrOutOfRange
	}
	return SimpleString("OK"), nil
}

func expireCommand(s *Store, a []string, milli, absolute bool) (any, error) {
	if len(a) < 2 {
		return nil, ErrWrongArgs
	}
	n, e := strconv.ParseInt(a[1], 10, 64)
	if e != nil {
		return nil, ErrNotInteger
	}
	nx, xx, gt, lt := false, false, false, false
	for _, opt := range a[2:] {
		switch strings.ToUpper(opt) {
		case "NX":
			nx = true
		case "XX":
			xx = true
		case "GT":
			gt = true
		case "LT":
			lt = true
		default:
			return nil, ErrSyntax
		}
	}
	if nx && (xx || gt || lt) || gt && lt {
		return nil, ErrSyntax
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	var at time.Time
	if absolute {
		if milli {
			at = time.UnixMilli(n)
		} else {
			at = time.Unix(n, 0)
		}
	} else if n <= 0 {
		at = now
	} else {
		u := time.Second
		if milli {
			u = time.Millisecond
		}
		if n > math.MaxInt64/int64(u) {
			return nil, ErrNotInteger
		}
		at = now.Add(time.Duration(n) * u)
	}
	it := s.getLive(a[0])
	if it == nil {
		return int64(0), nil
	}
	has := it.hasTTL()
	if nx && has || xx && !has || gt && (!has || !at.After(it.expireAt)) || lt && has && !at.Before(it.expireAt) {
		return int64(0), nil
	}
	if !at.After(now) {
		delete(s.data, a[0])
	} else {
		it.expireAt = at
	}
	return int64(1), nil
}
func expireTimeCommand(s *Store, a []string, milli bool) (any, error) {
	if len(a) != 1 {
		return nil, ErrWrongArgs
	}
	at, code := s.ExpireTime(a[0])
	switch code {
	case TTLNoKey:
		return int64(-2), nil
	case TTLNoExpiry:
		return int64(-1), nil
	}
	if milli {
		return at.UnixMilli(), nil
	}
	return at.Unix(), nil
}
func cmdObject(s *Store, a []string) (any, error) {
	if len(a) != 2 {
		return nil, ErrWrongArgs
	}
	switch strings.ToUpper(a[0]) {
	case "ENCODING":
		v, ok := s.ObjectEncoding(a[1])
		return replyOpt(v, ok, nil)
	case "REFCOUNT":
		v, ok := s.ObjectRefCount(a[1])
		if !ok {
			return nil, nil
		}
		return v, nil
	case "IDLETIME":
		v, ok := s.ObjectIdleTime(a[1])
		if !ok {
			return nil, nil
		}
		return v, nil
	default:
		return nil, ErrSyntax
	}
}
func cmdSort(s *Store, a []string) (any, error) {
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	var o SortOptions
	store := false
	dst := ""
	for i := 1; i < len(a); i++ {
		switch strings.ToUpper(a[i]) {
		case "ALPHA":
			o.Alpha = true
		case "ASC":
			o.Desc = false
		case "DESC":
			o.Desc = true
		case "LIMIT":
			if i+2 >= len(a) {
				return nil, ErrSyntax
			}
			start, e := strconv.Atoi(a[i+1])
			count, f := strconv.Atoi(a[i+2])
			if e != nil || f != nil {
				return nil, ErrNotInteger
			}
			o.Limit, o.Offset, o.Count = true, start, count
			i += 2
		case "STORE":
			if i+1 >= len(a) {
				return nil, ErrSyntax
			}
			store, dst = true, a[i+1]
			i++
		default:
			return nil, ErrSyntax
		}
	}
	if store {
		return replyInt(s.SortStore(dst, a[0], o))
	}
	return replyStrings(s.Sort(a[0], o))
}
func scanCommand(s *Store, a []string, kind string) (any, error) {
	key := ""
	if kind != "" {
		if len(a) < 1 {
			return nil, ErrWrongArgs
		}
		key = a[0]
		a = a[1:]
	}
	if len(a) < 1 {
		return nil, ErrWrongArgs
	}
	cursor, e := strconv.ParseUint(a[0], 10, 64)
	if e != nil {
		return nil, ErrNotInteger
	}
	pattern := ""
	count := 10
	for i := 1; i < len(a); i += 2 {
		if i+1 >= len(a) {
			return nil, ErrSyntax
		}
		switch strings.ToUpper(a[i]) {
		case "MATCH":
			pattern = a[i+1]
		case "COUNT":
			count, e = strconv.Atoi(a[i+1])
			if e != nil || count < 1 {
				return nil, ErrSyntax
			}
		default:
			return nil, ErrSyntax
		}
	}
	var n uint64
	var vals []string
	switch kind {
	case "":
		r := s.Scan(cursor, pattern, count)
		n, vals = r.Cursor, r.Keys
	case "H":
		r, e := s.HScan(key, cursor, pattern, count)
		if e != nil {
			return nil, e
		}
		n, vals = r.Cursor, r.Pairs
	case "S":
		r, e := s.SScan(key, cursor, pattern, count)
		if e != nil {
			return nil, e
		}
		n, vals = r.Cursor, r.Keys
	case "Z":
		r, e := s.ZScan(key, cursor, pattern, count)
		if e != nil {
			return nil, e
		}
		n, vals = r.Cursor, r.Pairs
	}
	return []any{strconv.FormatUint(n, 10), toStringSlice(vals)}, nil
}
func scoreRange(min, max string) (ScoreRange, error) {
	x, xe, e := parseScoreBound(min)
	y, ye, f := parseScoreBound(max)
	if e != nil || f != nil || math.IsNaN(x) || math.IsNaN(y) {
		return ScoreRange{}, ErrNotFloat
	}
	return ScoreRange{Min: x, Max: y, MinExclusive: xe, MaxExclusive: ye}, nil
}
func cmdZIncrBy(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	d, e := strconv.ParseFloat(a[1], 64)
	if e != nil || math.IsNaN(d) {
		return nil, ErrNotFloat
	}
	v, e := s.ZIncrBy(a[0], d, a[2])
	if e != nil {
		return nil, e
	}
	return formatFloat(v), nil
}
func cmdZCount(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	r, e := scoreRange(a[1], a[2])
	if e != nil {
		return nil, e
	}
	return replyInt(s.ZCount(a[0], r))
}
func zpopCommand(s *Store, a []string, max bool) (any, error) {
	if len(a) < 1 || len(a) > 2 {
		return nil, ErrWrongArgs
	}
	n := 1
	var e error
	if len(a) == 2 {
		n, e = strconv.Atoi(a[1])
		if e != nil || n < 0 {
			return nil, ErrOutOfRange
		}
	}
	var v []ZMember
	if max {
		v, e = s.ZPopMax(a[0], n)
	} else {
		v, e = s.ZPopMin(a[0], n)
	}
	if e != nil {
		return nil, e
	}
	return zmembersReply(v, true), nil
}
func cmdZRemRangeByRank(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	start, e := strconv.Atoi(a[1])
	stop, f := strconv.Atoi(a[2])
	if e != nil || f != nil {
		return nil, ErrNotInteger
	}
	return replyInt(s.ZRemRangeByRank(a[0], start, stop))
}
func cmdZRemRangeByScore(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	r, e := scoreRange(a[1], a[2])
	if e != nil {
		return nil, e
	}
	return replyInt(s.ZRemRangeByScore(a[0], r))
}
func lexRange(min, max string) (LexRange, error) {
	var r LexRange
	if min == "-" {
		r.MinInf = true
	} else if len(min) > 0 && (min[0] == '[' || min[0] == '(') {
		r.Min = min[1:]
		r.MinExclusive = min[0] == '('
	} else {
		return r, ErrSyntax
	}
	if max == "+" {
		r.MaxInf = true
	} else if len(max) > 0 && (max[0] == '[' || max[0] == '(') {
		r.Max = max[1:]
		r.MaxExclusive = max[0] == '('
	} else {
		return r, ErrSyntax
	}
	return r, nil
}
func zlexCommand(s *Store, a []string, rev bool) (any, error) {
	if len(a) < 3 {
		return nil, ErrWrongArgs
	}
	min, max := a[1], a[2]
	if rev {
		min, max = max, min
	}
	r, e := lexRange(min, max)
	if e != nil {
		return nil, e
	}
	if len(a) == 3 {
		if rev {
			return replyStrings(s.ZRevRangeByLex(a[0], r))
		}
		return replyStrings(s.ZRangeByLex(a[0], r))
	}
	if len(a) != 6 || !strings.EqualFold(a[3], "LIMIT") {
		return nil, ErrSyntax
	}
	offset, e := strconv.Atoi(a[4])
	count, f := strconv.Atoi(a[5])
	if e != nil || f != nil {
		return nil, ErrNotInteger
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return replyStrings(s.zrangeextByLex(a[0], r, rev, offset, count))
}
func cmdZLexCount(s *Store, a []string) (any, error) {
	if len(a) != 3 {
		return nil, ErrWrongArgs
	}
	r, e := lexRange(a[1], a[2])
	if e != nil {
		return nil, e
	}
	return replyInt(s.ZLexCount(a[0], r))
}
func cmdZRangeStore(s *Store, a []string) (any, error) {
	if len(a) < 4 || len(a) > 5 {
		return nil, ErrWrongArgs
	}
	start, e := strconv.Atoi(a[2])
	stop, f := strconv.Atoi(a[3])
	if e != nil || f != nil {
		return nil, ErrNotInteger
	}
	rev := false
	if len(a) == 5 {
		if !strings.EqualFold(a[4], "REV") {
			return nil, ErrSyntax
		}
		rev = true
	}
	return replyInt(s.ZRangeStore(a[0], a[1], start, stop, rev))
}
func cmdZRevRangeByScore(s *Store, a []string) (any, error) {
	if len(a) < 3 {
		return nil, ErrWrongArgs
	}
	r, e := scoreRange(a[2], a[1])
	if e != nil {
		return nil, e
	}
	with := false
	offset, count := 0, -1
	for i := 3; i < len(a); i++ {
		switch strings.ToUpper(a[i]) {
		case "WITHSCORES":
			with = true
		case "LIMIT":
			if i+2 >= len(a) {
				return nil, ErrSyntax
			}
			var f error
			offset, e = strconv.Atoi(a[i+1])
			count, f = strconv.Atoi(a[i+2])
			if e != nil || f != nil {
				return nil, ErrNotInteger
			}
			i += 2
		default:
			return nil, ErrSyntax
		}
	}
	v, e := s.ZRevRangeByScoreLimit(a[0], r, offset, count)
	if e != nil {
		return nil, e
	}
	return zmembersReply(v, with), nil
}
