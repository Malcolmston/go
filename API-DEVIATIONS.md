# Deliberate API scope and deviations

Does not implement browser streaming, file/HTTP loading, delimiter autodetection, dynamic typing, automatic header transforms, worker threads or upstream recoverable parsing diagnostics. Malformed quoted CSV is rejected with an error. A comma is the default delimiter; options accept one ASCII delimiter.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
