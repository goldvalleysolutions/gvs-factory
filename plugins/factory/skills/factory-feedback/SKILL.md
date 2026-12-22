---
name: factory-feedback
description: Records feedback on a factory run so /factory-update can turn it into better rules or skills.
disable-model-invocation: true
argument-hint: "[id] <feedback>"
---

# Feedback

Append to `work/feedback.md` in the factory's state directory (`factory.mjs path` prints it): date, work item (if any), the feedback in the human's words, and the stage it concerns. Record it in telemetry with `telemetry '{"type":"feedback","id":"…"}'`. If the fix is obvious and small, offer `/factory-update` now.
