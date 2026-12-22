# Root cause

Use whenever something fails unexpectedly: a test, a build, a page, a check.

1. **Reproduce.** Get a command that fails every time. If it's flaky, find what varies (time, order, data, concurrency) before anything else.
2. **Read the evidence.** The full error, the stack trace, the logs. Note the first point where reality differs from what you expected.
3. **Trace back.** Follow the bad value to where it was created. Compare with a working path in the same codebase that does something similar.
4. **One hypothesis.** State it in one sentence. Test it with the smallest experiment: a log line, a narrowed test, a single changed value. Change one thing at a time.
5. **Fix the cause** where the bad value is created, with a test that goes **red** without the fix.

**Two strikes:** two fixes in a row that don't hold mean the model of the problem is wrong. Stop, write down what you know and what you tried, and go back to step 2 with fresh eyes, or report it.

**Done when** the failing command passes, a test guards the cause, and you can say in one sentence why it broke.
