# Stage 1: Intake

Goal: everything the request says, and everything attached to it, is captured in the work item before anyone reasons about it.

1. Pick the id: the card's short id (`trello-ab12cd`), or a slug from the title for chat requests (`chat-edit-my-claim`).
2. Run `new <id> <title> --tier <best guess> --source <chat|trello|obsidian|file>`.
3. Write `work/<id>/request.md`: the request verbatim, who asked, and the link back.
4. Pull every attachment:
   - Trello: description, checklists, comments, every attachment. Download files into `work/<id>/attachments/`. Read images.
   - Figma links: fetch the frames through the host's Figma MCP and save exported PNGs and tokens beside them.
   - Linked docs: fetch and save as Markdown.
   Note anything you couldn't open in `request.md` under **Unreachable**.
5. Set the tier from what you now know (see `../pipeline.md`).

**Done when** `request.md` lists every attachment as saved or unreachable, and the tier is set. Then `stage <id> readiness`.
