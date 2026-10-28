# PDFs in Artifacts

A PDF in Artifacts is shown page by page for people to read and comment on — a contract, a report, a paper.
Its pages are not edited; when the work is to change or answer it, the answer goes in a comment or in a
new document.

The tools: `add_pdf` (from a URL or base64; a local file uploads cheaper with the curl command in the
tool's description), `read_pdf` (the text, page by page).

## Working with one

- Read before you answer: `read_pdf` with the `pages` a comment points at, or all of it to summarize.
  Long PDFs come in parts (about 60,000 characters per call); the result says which pages are left.
- A scanned PDF has no text layer; `read_pdf` says so. Say that to the person instead of guessing.
- Quote exact words when you cite a page ("p. 4: “…”"), so people can find them.
- To summarize or extract (dates, amounts, obligations), write a document (`create_doc`) or a sheet
  (`create_sheet`) in the same space and link the PDF's page numbers next to each point.

## Comments

People comment on a page or on highlighted words. `list_comments` shows the page and the quoted text;
read that page with `read_pdf`, answer with `reply_comment`, and resolve when done. To start a thread
yourself, `comment` with `quote`: exact words from `read_pdf` (line breaks and spaces don't need to match).
They are highlighted on the page, as a person's selection is; add `page` when the words appear on more than
one page. A quote that is not in the PDF is refused. `page` alone comments on the whole page.
