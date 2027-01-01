# Deliberate API scope and deviations

Does not perform variable expansion, process environment mutation, vault decryption, environment discovery or dotenvx execution. Invalid lines are ignored. The reader limits a single input to 16 MiB.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
