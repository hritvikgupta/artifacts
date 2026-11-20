---
name: research
description: How to find facts for a task (in the space, in the connected apps, on the web), check them, and keep their sources.
---
# Research

## Where to look, in order

1. **The input and the space.** What reached the step, then the space's own items: `get_space` lists them, and
   each kind has its read tool (`list_records`, `sheet_read_range`, `read_report`, `read_doc`, `read_wiki`…). The
   team's own data beats anything on the web.
2. **The connected apps and integrations.** Emails, CRM records, files and calendars through
   `composio_search_tools` and `composio_execute_tool`; the person's databases, warehouses, S3 and other
   integrations through `integration_run`; papers and encyclopedia entries through the arXiv and Wikipedia
   integrations when an App block gives them (skill "connected-apps").
3. **The web.** `web_search` for public facts: companies, products, prices, people's public roles, news,
   standards, regulations.

## Searching the web

- Make queries specific: the thing, the attribute, the time ("Acme Corp number of employees 2026", "Acme pricing
  page"). Search from several angles when the first answer is thin.
- Prefer primary sources: the organisation's own site, its filings and official documents, the publication
  itself. Then established press. Treat aggregators, SEO pages and forums as leads to a source, not as facts.
- Read the page when a fact matters; a search snippet can be cut or stale.
- For anything that changes (prices, staff, figures, news), put the year in the query and check the page's date.

## Checking

- A fact that drives a decision or a number in an artifact needs one primary source or two independent ones.
- Keep the date of every figure. Say when data is more than a year old.
- When sources disagree, give both with their sources; never average or pick one silently.

## Keeping sources

- For every fact keep the source's title, its URL and its date, and put them in the artifact: a Sources section
  in a report, a Source column in a table.
- Keep what you found apart from what you conclude from it.

## Stopping

Stop when the task's question is answered with sources, or when further searches add nothing. Say what you could
not find. Never fill a gap with a guess dressed as a finding.
