# Let the workers of flow 1 run on the command line

**What changed:** flow 1 has a `permissions` setting, mode `auto` with Bash, Edit, Write, Read, Glob, Grep and Agent allowed, so a `claude -p`
worker can edit and run commands; the log records the decision and the start of step 2.

**Why and who asked:** the desktop app refuses to start a session on a turn that a worker's end began, so the next step falls back to the
command line, which refuses every tool without this setting; the owner asked for it.

**What it leaves to do:** nothing.
