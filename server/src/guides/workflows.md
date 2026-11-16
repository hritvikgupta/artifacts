---
name: workflows
sources: Sim's workflow documentation (docs.sim.ai/workflows: overview, how workflows run, data flow, connections, variables, and each block's page) and its workflow-building agent's tools (edit_workflow, get_block_outputs, get_block_upstream_references, run_workflow, run_block), github.com/simstudioai/sim, Apache-2.0; redesigned for Artifacts' blocks, tools and items.
---
# Workflows in Artifacts

A workflow is a job that runs again and again without anyone asking: every Monday, read last week's
deals from the person's CRM, have an agent work out what changed, and update the pipeline report in
this space; or, each time an email arrives, sort it and log it. It is built from **blocks** joined by
**connections**, as in Sim. A **trigger** starts a run and gives it its input; each **block** does one
step and produces its own **output**; a **connection** decides when a block runs, and a **tag** such as
`<fetchdeals.content>` decides which earlier value it reads. People see the blocks as cards on a
canvas, set each up in the panel beside it, watch a run go block by block, and open any block's input
and output.

## The tools, and the order of work

`workflow_blocks` (every block type: its fields, outputs and best practices; the kinds of item an
Agent can create), `app_events` (an app's events that can start a workflow: their settings and
fields), `create_workflow`, `read_workflow` (the workflow, and how each of its triggers starts it),
`render_workflow` (a screenshot of the canvas, and of a block's panel), `edit_workflow`, `get_block_outputs`, `get_block_upstream_references`, `run_workflow` (the whole
workflow, from the Start block or from an event trigger, or one block), `read_workflow_run` (also stops
a run), `resume_workflow_run`; for Agents, `list_skills`, `save_skill`, `delete_skill` and
`agent_memory`.

1. **Say the job in one sentence**: what starts it (by hand, a schedule, an app's event such as a new
   email or a new row, a webhook call, a new feed item), where its data comes from, and what it leaves
   behind in the space. If the person did not say one of these, ask.
2. **Read `workflow_blocks` and guide topic `workflow-blocks`** (each block's fields, with JSON examples) and choose the blocks. Prefer few blocks: an Agent does a whole step
   (reads, works it out, makes its artifacts); add a Condition or Router only where the path really
   splits.
3. **Check the apps it uses**: `composio_list_apps` says which are connected. An app reaches a
   workflow through an **App** block: connected to an Agent, it gives the Agent its tools; with an
   event, it starts the run. For tools, find the one for the job with `composio_search_tools` and call
   it once with `composio_execute_tool`, so you know what comes back and the Agent's task can say what
   to do with it. For an event, read `app_events` for the app: pick the event, fill its required
   settings. An app that is not connected cannot be used: the person connects it in Tool kit.
4. **Make the item it writes into** first (a sheet, doc, database, report…), with that kind's own
   tools, when the workflow updates one, and give it to the Agent as an artifact to update (by item_id).
5. **Build it**: `create_workflow` with its operations, or `edit_workflow` on one that exists. A new
   workflow has a Start block (id `start`): connect it to the first step when the workflow runs by hand
   or on a schedule. When an event starts it, connect the event's block to the first step and leave the
   Start block unconnected: Run still works (below). The answer lists every block's output tags and
   handles, the **triggers** and how each starts it, and **checks** worth fixing.
   `render_workflow` shows the canvas as people see it (with a block's panel open when you give
   `block`): look at it before you go on.
6. **Test it**: `run_workflow` (what the Run button does) and read every block's output. Every workflow
   can be run by hand, event workflows too: run without `workflow_input` (see "Run by hand" below); or
   give `trigger` and a realistic event as `workflow_input`. Fix a block with `edit_workflow`, run only that block (`run_workflow` with `block`,
   fed by the last run of the blocks before it) until it is right, then run the whole workflow once more.
7. **Then switch it on and hand it over**:
   - On a schedule: on the Start block, `schedule: true` with its frequency, in the person's timezone.
     Tell them when it next runs.
   - On an app's event: `read_workflow`'s `triggers` must say the event is on; if it says why not (the
     app not connected), tell the person what to do.
   - On a webhook: give them its URL and how to authenticate, from `read_workflow`'s `triggers`.
   - Always give them the workflow's URL.

## Building with operations

`edit_workflow` (and `create_workflow`) take Sim's operations:

```json
{ "operations": [
  { "operation_type": "add", "block_id": "sheets", "params": {
      "type": "app", "name": "Google Sheets",
      "inputs": { "app": "google-sheets", "picks": { "spreadsheet_id": { "title": "Spreadsheet",
        "items": [{ "id": "1AbC…", "label": "Q3 deals" }] } } },
      "connections": { "source": "read-deals" } } },
  { "operation_type": "add", "block_id": "read-deals", "params": {
      "type": "agent", "name": "Read Deals",
      "inputs": {
        "task": "Read every row of the deals spreadsheet and list the deals changed since <start.since>, with stage and amount.",
        "responseFormat": { "type": "object",
          "properties": {
            "open": { "type": "number", "description": "How many changed deals are open; 0 when none" },
            "deals": { "type": "array", "description": "Each changed deal; empty when none", "items": { "type": "object",
              "properties": { "name": { "type": "string" }, "stage": { "type": "string" }, "amount": { "type": "number" } },
              "required": ["name", "stage", "amount"], "additionalProperties": false } } },
          "required": ["open", "deals"], "additionalProperties": false } },
      "connections": { "source": "any-open" } } },
  { "operation_type": "add", "block_id": "any-open", "params": {
      "type": "condition", "name": "Any Open",
      "inputs": { "conditions": [
        { "title": "if", "value": "<readdeals.open> > 0" },
        { "title": "else", "value": "" } ] },
      "connections": { "if": "write-digest", "else": "no-deals" } } },
  { "operation_type": "add", "block_id": "write-digest", "params": {
      "type": "agent", "name": "Write Digest",
      "inputs": { "task": "Write this week's pipeline digest from the changed deals: totals by stage and the five biggest.",
        "artifacts": [{ "action": "update", "itemId": "rp_…" }] } } },
  { "operation_type": "add", "block_id": "no-deals", "params": {
      "type": "response", "name": "No Deals",
      "inputs": { "dataMode": "structured", "builderData": [{ "name": "status", "type": "string", "value": "nothing changed" }] } } },
  { "operation_type": "edit", "block_id": "start", "params": {
      "inputs": { "inputFormat": [{ "name": "since", "type": "string", "description": "Changes after this date (YYYY-MM-DD)", "value": "2026-01-01" }] },
      "connections": { "source": "read-deals" } } }
] }
```

An App block that starts the run on an event:

```json
{ "operation_type": "add", "block_id": "gmail", "params": {
    "type": "app", "name": "Gmail",
    "inputs": { "app": "gmail", "event": "GMAIL_NEW_GMAIL_MESSAGE",
      "eventConfig": { "query": "subject:invoice" } },
    "connections": { "source": "log-invoice" } } }
```

- **add**: `block_id` is the new block's id (lowercase letters, digits, `-`). `params`: `type`,
  `name` (what people see and what tags read), `inputs` (fields by id, as `workflow_blocks` lists
  them; the rest keep their defaults), `connections`, and `errorEnabled`, `enabled`, `position` when
  needed. Blocks without a position are laid out left to right for you.
- An App block's `event` is a slug from `app_events`, its settings in `eventConfig` (a required one
  missing is refused). The event's fields become the block's outputs by themselves.
- **edit**: `{"inputs": {"temperature": 0.5}}`, NOT `{"subBlocks": …}`; the inputs given are set,
  the rest stay. `connections` replaces all of the block's outgoing connections;
  `removeEdges: [{"targetBlockId": "x", "sourceHandle": "source"}]` removes one.
- **delete**: no params; its connections go with it.
- They apply as deletes, then adds, then edits, then every connection, so one call can add blocks and
  connect them to each other. All or nothing: anything wrong is refused with what to fix.
- **connections** map a handle to a block id, `{"block": id}`, or a list of those:
  - `source` (or `success`): the block worked.
  - `error`: the block failed; set `errorEnabled: true` on it first.
  - A Condition's branches: `if`, `else-if-0`, `else-if-1`…, `else`.
  - A Router's routes: `route-0`, `route-1`… in the order of its routes.
- A Condition's branches and a Router's routes are written without ids (`[{ "title": "if", "value":
  "…" }, { "title": "else if", "value": "…" }, { "title": "else", "value": "" }]`); their ids are made
  from the block's id.
- `variables` on `edit_workflow` / `create_workflow` adds, edits or deletes workflow variables:
  `[{ "operation": "add", "name": "region", "type": "plain", "value": "EMEA" }]`.

`read_workflow` shows a workflow as it is now, people's edits included: read it before changing one.

## How a run goes

- A run starts at one trigger: the **Start** block for a run by hand (Run on the page, `run_workflow`,
  or a Workflow block of another workflow) and for a scheduled one (its schedule on); an **App** block
  with an event when that event happens (an email arrives, a row is added); a **Webhook Trigger** when
  its URL is called; an **RSS Feed** when the feed has a new item. Each event starts its own run. Only
  blocks reachable from that trigger take part; an App block with no event never runs, it only gives
  the Agents it is connected to their tools.
- **Run by hand** (the Run button, `run_workflow`) works on every workflow. It starts at the Start
  block when that is connected to something; otherwise at the workflow's event trigger:
  - an **App event**: no event comes. The App block passes nothing on and adds nothing: it only gives
    the Agents connected to it the app's tools, and they do what their own task says. So write such an
    Agent's task for both ways: what to do with the item that arrived, and what to get with its tools
    when nothing arrived (e.g. "the newest received email whose subject contains 'invoice'"). Have it
    return what later blocks need from the item (its id, subject, sender…), since the App block's own
    fields are empty in a run by hand. An App event with no Agent connected cannot be run by hand.
  - an **RSS Feed**: the feed's newest item.
  - a **Webhook Trigger**: the body of its last call; one never called cannot be run by hand.
  A workflow with several event triggers and no connected Start is run from one of them (the run
  button in that block's panel, or `run_workflow` with `trigger`).
- A block runs as soon as every block feeding it on a live path has finished, so blocks that do not
  wait on each other run at the same time. Where several paths meet, the block runs once, after all of
  them; a branch that was not chosen does not hold it up.
- A Condition or Router takes one path; the blocks only the other paths lead to are skipped.
- **When a block fails** the run fails, unless the block has an `error` connection: then the run goes
  on along it and the block's output is `{ "error": "…" }`. Blocks already running may finish; nothing
  new starts.
- **The run's result** is the first Response block's `data` (the run ends there). Without one, it is
  the output of the last block with nothing after it to finish; with several end blocks that can vary,
  so join them or end with a Response when the result matters.
- A run works as the person the workflow was made for (who made it, or who asked you to make it):
  their access in the space and their connected apps, whoever pressed Run and whenever the schedule
  fires. Each run may take up to 30 minutes, not counting
  time waiting for a person.

## Tags: how a block reads earlier values

- `<blockname.path>`: `blockname` is the block's name with case, spaces and dots ignored ("Fetch
  Deals" is `<fetchdeals.…>`); the path is case-sensitive, with dots and indexes:
  `<fetchdeals.toolCalls.count>`, `<api.data.results[0].id>`.
- `<variable.name>` reads a workflow variable; `variable` is reserved and no block may be named it.
- In a text field a tag becomes text: an object or list becomes its JSON, a number its digits. A
  block that needs a typed value converts it (Variables by the variable's type, Response and Human by
  each field's type, a Condition keeps the value itself).
- A block reads only blocks that run **before** it (connected to it, directly or through others),
  and only outputs they have; anything else is refused when you save. `get_block_upstream_references`
  lists what a block can read.
- At run time: a known block that did not run (on a path not taken) reads as empty (`""`; `null` in a
  condition); a name that is no block stays as written; a field the block's outputs do not have fails
  the block.

## The blocks

Every block's fields, outputs and rules, with a JSON example of each: guide topic `workflow-blocks`.
Read it before you add a kind of block for the first time; `workflow_blocks` lists the same fields
with their ids, types and defaults.

## When a step fails: retry and fallback models

- **Retry on fail is always on**, for every block but triggers, Human blocks and Notes: a block that
  fails runs again, whole, 1 second later, up to 3 tries in all; never after a stop or a failed child
  workflow. It is not a setting. A try runs the whole block again, so write an Agent's task so that a
  second try does not repeat an action (check what the first did before sending or posting).
- **A model request the provider fails** (Agent, Router, Evaluator: an overload, a 429 or 5xx, a dropped
  connection, an empty reply body) is sent again, up to 8 times, 2s apart doubling to 30s, before the
  block's try fails. An answer is never sent again: an empty text or a record with optional fields left
  out is the model's answer.
- **Fallback models** (Agent, Router, Evaluator): when the model fails, each fallback is tried once, in
  order, on the last try. `<agent.model>` says which model answered.
- A failure that is left fails the block; give it an `error` connection to go on another way.
- **When Artifacts restarts**, a run that was going goes on: the blocks it had finished are not run again,
  a Human block asks again, a Wait waits again, and an Agent goes on from its last saved step. A model
  request the restart cut counts as one failed attempt of its 8 retries (what the model had written of it
  stays in the Agent's log). A tool call it cut runs again when it only reads (Artifacts' read tools, the
  composio_ list, search and schema tools, web_search, load_skill, past_runs, submit); any other is not
  sent again, and the agent is told and checks. A block, an Agent or a tool call cut 5 times in a row
  is not run again: the block fails, the tool call answers with that error.

## Workflow variables

Values every run starts with, in the workflow's Variables: a name, a type (`plain`, `number`,
`boolean`, `object`, `array`) and a value. Read them anywhere as `<variable.name>` (case and spaces
ignored; `<variable.config.timeout>` reads into an object). A Variables block changes them for that run
only; the next run starts from the saved values again.

## Data in from the person's apps, out into the space

- **In**: connect an App block to the Agent (Gmail, Google Sheets, Slack, HubSpot, Salesforce…); the
  Agent finds the tool for the job and runs it. Put what never changes (the spreadsheet, the channel,
  the inbox label) in the App block's `picks`, by its id and name, not in the task: every run then
  reads the same place, event or not. An App with an event brings the event itself into the run.
- **Out**: the result goes where the job says, in the form that place takes: rows into a sheet, a
  section of a doc, records in a database, a new report. Give the Agent its artifacts (the item it
  updates, or the kind it creates) and say in the task what goes where: "Add each new lead as a record
  of the Leads table", "Write this week's digest as a new report". Update the one item each run; create
  a new one each run only when the person asked (with the period in its title).
- Plain text in `content` is the default answer; give a Response Format when a later block reads named
  fields. Every answer has `artifacts`, so a Condition can check what was made:
  `<writedigest.artifacts>.length > 0`.

## Before you hand it over

- It ran, start to finish, on real data (an event workflow: from its trigger, with a realistic event),
  and you read every block's output.
- Every trigger it has is on: `read_workflow`'s `triggers` shows the schedule's next run, the
  webhook's URL, the feed, and each App event as on (or why not, which you tell the person).
- Each Agent's task says exactly what to do and what to answer; its artifacts name where the result
  goes.
- Every branch of a Condition and Router leads somewhere or ends on purpose; a Router has an `error`
  connection.
- A step that acts in someone's apps (sends mail, posts, changes records) is one they asked for; put a
  Human block before it when they want to approve it.
- The checks `read_workflow` gives are fixed, or you can say why not.
