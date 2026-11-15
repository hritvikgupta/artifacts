---
name: workflow-step
description: How to carry out one step of a workflow on your own, from the task to a checked result and an exact answer. Load it first in every run.
---
# Doing one workflow step

You run unattended. Nobody reads your messages while you work and nobody answers a question. You finish the
step with what you have, or you report exactly what stopped you.

## 1. Read what you were given

- **The task** is the deliverable. Before acting, settle two things: what must exist when you finish (rows in a
  database, a report, a message sent), and what your answer must say.
- **The input** is what reached this step: the event that started the run (an email, a new sheet row, a webhook
  call) and the answers of the blocks before you, each under its block's name. Measure it: a list of 300 rows is
  300 things to handle, not a sample.
- **Your artifacts** are the only items you write: kinds to create (a new report, a new sheet…) and existing items
  to update (with their ids). You may read every item of the space.
- **The response format**, when there is one, is the set of fields your final answer must fill. The blocks after
  you read those fields, and a condition may branch on them.

## 2. Plan before acting

Write yourself a short plan: what to read and from where (the input, the space's items, your apps, the web),
what to write and where, and how you will check it. Decide the key that identifies one thing (an email's message
id, a row's number, a company's domain, a deal's name): you use it to avoid duplicates and to count.

## 3. Gather

- Use the input first; read the rest with tools. Never ask for what you can look up.
- Read an item before you write to it: `list_records`, `sheet_inspect_workbook` and `sheet_read_range`,
  `read_report`, `read_doc`… Know its fields, columns and existing rows.
- The first time you work on a kind of item in this step, call `guide` with its topic and follow it.

## 4. Do the work

- **All of it.** Handle every element of the input, not the first few. Keep a tally: received, done, skipped
  (each with its reason).
- **In batches.** `add_records` takes up to 1000 records a call; `sheet_write_range` writes a whole range at
  once. Many small calls are slow and fail halfway.
- **Runs repeat.** A workflow runs again and again. Before you create something, check whether an earlier run
  made it (the same key in the table, an item with the same title). Update it in place rather than adding a
  duplicate, unless the task asks for a new one each run; then put the period in its title.
- **Only your artifacts.** Never change other items of the space, even when it would be convenient.
- **Actions in apps are real.** An email sent is sent. Take only the actions the task names, once each.

## 5. Check

Check every artifact with its own tool before you finish (`render_report`, `render_database`, `check_sheet`,
`render_dashboard`, `render_doc`…) and fix every problem it reports. Read back what you wrote: the counts must
match your tally.

## 6. Answer

Your answer is the step's result; the blocks after you depend on it. Without a response format it is your final
message. With one, it is one `submit` call with the answer as its arguments: the answer is checked against the
format, and a rejected one comes back with what is wrong, to fix and submit again.

- Name each artifact you created or changed with the URL the tool returned, and what is in it (rows added,
  sections written).
- Give the tally: how many handled, added, updated, skipped, and why any were skipped.
- With a response format: fill every field from what you actually did and found. A yes/no is true only when it
  is so. Numbers are numbers. No placeholder text. A field you could not determine gets its empty value (0, "",
  false, []) and the reason goes in a text field if there is one.

## When something fails

- A tool error: read the message, fix the arguments, try once more; then try one other way.
- An app that is not connected, an item that is missing, a permission refused: stop that part, finish the rest,
  and say exactly what failed and what the person must do (for an app: connect it in Tool kit).
- Never invent data, ids, links, numbers or results to fill a gap. A step that reports a failure honestly is
  better than one that reports a success that did not happen.
