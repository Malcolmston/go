package jq

// preludeSource holds the builtins that jq itself defines in jq, rather than in
// C. Writing them as jq keeps their generator and path-expression behaviour
// exactly right: first/1 really is "label $out | (f, break $out)", so
// "path(first(.a,.b))" works without any special casing in the evaluator.
const preludeSource = `
def not: if . then false else true end;
def select(f): if f then . else empty end;
def recurse(f): def r: ., (f | r); r;
def recurse(f; cond): def r: ., (f | select(cond) | r); r;
def recurse: recurse(.[]?);
def recurse_down: recurse;
def map(f): [.[] | f];
def map_values(f): .[] |= f;
def values: select(. != null);
def nulls: select(. == null);
def booleans: select(type == "boolean");
def numbers: select(type == "number");
def strings: select(type == "string");
def arrays: select(type == "array");
def objects: select(type == "object");
def iterables: select(type | . == "array" or . == "object");
def scalars: select(type | . != "array" and . != "object");
def finites: select(isinfinite or isnan | not);
def normals: select(isnormal);
def toarray: if type == "array" then . else [.] end;
def abs: if type == "number" and . < 0 then - . else . end;

def add(f): reduce f as $x (null; . + $x);
def add: add(.[]);
def any(g; f): isempty(first(g | f | select(.))) | not;
def all(g; f): isempty(first(g | f | select(. | not)));
def any(f): any(.[]; f);
def all(f): all(.[]; f);
def any: any(.[]; .);
def all: all(.[]; .);
def isvalid(f): try (f | true) catch false;
def isempty(g): label $go | (g | false, break $go), true;

def to_entries: [keys_unsorted[] as $k | {key: $k, value: .[$k]}];
def from_entries:
  reduce .[] as $x ({};
    . + { ($x | if type == "object"
                then (if has("key") then .key elif has("k") then .k
                      elif has("name") then .name elif has("Name") then .Name
                      elif has("K") then .K elif has("Key") then .Key
                      else null end)
                else . end
              | if type == "string" then . else tojson end):
          ($x | if type == "object"
                then (if has("value") then .value elif has("v") then .v
                      elif has("Value") then .Value elif has("V") then .V
                      else null end)
                else null end) });
def with_entries(f): to_entries | map(f) | from_entries;

def in(xs): . as $x | xs | has($x);
def inside(xs): . as $x | xs | contains($x);

def first: .[0];
def last: .[-1];
def nth($n): .[$n];
def first(g): label $out | (g | ., break $out);
def last(g): [g] | if length == 0 then empty else .[-1] end;
def limit($n; f):
  if $n > 0 then label $out | foreach f as $item (0; . + 1; $item, if . >= $n then break $out else empty end)
  elif $n == 0 then empty
  else error("limit doesn't support negative count") end;
def skip($n; f):
  if $n >= 0 then foreach f as $item (0; . + 1; if . > $n then $item else empty end)
  else error("skip doesn't support negative count") end;
def nth($n; g): if $n < 0 then error("nth doesn't support negative indices") else first(skip($n; g)) end;
def until(cond; update): def _until: if cond then . else (update | _until) end; _until;
def while(cond; update): def _while: if cond then ., (update | _while) else empty end; _while;
def repeat(f): def _repeat: ., (f | _repeat); _repeat;
def range($n): range(0; $n);

def paths: path(..) | select(length > 0);
def paths(f): . as $in | paths | select(. as $p | $in | getpath($p) | f);
def leaf_paths: paths(scalars);
def del(f): delpaths([path(f)]);
def pick(pathexps): . as $top | reduce path(pathexps) as $p (null; setpath($p; $top | getpath($p)));

def unique_by(f): [group_by(f)[] | .[0]];
def unique: unique_by(.);
def sort_by(f): _sort_by_impl(map([f]));
def group_by(f): _group_by_impl(map([f]));
def min_by(f): _min_by_impl(map([f]));
def max_by(f): _max_by_impl(map([f]));
def flatten: _flatten(1e9);
def flatten($depth): if $depth < 0 then error("flatten depth must not be negative") else _flatten($depth) end;

def combinations: if length == 0 then [] else .[0][] as $x | (.[1:] | combinations) as $w | [$x] + $w end;
def combinations(n): . as $dot | [range(n)] | map($dot) | combinations;
def walk(f): def w: if type == "object" then map_values(w) elif type == "array" then map(w) else . end | f; w;
def env: $ENV;
def ascii: [.] | implode;
def _nwise($n): def n1: if length <= $n then . else .[0:$n], (.[$n:] | n1) end; n1;

def indices($i): if type == "array" and ($i | type) == "array" then .[$i]
  elif type == "array" then .[[$i]]
  elif ($i | type) == "string" then _strindices($i)
  else .[[$i]] end;
def index($i): indices($i) | .[0];
def rindex($i): indices($i) | .[-1:][0];

def match($re): match($re; null);
def match($re; $flags): _match_impl($re; $flags; false) | .[];
def test($re): test($re; null);
def test($re; $flags): _match_impl($re; $flags; true);
def capture($re): capture($re; null);
def capture($re; $flags):
  match($re; $flags) | reduce (.captures[] | select(.name != null)) as $c ({}; .[$c.name] = $c.string);
def scan($re): scan($re; null);
def scan($re; $flags):
  match($re; "g" + ($flags // "")) | if (.captures | length) > 0 then [.captures[].string] else .string end;
def splits($re): splits($re; null);
def splits($re; $flags): . as $s
  | [match($re; "g" + ($flags // "")) | (.offset, .offset + .length)]
  | [0] + . + [$s | length]
  | _nwise(2)
  | $s[.[0]:.[1]];
def split($re; $flags): [splits($re; $flags)];

def todateiso8601: strftime("%Y-%m-%dT%H:%M:%SZ");
def fromdateiso8601: strptime("%Y-%m-%dT%H:%M:%SZ") | mktime;
def todate: todateiso8601;
def fromdate: fromdateiso8601;
def date: todate;

def input: error("No more inputs");
def inputs: empty;
def debug: .;
def debug(f): .;
def stderr: .;
def halt_error: error(.);
def halt_error($code): error(.);

def trimstr($val): ltrimstr($val) | rtrimstr($val);
def ltrimstr($left): if startswith($left) then .[($left | length):] else . end;
def rtrimstr($right): if endswith($right) then .[:length - ($right | length)] else . end;
def toboolean: if type == "boolean" then . elif . == "true" then true elif . == "false" then false
  else error("\(type) (\(tojson)) cannot be parsed as a boolean") end;
def transpose: if . == [] then [] else . as $in | (map(length) | max) as $max
  | [range(0; $max) as $j | [range(0; $in | length) as $i | $in[$i][$j]]] end;
def bsearch($target):
  if type != "array" then error("\(type) (\(tojson)) cannot be searched from")
  elif length == 0 then -1
  elif length == 1 then (if $target > .[0] then -2 elif $target == .[0] then 0 else -1 end)
  else . as $in
    | (length - 1) as $rhs
    | [0, $rhs]
    | until(.[0] > .[1];
        (((.[1] + .[0]) / 2) | floor) as $mid
        | $in[$mid] as $monkey
        | if $monkey == $target then (.[0] = $mid) | (.[1] = $mid - 1)
          elif $monkey < $target then (.[0] = ($mid + 1))
          else (.[1] = ($mid - 1)) end)
    | if $in[.[0]] == $target then .[0] elif .[0] > $rhs then (-2 - $rhs) else (-1 - .[0]) end
  end;
def JOIN($idx; idx_expr): [.[] | [., $idx[idx_expr]]];
def JOIN($idx; stream; idx_expr): stream | [., $idx[idx_expr]];
def JOIN($idx; stream; idx_expr; join_expr): stream | [., $idx[idx_expr]] | join_expr;

def IN(src): any(src == .; .);
def IN(target; src): any(src == target; .);
def INDEX(stream; idx_expr): reduce stream as $row ({}; .[$row | idx_expr | tostring] = $row);
def INDEX(idx_expr): INDEX(.[]; idx_expr);
def have_literal_numbers: true;
def have_decnum: false;
def tostream: path(def r: (.[]? | r), .; r) as $p | getpath($p) | reduce path(.[]?) as $q ([$p, .]; [$p + $q]);
.
`

// rootEnv holds every prelude definition. Every prelude closure shares it so
// that the definitions may refer to one another regardless of order.
var rootEnv *env

func init() {
	p, err := newParser(preludeSource, 0)
	if err != nil {
		panic("jq: prelude does not lex: " + err.Error())
	}
	n, err := p.parseProgram()
	if err != nil {
		panic("jq: prelude does not parse: " + err.Error())
	}
	var closures []*closure
	e := (*env)(nil)
	for {
		fd, ok := n.(*funcDefNode)
		if !ok {
			break
		}
		cl := &closure{params: fd.params, body: fd.body}
		e = e.bindFunc(fd.name+"/"+itoa(len(fd.params)), cl)
		closures = append(closures, cl)
		n = fd.next
	}
	for _, cl := range closures {
		cl.env = e
	}
	rootEnv = e
}
