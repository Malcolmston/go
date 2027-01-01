# Deliberate API scope and deviations

Stringify uses deterministic lexical order instead of JavaScript insertion order and accepts explicit maps rather than arbitrary JS objects. Leading prototype-related section/key paths (__proto__, constructor, prototype) are ignored; numeric values in parsed input remain text, matching npm ini defaults. Unsupported exotic JS objects are not represented. Scope excludes custom delimiter/multiline dialect behavior.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
