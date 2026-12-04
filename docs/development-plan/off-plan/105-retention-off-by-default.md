# Turn the deletion after the retention period off by default

**What changed:** `RETENTION_ENABLED` defaults to `false` (it was `true`), in the configuration, `.env.example`, the product specification
(publishing, deletion after the retention period), the unit and end-to-end tests and a changelog fragment. Published posts stay in their
channels until the owner turns the switch on or takes a post down with `/delete`.

**Why and who asked:** the owner, on 2026-12-04, during the preparation of the acceptance run 6.4. The GitHub environment `production` and the
VM's environment file were set to `RETENTION_ENABLED=false` the same day; the owner's local `.env.production` is the owner's to change.

**What it leaves to do:** 6.4's checklist and phase 6's exit criteria name a deletion after a shortened retention period; with the switch off on
the VM, that check needs the switch turned on for the run, or the checklist changed.
