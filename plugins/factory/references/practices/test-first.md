# Test first

Use for every behaviour change: features, bug fixes, refactors that change behaviour.

1. **Red.** Write one test for one acceptance criterion, through the public interface (API, rendered UI, exported function). Run it. It must fail, and fail for the reason you expect: the behaviour is missing, not a typo or an import error.
2. **Green.** Write the least code that makes it pass. Run the whole affected suite, not just the new test.
3. **Tidy.** Improve names and structure with every test green. Run the suite again.
4. Next criterion.

For a bug, the first test reproduces the bug and goes **red** on the current code. A fix without a test that was red first isn't done.

Code written before its test gets the test written now, run against a reverted change to prove it goes red, then the change restored.

**Done when** every acceptance criterion has a test you saw go red, and the full suite is green.
