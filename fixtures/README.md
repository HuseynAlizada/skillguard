# Test fixtures

**Everything in `malicious/` is fake and inert.** These files exist only so the test-suite can
prove that every rule fires. They are never executed:

- every shell script starts with `exit 0`, every Python script with `raise SystemExit(0)`,
  every JS file with `process.exit(0)` — nothing below the first line can run;
- all hostnames use the reserved `.example` TLD and all IPs are in `203.0.113.0/24`
  (TEST-NET-3, never routed on the internet);
- all "secrets" are fake strings that only look like real tokens.

`clean/` contains realistic, legitimate skills that must produce **zero** findings. If you add
a rule, add a positive case to `malicious/` and make sure `clean/` stays clean.
