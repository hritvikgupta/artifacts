---
title: "How to Compare Stocks on One Chart"
description: "How to compare stocks on the same chart: why you compare percent change and not price, how to choose a time range and a benchmark, what the chart leaves out, and how to share it with your team."
snippet: "How to compare stocks on one chart: use percent change, not price, pick a time range and benchmark, and know what the chart leaves out."
category: Use case
published: 2026-11-05
updated: 2026-11-05
related:
  - /docs/artifacts/stock-chart
  - /roles/financial-analyst
  - /industries/finance
---

Put a $500 stock and a $50 stock on the same price chart, and the $50 stock looks like a flat line. To compare stocks you have to put them on the same scale, and that is what a comparison chart does.

This article explains how to read one, how to set one up properly, and how to share it. The screenshot was made in [Artifacts](https://tryartifacts.com), comparing six public software companies with the S&P 500. It explains a method and is not investment advice.

> **Key takeaways**
> - Compare percent change from a shared start date, not share price.
> - The start date changes the story. Check more than one time range.
> - Add a benchmark such as the S&P 500, so you can tell a good stock from a good market.
> - A price chart usually leaves out dividends, so check what yours measures.

## Why you compare percent change, not price

A share price alone tells you little, because companies have different numbers of shares. What matters is how much each one moved.

A comparison chart sets every stock to 0% at the start of the period and plots the change from there:

**Change = (price today − price at the start) ÷ price at the start**

If a stock went from $100 to $120, it is up 20%. If another went from $10 to $12, it is also up 20%. On a price chart they look nothing alike. On a comparison chart they are the same line.

## Step 1: Choose your stocks

Compare like with like: companies in the same industry or the same stage. A software company and a bank respond to different things, so the chart will tell you little about either.

![A stock chart comparing Salesforce, ServiceNow, Snowflake, Datadog, MongoDB, Atlassian and the S&P 500 over a year as percent change, with range buttons from one day to the maximum, a table of prices below, and a comment asking to add the S&P 500 as a baseline.](/landing/uc-finance-comps.webp)

This example is the kind of chart a board looks at: six public software companies a startup measures itself against.

**What to ask the agent:**

> Make a stock chart comparing CRM, NOW, SNOW, DDOG, MDB and TEAM over one year, with a table of prices.

## Step 2: Add a benchmark

Without a benchmark you cannot tell whether a stock did well or the whole market did. Add an index as a last line. In the screenshot a teammate asked for this, and the S&P 500 went on the chart as the baseline.

| If you compare | A common benchmark is |
|---|---|
| Large US companies | S&P 500 |
| US technology companies | Nasdaq-100 |
| Small US companies | Russell 2000 |
| Global companies | A world index such as the MSCI World |

## Step 3: Change the time range

The start date changes the result. A stock that crashed last month looks terrible over one month and may look fine over five years.

Look at three ranges before you draw a conclusion:

- **Short (one to six months):** recent news and earnings.
- **Medium (one year):** the current story of the business.
- **Long (five years or more):** how it has done through a full cycle.

If the order of the lines changes a lot between ranges, then the result depends on the start date, and you should say so.

## What the chart leaves out

- **Dividends.** A price chart ignores them unless it says it shows total return. Over long periods the difference is large for dividend-paying stocks.
- **Currency.** Two stocks in different currencies are not directly comparable.
- **Valuation.** A stock that rose may have become expensive. The chart cannot show that.
- **Risk.** Two stocks can end at the same place with very different rides along the way.
- **Why it moved.** The chart shows what happened. You still need to find out why.

## Sharing a comparison with your team

Free tools such as Google Finance and Yahoo Finance can overlay tickers on one chart, and they are fine on your own. The trouble starts when several people need the same view: one sends a screenshot, the prices are out of date by Friday, and the discussion happens in another app.

For a team, what helps is a chart with its own link that shows current prices, with questions kept on the ticker they are about. In the example, the question about the benchmark and the answer sit next to the chart, so the next reader sees why the line is there.

| Need | What works |
|---|---|
| A quick look on your own | Google Finance, Yahoo Finance |
| Detailed technical analysis | A charting platform such as TradingView |
| A chart in a report | A screenshot, with the date on it |
| A chart a team discusses and keeps up to date | A shared chart with its own link and comments |

## Frequently asked questions

### How do I compare two stocks on the same chart?

Use a chart in percent-change mode, set the same start date, and add both tickers. Most finance sites have a compare option.

### Should I compare stocks by price or by percent change?

By percent change. Price depends on how many shares exist, so it says little when you compare two companies.

### Why do two sites show different results for the same stock?

Usually because of different start dates, different handling of dividends and splits, or delayed prices.

### What is the best benchmark to compare stocks against?

One that matches the stocks. The S&P 500 is the usual choice for large US companies.

### Can an AI agent make a stock comparison for me?

Yes. It can pull the tickers and set up the chart, but check the tickers and the time range, and do not treat the result as advice.

## Try it with your own list

[Artifacts](https://tryartifacts.com) lets your agent make a stock chart with its own link, so your team can comment on a ticker. Claude Code, Codex or any other agent that connects over MCP can set it up. Finance teams can also pair it with a [budget and runway dashboard](/blog/ai-for-finance-teams).
