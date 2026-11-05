# Proposals in Artifacts

A proposal is a quote a team sends a client, as one page: the title, who it is for (company, contact, email), the
day it stands until, an opening note, sections (the scope, the timeline, the terms) and a price table — each line
an item with its quantity, unit price and amount — with the subtotal, discount, tax and total under it. Artifacts
adds the numbers up; you never type a total.

The client accepts it on its **published page**, without an account: they type their name, title and email, tick
that they accept, and click Accept. Artifacts keeps who accepted, when, the total and the exact version they saw.
A proposal **linked to a deal** — a record of a CRM database in the same space — sets that deal's stage (its
choice field, "Won" by default) when it is accepted, so the database and any Kanban board on it move at once.
Once accepted, a proposal's terms no longer change; `create_proposal` with `copy_of` starts a new version.

Tools: `create_proposal`, `read_proposal`, `update_proposal`, `render_proposal` (screenshots and checks),
`comment` with `clause` (a section or a price line), and `publish_item` / `unpublish_item` for its page. Every
proposal tool answers with `checks`: what to fix before the client sees it.

## How the client accepts

1. The proposal is published: the owner clicks Publish in the top bar, or you call `publish_item` when the person
   asks you to (on the space owner's say). It has a page at its own address; the person sends that link.
2. The client opens the link, signed out. Under the price table they type their full name, title (optional) and
   email, tick that they accept, and click Accept proposal.
3. Artifacts refuses it when the last day (`valid_until`) has passed, or when someone accepted it already: one
   acceptance per proposal.
4. It keeps who accepted, their email, when, the total, and the published version they saw. `read_proposal`
   shows it under `accepted`; the page shows it to everyone.
5. The linked deal takes its new value ("Won"), so the CRM and its Kanban board move. Nobody is emailed.

The page shows the version published last. After a change, `read_proposal` says `published_is_current: false`
and the client still sees (and accepts) the old one until it is published again.

## The order of work

1. **Know the deal.** Read the CRM (`list_records`, with `pages: true` for its notes) and anything in the space
   about this client: what they asked for, how many seats or hours, the price list, the date they want to start.
   Every number on the proposal comes from there or from the person; never invent a price, a discount or a date.
2. **Make it** with `create_proposal`: the title ("Fleet plan for Redfern Logistics"), `client`, `intro`,
   `sections`, `lines`, `currency`, `valid_until`, and `deal` when there is a CRM record for it.
3. **Check it** with `render_proposal` and fix every check.
4. **Hand it over**: tell the person it is ready. When they ask you to send or publish it, `publish_item` and give
   them the link; otherwise tell them Publish in the top bar gives it.

## What makes it professional

- **Title**: what the client gets, with their name. Not "Proposal" or "Quote v2".
- **Intro**: two to four sentences addressed to the client, about their problem and what this proposal does about
  it. Their words where you have them (from the deal's notes). No greeting padding, no praise of your company.
- **Sections**, in the order a buyer reads: what they get (scope), how and when (timeline, onboarding), then the
  terms (payment, renewal, cancellation). The price table comes after the sections on its own; never repeat the
  prices in a section. Three to five sections. Short paragraphs and lists; a section that would say nothing is left
  out.
- **Price lines**: one line per thing the client buys, named as they would name it ("Team plan, 120 seats"), the
  `unit` saying what one is ("seat / year", "session"), and a `description` for what is included. A free item is a
  line at 0 only when showing it matters ("Onboarding sessions, included").
- **Discount and tax**: only when the person or the deal says so. The discount applies to the subtotal; the tax to
  the subtotal after the discount.
- **valid_until**: always. Two to four weeks from today unless the deal says otherwise.
- **Deal**: link it whenever the CRM has a record for this client. `field` defaults to a choice field named Stage
  or Status, and `value` to the choice "Won"; name them when the CRM uses other words ("Closed won").

## Changing it

`update_proposal` changes only what you give: `change_lines` with a line's id and the parts that change,
`add_lines` with `after` to put one in place, `order_lines` with every id once. The same for sections. A published
proposal shows the client the version published last: after a change, publish it again (`publish_item`, when the
person asks) or tell them to.

- **It expired** before the client accepted: set a new `valid_until` and publish it again; the same link works.
- **The client accepted** and the deal changes (more seats, a renewal): an accepted proposal refuses changes.
  `create_proposal` with `copy_of` (its id) and a new title starts a new version with its terms and deal; give only
  what changes (sections or lines given replace all of them), then publish the new one — it has its own link.

## Comments

People comment on a section or a price line; you read them with `list_comments` and answer where they are with
`reply_comment`. To comment yourself, give `clause` — the section's or line's id from `read_proposal`.

## Checks

Every proposal tool lists what to fix: no client, no price lines, a total of 0, an empty section, no
`valid_until` or one that has passed (the client can no longer accept), a linked deal whose database or record is
gone, not published yet, and changed since it was published.
