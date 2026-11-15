---
name: data-to-tables
description: How to turn many records (emails, sheet rows, contacts, deals, events) into a clean database table or sheet, matched and deduplicated against what is already there.
---
# Turning data into tables

Use this when the input or an app gives you many records and the task wants them kept in a database or a sheet.

## Database or sheet

- **A database** holds one row per thing with typed fields: leads, deals, contacts, tickets, a tracker. People
  filter, sort and open a record. Guide topic "databases".
- **A sheet** holds numbers and calculations: totals, breakdowns, models, the figures a dashboard reads. Guide
  topic "sheets".

## Shape

- One table per kind of thing. The first field names the record (text).
- Typed fields: `text`, `long_text`, `number` (with currency or percent), `checkbox`, `select` (choices in their
  order), `multi_select`, `date` (YYYY-MM-DD), `url`, `email`, `phone`, `link` to another table.
- About 5 to 15 fields. Keep the source's own id in a field ("Message ID", "Source row") so a later run can match
  what it already wrote.

## Cleaning

- Trim spaces. One format per field: dates as YYYY-MM-DD, emails lowercase, amounts as numbers without symbols.
- The same thing spelled two ways ("Acme Inc.", "ACME") is one record when it is the same entity; keep one name.
- Deduplicate by the key, within the batch and against the records already in the table.
- Empty stays empty: leave a field blank rather than writing "N/A" or "unknown".

## Writing

- **An existing database:** `read_database` for its tables and fields, `list_records` (search by the key) for what
  is there, then `update_records` for the matches and `add_records` for the new ones (up to 1000 a call). A value
  for a select that is not one of its choices becomes a new choice: use the existing choices' exact spelling.
- **An existing sheet:** `sheet_inspect_workbook` for the tabs and used range, `sheet_read_range` for the header
  and rows, then `sheet_write_range` below the last row, in the header's column order.
- **New:** `create_database` with its tables, fields and records in one call, or `create_sheet` with the header
  row, the data and a totals row by formula.

## Verify and report

- Records in = added + updated + skipped. Read back with `list_records` or `sheet_read_range` to confirm.
- Say in your answer how many you added, updated and skipped, and why any were skipped.
