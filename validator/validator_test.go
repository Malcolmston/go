package validator

import "testing"

func TestValidate(t *testing.T) {
	if !IsEmail("a+b@example.com") || IsEmail("a..b@test.org") || !IsIP("::1") || IsIP("256.1.1.1") || !IsUUID("550e8400-e29b-41d4-a716-446655440000") || !IsHexColor("#aabbcc") {
		t.Fatal("formats")
	}
}
func TestPredicates(t *testing.T) {
	if !IsInt("+001") || IsInt("1.0") || !IsNumeric("-.2") || IsNumeric("a") || !IsJSON("[1]") || IsJSON("1") || !IsLength("😀", 1, 1) || !Contains("abc", "bc") || Equals("A", "a") {
		t.Fatal("predicates")
	}
}
