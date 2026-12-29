---
name: "Online Retail dashboard"
description: "A goods-received form for a year of shop sales and the pipeline behind them."
colors:
  carbon: "#1d2f6f"
  sales: "#2f55b5"
  returned: "#d23c77"
  pink-ink: "#7a1b42"
  pink-sheet: "#fde4ec"
  canary: "#fbe88f"
  canary-edge: "#d9bd3f"
  ink: "#18214a"
  ink-2: "#4d577d"
  paper: "#ffffff"
  desk: "#e9edf7"
  rule: "#d3daeb"
  good: "#17683f"
typography:
  display:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "4.25rem"
    fontWeight: 720
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 680
    lineHeight: 1.25
  body:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
rounded:
  sm: "2px"
  md: "4px"
spacing:
  sm: "16px"
  md: "20px"
  lg: "44px"
components:
  button-primary:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "#2a4397"
  select:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "40px"
  sheet:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "20px"
  sheet-pink:
    backgroundColor: "{colors.pink-sheet}"
    rounded: "{rounded.md}"
    padding: "20px"
---

# Design System: Online Retail dashboard

Recorded from `web/src/styles.css` after the first build.

## Overview

**Creative North Star: "The Goods-Received Set"**

A carbonless goods-received set, used as a dashboard. Each sheet has one job: white carries the data, canary carries the filters, and pink carries whatever came back or was refused. Carbon blue is the printing: sales, structure and the header.

The page is flat and dense, with plain sentences beside the charts. It leads with one large figure and refuses the row of KPI cards.

**Key Characteristics:**

- One colour per job, on every chart and sheet.
- Returned and rejected amounts drawn to scale, set apart from their blue parent.
- One typeface, narrowed for labels.
- Flat sheets on a pale blue desk.

## Colors

Form-paper colours, each with a fixed meaning.

### Primary

- **Carbon Blue** (#1d2f6f): header, buttons, focus outline, darkest heatmap step.
- **Sales Blue** (#2f55b5): net sales in every chart, and links.

### Secondary

- **Returned Pink** (#d23c77): returned sales and rejected rows in charts.
- **Pink Copy** (#fde4ec) with **Pink Ink** (#7a1b42): the rejected-rows sheet and return rates in text.

### Tertiary

- **Canary** (#fbe88f) with **Canary Edge** (#d9bd3f): the filter bar and the selected bar.

### Neutral

- **Ink** (#18214a) and **Second Ink** (#4d577d): text, then notes, labels and axes.
- **Paper** (#ffffff), **Desk** (#e9edf7) and **Rule** (#d3daeb): sheets, page and hairlines.
- **Pass Green** (#17683f): a passed check, always with a tick and a word.

### Named Rules

**The One Job Per Sheet Rule.** Canary means filters or an active filter. Pink means returned or rejected. Neither is decoration.

**The Tear-Off Rule.** Whatever leaves a total is drawn to scale as a pink piece with a gap. The gap never takes from its size.

**The Partial Month Rule.** A month with incomplete data is hatched and its last day is stated.

## Typography

**Font:** Archivo Variable, self-hosted, with system-ui as fallback. The same family is narrowed to
88% for labels and axes.

### Hierarchy

- **Display** (720, 4.25rem, 1): the net sales figure only.
- **Headline** (700, 1.625rem, 1.2): the pipeline section.
- **Title** (680, 1.25rem, 1.25): sheet titles.
- **Body** (400, 0.9375rem, 1.5): text, up to 65ch. Takeaways are 1.0625rem.
- **Label** (600, 0.8125rem): filter labels. Axis ticks and table heads use the size at regular weight.

### Named Rules

**The Lined-Up Figures Rule.** Figures in tables and axes use tabular numerals and align right.

## Layout

One centred column up to 1360px with 16px side margins and 20px gaps. From 1000px the headline sits
beside the month chart (4fr to 9fr) and sheets pair up. From 700px the filter bar is one sticky row.
Below 700px everything stacks, bars move under their names, and check limits move under the check.

## Elevation & Depth

Depth comes from paper on a tinted desk.

**Shadow Vocabulary**

- **Tooltip** (`0 6px 18px rgb(24 33 74 / 0.28)`): the floating tooltip only.

### Named Rules

**The Flat Sheet Rule.** Sheets have no shadow. Only the tooltip floats.

## Shapes

Small 4px corners on sheets, inputs and buttons. Chart marks are square, except the outer end of a
ranked bar (3px) and heatmap cells (2px). Hairlines are 1px. Totals get an ink rule.

## Components

- **Button:** solid carbon, 40px high. Lighter on hover (#2a4397), darker when pressed (#14214f).
  Disabled is a brown outline on canary, and is hidden on phones.
- **Select and search:** white, 40px, second-ink border that turns carbon on hover.
- **Toggle:** two joined segments. The chosen one is solid carbon.
- **Ranked bar row:** the whole row is a button. Hover is #eef2fb, selected is canary, and rows
  outside the selection fade to 32%.
- **Month column:** a button with a sales bar and a torn-off returned piece. Click, drag or use the
  keyboard to filter.
- **Active filters:** a sticky canary strip on phones that names the current filters and links back to
  them. Hidden when nothing is filtered.
- **Checks:** a closed summary with the pass count. It opens by itself if a check did not pass.
- **Pink copy:** the sheet that lists rejected rows by reason.
- **Tooltip:** ink background, white text, one keyed row per series.

## Do's and Don'ts

### Do:

- **Do** keep gross, returned and net visible together.
- **Do** write the finding as a sentence beside the chart.
- **Do** keep the 3px carbon focus outline (`#1d2f6f`), and canary on the blue header.
- **Do** keep a text or table equivalent for each value shown only by colour.

### Don't:

- **Don't** use pink or canary as a general accent.
- **Don't** add shadows, gradients or a second typeface.
- **Don't** rank return rates for products under £1,000 gross.
- **Don't** replace the headline ledger with a row of stat cards.
