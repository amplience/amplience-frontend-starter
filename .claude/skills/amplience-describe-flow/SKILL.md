---
name: 'amplience-describe-flow'
description: "Use this skill whenever someone pastes or uploads an Amplience Workforce flow JSON export and wants to understand what it does. Triggers include: 'what does this flow do?', 'describe this flow', 'explain this flow', requests for a diagram or walkthrough of a flow, or any time a flow JSON is shared and needs to be interpreted. Produces a structured step-by-step description with trigger, actions, branching, human touchpoints, and integrations clearly explained, delivered as a shareable HTML page (recommended), a Markdown file, or directly in chat."
---

# Amplience Workforce: Describe a Flow

## Purpose

Parse and clearly explain an Amplience Workforce automation flow from its exported JSON. Produce a structured description that anyone — technical or not — can follow: what the flow does, why, how it is triggered, what each step does, what data passes between steps, and where humans are involved.

## Trigger

Use this skill whenever someone:

- Pastes or uploads an Amplience Workforce flow JSON (exported from the Workforce UI)
- Asks "what does this flow do?"
- Wants a diagram, walkthrough, or summary of a flow
- Is trying to understand an existing flow before editing or recreating it

## What you need

The exported flow JSON. It has this shape:

```json
{
  "label": "...",
  "description": "...",
  "status": "ENABLED | DISABLED",
  "flow": "<stringified JSON>"
}
```

The `flow` field is a **JSON string** — parse it first. The parsed object contains:

- `actions` — array of node objects (each has `id`, `action`, `config`, `position`, `label`)
- `edges` — array of connections between nodes (each has `from`, `to`, `inputs`)
- `virtualActions` — full schema definitions for any custom/extension action types used

## Step 0: Choose the output format

The description can be delivered three ways. All three carry the same content (sections in **Output format** below); only the presentation differs.

| Option                      | What the user gets                                                                                                                | When it suits                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **HTML page (recommended)** | A styled, private page with its own link: step map, colour-coded step cards, clickable step references, summary panels and flags. | Default. Sharing with colleagues or customers, longer or branched flows, anything with review loops. |
| **Markdown file**           | A `.md` file with the chat-format content, to download or paste into Confluence, a README, Jira, etc.                             | The user wants to drop it into another tool.                                                         |
| **In chat**                 | Formatted markdown directly in the reply.                                                                                         | Quick look, very small flows, or follow-up questions about one step.                                 |

**Decide the format before parsing anything:**

1. If the request already names a format ("as HTML", "as a page", "as markdown", ".md", "just tell me", "in chat", "quick summary"), use it without asking.
2. Otherwise ask once, with the three options above, HTML first and marked **(Recommended)**. Use the question tool if the session has one; otherwise ask in plain text.
3. If no one can answer (scheduled or unattended run), produce the HTML page and say so in one line.

Follow-up questions about a flow already described ("what does step ④ do?") are answered in chat regardless of the original format.

## Step-by-step process

### 1. Parse the flow string

`JSON.parse(flow.flow)` to get the inner object. Note the outer `label`, `description`, and `status` for the header.

### 2. Build a node index

Create a map of `id → action node` for all actions. This lets you resolve edge references cleanly.

### 3. Identify the trigger

Look for actions whose `action` field is one of:

- `webhook-trigger` — automatically started by an external event (webhook URL)
- `form-trigger` — started manually when a user submits a form
- `chat-trigger` / `output-chat-message` used as entry — started by a user chat message

Describe what event or user action starts the flow, and what payload it receives (check the edge `inputs` and virtualAction schema attached to the trigger).

For webhook triggers, `<triggerId>.out.payload` is the **whole request body**. DC and Content Hub events wrap the item in their own `payload` envelope, so references look like `{{<triggerId>.out.payload.payload.asset.name}}` or a json-path of `$.payload.id`. That doubled `payload` is correct, not a typo. (Custom-payload webhooks such as DC button clicks have no envelope.) The webhook virtualAction lists **every** listener on the hub; the one actually used is the trigger's `config.amp:webhookId`.

### 4. Resolve action types

Each action node has an `action` field. The naming patterns are:

| Pattern                      | What it is                                                                                                                                                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `webhook-trigger`            | Webhook trigger (auto-start)                                                                                                                                                                                                                                      |
| `form-trigger`               | Form trigger (manual start)                                                                                                                                                                                                                                       |
| `chat-trigger`               | Chat trigger (manual start)                                                                                                                                                                                                                                       |
| `template-{base64id}`        | Content generation template (product description, blog, alt text, etc.) — check `virtualActions` for the human-readable label                                                                                                                                     |
| `custom-agent`               | Custom LLM agent — read `config.prompt`; if `outputFormat` is `"structuredOutputs"` it outputs typed fields via `config.structuredOutputsConfig.schema`                                                                                                           |
| `research-agent`             | Web research agent — read `config.goal`                                                                                                                                                                                                                           |
| `ai-decision`                | AI-based routing — read `config.branches` for the branch criteria; only ONE branch fires per run (mutually exclusive, not parallel)                                                                                                                               |
| `decision`                   | Rule-based routing — read `config.branches[].rules` for the logic conditions; branches have `logicGate` (AND/OR) and field/operator/value rules                                                                                                                   |
| `translation-agent`          | Translation — check edge inputs for `inputLocale`, `targetLocales`, `additionalInstructions`                                                                                                                                                                      |
| `human-review`               | Human review step (v1) — check `config.reviewers`, `config.timeout`, `config.fields`                                                                                                                                                                              |
| `human-review-v2`            | Form-based human review — `config.schema` (stringified JSON Schema: the form the reviewer sees) and `config.buttons[]` (custom buttons such as Regenerate, each with its own output port); reviewers, timeout and review name come from the inbound edge's inputs |
| `transform-json`             | Deterministic reshaping with JSONata or Handlebars — read `config.jsonataQuery` / `config.handlebarsTemplate`; outputs `out.jsonData`                                                                                                                             |
| `build-json-object`          | Assembles an object (often a content-item body) from edge inputs; `config.schema` declares its shape; outputs `out.data`                                                                                                                                          |
| `json-parse`                 | Parse JSON string to object                                                                                                                                                                                                                                       |
| `json-path`                  | Extract values from a JSON object by JSONPath — `config.values[].path` (e.g. `$.field`); outputs as `value-0`, `value-1`, etc. by position                                                                                                                        |
| `loop`                       | Iterate over an array — inner actions have `parentId` set to the loop node; reference current item as `{loopId}.loop.item`                                                                                                                                        |
| `output-chat-message`        | Output a message (often used for error/else branches or debugging)                                                                                                                                                                                                |
| `image-generation`           | Generate an image with AI — `config.model` (e.g. `gemini-3-pro-image`), `config.modelParams.aspectRatio`; outputs `out.images` array                                                                                                                              |
| `image-remove-background`    | Remove the background from an image; outputs via `image` port as `{actionId}.image.image`                                                                                                                                                                         |
| `image-auto-crop`            | Auto-trim whitespace from an image; outputs via `image` port                                                                                                                                                                                                      |
| `image-crop`                 | Crop/resize/pad an image to fixed dimensions; outputs via `image` port                                                                                                                                                                                            |
| `update-image-tags`          | Add/remove tags on a DAM image; outputs updated image via `image` port                                                                                                                                                                                            |
| `external-image`             | Load an image from an external URL; outputs `out.image`                                                                                                                                                                                                           |
| `{extensionId}-{actionName}` | Extension action — look up in `virtualActions` for `label`, `category`, `description`                                                                                                                                                                             |

For extension actions, the `name` in `virtualActions` matches the `action` field on the node. Use the `label`, `category`, and `description` from `virtualActions` to explain what integration it talks to and what it does.

### 5. Trace the edges

Edges connect nodes: `from.actionId → to.actionId`. For each edge:

- Note what data is passed (`inputs` field): these use either Handlebars templates (`{{actionId.out.field}}`) or substitution references
- Decode Handlebars paths to plain English: `{{03684158.out.product.masterData.current.name}}` = "the product name from the Get Product step"
- Identify branching: nodes with multiple outgoing edges split the flow; note the branch conditions

### 6. Identify decision/branching points

- `ai-decision`: AI routes to ONE of N named branches based on criteria — list each branch and where it leads. Branches are **mutually exclusive** — only one fires per run.
- `decision`: Rule-based branching — describe the branch conditions (field/operator/value rules with AND/OR logic). Also mutually exclusive.
- `human-review` ports: `accepted` (reviewer approved), `rejected` (reviewer rejected), `expired` (timed out or dismissed) — note what happens on each path
- `human-review-v2` ports: `accepted`, plus one port per custom button (named by its `flow-button-<uuid>` id — use the button's `label` when describing it). A button wired back into an earlier generating step is a regenerate loop.

### 7. Flag human-in-the-loop steps

For every `human-review` / `human-review-v2` node, note:

- Who reviews (decode user IDs if labels are available, otherwise show the ID)
- What they are reviewing (from `config.fields`) — field types include `Image`, `Text` (with `format: MARKDOWN`), and `LocalizedText`
- The timeout (in days)
- What ports exist: `accepted` → continues flow; `rejected` → rejection path (if wired); `expired` → timeout/dismissed path; for v2, each button and where it leads
- For v2: the form fields (properties in `config.schema`) and the buttons (labels, and whether they ask the reviewer for input such as feedback)
- Data from accepted reviews is referenced as `{reviewId}.accepted.{originalActionId}.out.field` (v1) or `{reviewId}.accepted.data.{field}` (v2) — reviewers may edit the content before accepting, so the accepted path has the potentially-modified version. v2 button paths: `{reviewId}.{buttonId}.inputs.{input}` (what was typed into the button's form) and `{reviewId}.{buttonId}.reviewTask.data.{field}` (the form's values when clicked)

### 8. Identify integration points

For extension actions (Commercetools, Amplience DC, Amplience Content Hub, Mapp Fashion, Salesforce, etc.):

- Name the system
- Name the operation (Get Product by ID, Update Content Item, Set Workflow State, etc.)
- Note any hardcoded IDs in the config that represent specific records or states

### 9. Note custom agent prompts

For `custom-agent` nodes, include a condensed summary of the `config.prompt` — what it is instructed to produce. Long prompts (>200 words) should be summarised, not quoted in full.

---

## Output format

This is the content structure for every format. In chat and Markdown it is used as written; the HTML page carries the same content in the layout described under **Delivering each format**.

### Flow: [label]

**Status:** ENABLED / DISABLED  
**Purpose:** One sentence describing what this flow automates end-to-end.

---

For each logical step, use this format (group trivial utilities like `json-parse` with their adjacent action unless they are interesting on their own):

**The trigger always comes first**, using `✪—` as its prefix (since it is structurally distinct from action steps):

## ✪— [Trigger type and description]

**Action steps** follow, numbered with Unicode open circled numbers — ① ② ③ ④ ⑤ ⑥ ⑦ ⑧ ⑨ ⑩ ⑪ ⑫ ⑬ ⑭ ⑮ ⑯ ⑰ ⑱ ⑲ ⑳. For flows with more than 20 action steps, fall back to `## ◯— Step N —` for all steps instead.

For branched sub-steps (e.g. parallel A/B paths), append a letter: ⑤A, ⑤B.

## ④— [Human-readable action name]

> **Type:** [Action category e.g. Amplience DC integration / AI agent / Human review / Content generation]  
> **What it does:** [clear explanation]  
> **Input from:** [previous step name or trigger], specifically: [what data]  
> **Output to:** [next step name(s)]  
> **Branches:** _(only if this step routes)_  
> &emsp;↳ Branch name → ⑤A  
> &emsp;↳ else → ⑥ _(or "dead end" if nothing follows)_  
> **Reviewer:** [...] | **Fields:** [...] | **Timeout:** [N days] _(human-review steps only)_  
> **Prompt summary:** [...] _(custom-agent steps only)_

Branch target steps (e.g. ⑤A, ⑤B) each get their own full `## ⑤A—` block in sequence — the branch lines above just show routing.

---

After all steps:

**Data flow summary:**  
A brief prose sentence or two tracing the main data artefact(s) from trigger to final output.

**Human touchpoints:**  
List any human-review steps and what they gate.

**Integrations:**  
List each external system the flow reads from or writes to, and the operations performed.

**Notes / observations:**  
Anything worth flagging: hardcoded IDs, disabled status, unconnected branches, complexity, potential fragility, etc.

---

## Tips and edge cases

- **Positions are cosmetic** — `position.x/y` in each action are canvas coordinates; ignore them for descriptions.
- **Base64 IDs** — many IDs are base64-encoded. Don't decode them; refer to the human-readable labels from `virtualActions` instead.
- **Model IDs** — `config.model` is a base64-encoded model reference; describe it as "the configured AI model" unless you have other context.
- **Missing virtualActions** — if an `{extensionId}-{actionName}` action has no matching virtualAction entry, describe it by its raw action name and note the schema is not in the export.
- **errorRetryCount** — if present on a template/agent node, mention retry behaviour briefly.
- **Disabled flows** — note prominently if `status === "DISABLED"` and that it won't run until re-enabled.
- **Health flags worth raising in Notes / observations** (things known to break flows that look fine on import):
  - A review edge with an empty `label`, or a `description` over 100 characters
  - A v2 review form field using a template-only `ui:component` such as `ai-rich-text`
  - A reference to a review output field that isn't in the review's form schema, or `accepted.updatedBy` used as content (it's the reviewer's user ID)
  - A loop that re-enters the **same** v2 review node — has been seen to work only once per run
  - A `jsonataQuery` over 1,000 characters (the editor rejects it)
  - An extension action reading `transform-json` output (`out.jsonData.<x>`) directly — shows as "Missing Variable" in the editor
  - A template with `format: "bullets"` or `"paragraphs"` used to rewrite only part of mixed copy — `format` shapes the whole output
  - A webhook virtualAction listener with `id` instead of `webhookId`, or an object `schema` — crashes the editor
  - A language model asked to invent random codes or IDs
    If the user wants these fixed, hand over to the `amplience-create-flow` skill, which has the validator and fixes.
- **Unconnected edges** — some demo/prototype flows have actions with no outgoing edges (nothing connects after them); flag these as incomplete paths.
- **Branches are always mutually exclusive** — both `ai-decision` and `decision` only activate one branch per run. Multiple edges from the same node going to different nodes is how branching works; it is not parallel execution.
- **Loop nesting** — when actions have a `parentId` pointing to a `loop` node, they are inner actions of that loop. The loop feeds items via its `loop` port to inner actions; inner actions send to the loop's `continue` port to advance; the loop's `complete` port fires after all items are processed.
- **Image action output ports** — `image-remove-background`, `image-auto-crop`, `image-crop`, and `update-image-tags` output via an `image` port (not `out`), referenced as `{actionId}.image.image`.
- **Structured outputs** — `custom-agent` with `outputFormat: "structuredOutputs"` outputs typed fields at `{actionId}.out.structuredContent.{fieldName}` per the schema in `config.structuredOutputsConfig.schema`.

## Delivering each format

### In chat

Write the **Output format** structure directly in the reply, as below.

### Markdown file

Write the same content to `<flow-label-slug>-description.md` (strip emoji and the `[XX]` initials from the slug) in the outputs folder and deliver it as a file. Add a one-line header note: _Generated from an exported Workforce flow JSON._ Keep the reply to one sentence; don't repeat the content in chat.

### HTML page (recommended)

Publish it as a hosted page (the Artifact tool, when the session has it, so the user gets a private link they can share); otherwise deliver the `.html` file. One sentence in the reply saying what the page covers; don't repeat the content in chat.

**Title:** the flow's label without the emoji and `[XX]` initials (e.g. _Product Copy with Review_). Description: one sentence on what the flow does. Icon: `flow`.

**Page structure, in this order:**

1. **Header**
   - meta row: status pill (green dot for Enabled; grey "Disabled" pill plus a warning banner if disabled), "Workforce flow", trigger type
   - `h1`: the full flow label, emoji and initials included
   - purpose sentence (max ~68ch)
   - the description's hashtag tags in mono
   - **stats row** of small tiles: steps, human reviews, loops (regenerate/rerun edges back into earlier steps), integrations, flags. Omit a tile only if it would be 0 _and_ irrelevant (always show flags, even 0)
   - **legend** of the step-type colours actually used
2. **Two-column body** (stacks to one column under ~780px)
   - **Left: sticky step map** — one link per step: number glyph + short step name, coloured by type; branch steps indented
   - **Right: step cards**, one per logical step, in flow order (trigger first). Each card:
     - left border and number in the step type's colour
     - header: number glyph, step name, type chip (uppercase, outlined)
     - one or two plain-English sentences on what it does
     - a definition list: `Input from`, `Output to`, plus as relevant `Fields`, `Settings`, `Reviewers`, `Form fields`, `Timeout`, `Hardcoded`
     - for routing steps (decisions, reviews): a **routes box** listing each port/button label → target step
     - long prompts, brand guides or JSONata in a collapsed `<details>` ("Prompt summary", "Brand guide summary", "Query")
     - a short amber inline note on any card that has a Flag, pointing to the Flags panel
     - branch steps (⑤A, ⑤B) are indented under their parent
3. **Summary panels** (auto-fit grid): **Data flow** (prose), **Human touchpoints** (list), **Integrations** (table: System · Operation · Step), then a full-width **Flags** panel.
4. **Flags**: one row per finding from the health-flags list (and anything else in Notes / observations) with a badge — **Check** (amber: likely to break or misbehave) or **Note** (blue: worth knowing, e.g. hardcoded IDs, disabled status). If there are none, say "No issues spotted."
5. Footer: _Generated by the amplience-describe-flow skill from an exported flow JSON._

**Every mention of a step is a link to that step's card. No exceptions.** This applies to the step map, `Input from` / `Output to`, routes boxes, prose inside cards, the Data flow and Human touchpoints panels, the Integrations table's Step column, flags, and inline notes. Render each as `<a class="ref" href="#s3">③</a>`. Anchor ids: `trigger` for ✪, `s1`, `s2`, … for numbered steps, `s5a`, `s5b` for branches. Before publishing, check that no circled number or ✪ appears outside an `<a>` (other than the card's own heading number and the map entry).

**Step-type colours** (use these categories; keep the mapping identical across every flow so pages are comparable):

| Category         | Covers                                                                               | Chip text examples                |
| ---------------- | ------------------------------------------------------------------------------------ | --------------------------------- |
| Trigger          | form, webhook, chat triggers                                                         | `Form trigger`, `Webhook trigger` |
| AI agent         | custom, research, brand rule, translation agents; AI decision                        | `Custom agent`, `AI decision`     |
| Content template | `template-*` actions                                                                 | `Product description template`    |
| Human review     | `human-review`, `human-review-v2`                                                    | `Human review v2`                 |
| Integration      | extension actions (DC, Content Hub, commercetools, …)                                | `Dynamic Content`, `Content Hub`  |
| Utility          | json-path, transform-json, build-json-object, decision, loop, image actions, outputs | `Transform JSON`, `Decision`      |

**Reference styling** — use this token set and these classes so pages look consistent. Adjust only if content needs it:

```html
<title>Product Copy with Review</title>
<link
  rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Fraunces:opsz,wght@9..144,600&display=swap"
/>
<style>
  :root {
    --bg: #f6f7f9;
    --surface: #fff;
    --fg: #1b2230;
    --muted: #5d6676;
    --line: #dfe3ea;
    --accent: #3b5bdb;
    --c-trigger: #6b4fd8;
    --c-ai: #0f8a7e;
    --c-template: #c46a12;
    --c-review: #c2255c;
    --c-int: #1971c2;
    --c-util: #6c7480;
    --warn-bg: #fff4e0;
    --warn-fg: #8a4b00;
    --info-bg: #e8f0fe;
    --info-fg: #1c4aa8;
    --display: 'Fraunces', Georgia, serif;
    --sans: 'IBM Plex Sans', system-ui, sans-serif;
    --mono: 'IBM Plex Mono', ui-monospace, Menlo, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) {
      --bg: #12151c;
      --surface: #1a1f29;
      --fg: #e6e9ef;
      --muted: #9aa3b2;
      --line: #2b3240;
      --accent: #8ea6ff;
      --c-trigger: #a892ff;
      --c-ai: #4fd1c0;
      --c-template: #f2a65a;
      --c-review: #ff7aa8;
      --c-int: #6cb6ff;
      --c-util: #a3abb8;
      --warn-bg: #3a2a10;
      --warn-fg: #ffcf8a;
      --info-bg: #1b2a4a;
      --info-fg: #a9c4ff;
      color-scheme: dark;
    }
  }
  :root[data-theme='dark'] {
    /* same values as the dark block above */
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--fg);
    font: 15px/1.55 var(--sans);
  }
  .wrap {
    max-width: 1120px;
    margin: 0 auto;
    padding-inline: 20px;
    padding-block: 32px 64px;
  }
  h1 {
    font: 600 clamp(26px, 4vw, 34px)/1.15 var(--display);
    margin: 0;
    text-wrap: balance;
  }
  h2 {
    font: 600 13px/1 var(--sans);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    margin: 0 0 12px;
  }
  a {
    color: var(--accent);
  }
  a.ref {
    text-decoration: none;
    font-weight: 500;
  }
  .grid {
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    gap: 32px;
    align-items: start;
  }
  nav.map {
    position: sticky;
    top: calc(env(safe-area-inset-top, 0px) + 16px);
    display: grid;
    gap: 2px;
    font-size: 13px;
  }
  .step {
    background: var(--surface);
    border: 1px solid var(--line);
    border-left: 4px solid var(--cat);
    border-radius: 8px;
    padding: 16px 18px;
    display: grid;
    gap: 10px;
    min-width: 0;
    scroll-margin-top: 16px;
  }
  .step.branch {
    margin-left: 28px;
  }
  .chip {
    font: 500 11px/1 var(--sans);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--cat);
    border: 1px solid currentColor;
    border-radius: 4px;
    padding: 4px 6px;
  }
  dl.io {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 4px 14px;
    margin: 0;
    font-size: 14px;
  }
  .routes {
    display: grid;
    gap: 4px;
    font-size: 14px;
    padding: 8px 12px;
    border-radius: 6px;
    background: var(--bg);
  }
  .flag-inline {
    font-size: 13px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--warn-bg);
    color: var(--warn-fg);
  }
  .sev.warn {
    background: var(--warn-bg);
    color: var(--warn-fg);
  }
  .sev.info {
    background: var(--info-bg);
    color: var(--info-fg);
  }
  .t-trigger {
    --cat: var(--c-trigger);
  }
  .t-ai {
    --cat: var(--c-ai);
  }
  .t-template {
    --cat: var(--c-template);
  }
  .t-review {
    --cat: var(--c-review);
  }
  .t-int {
    --cat: var(--c-int);
  }
  .t-util {
    --cat: var(--c-util);
  }
  .summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: 20px;
    margin-top: 40px;
  }
  .flags {
    grid-column: 1/-1;
  }
  @media (max-width: 780px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
    nav.map {
      position: static;
    }
    .step.branch {
      margin-left: 12px;
    }
  }
</style>
```

A step card:

```html
<article class="step t-review" id="s4">
  <div class="step-head">
    <span class="num">④</span>
    <h3>Editor review</h3>
    <span class="chip">Human review v2</span>
  </div>
  <p>
    An editor sees the generated description next to the product image and can edit it, approve it,
    or ask for a rewrite.
  </p>
  <dl class="io">
    <dt>Form fields</dt>
    <dd>Description (markdown, editable) · Product image</dd>
    <dt>Timeout</dt>
    <dd>7 days</dd>
    <dt>Input from</dt>
    <dd>
      <a class="ref" href="#s3">③</a>, and again from <a class="ref" href="#s5a">⑤A</a> after a
      rewrite
    </dd>
  </dl>
  <div class="routes">
    <div>
      <span class="port">Approve</span> → <a class="ref" href="#s6">⑥</a> with the edited
      description
    </div>
    <div>
      <span class="port">Rerun copy</span> → <a class="ref" href="#s5a">⑤A</a> with the editor's
      feedback
    </div>
  </div>
  <div class="flag-inline">Rewrites loop back into this same review — see Flags.</div>
</article>
```

Write in plain English for a mixed audience: name things by what they do ("Editor review", "Create content item"), not by action IDs. Never print raw UUIDs or base64 IDs on the page; say "hardcoded content type and folder IDs" instead. Must work at phone width with no horizontal scroll (wrap the integrations table in an `overflow-x:auto` container).

## Example description style

## ✪— Webhook Trigger

> **What it does:** Fires when a product is updated in Commercetools. Payload includes the product ID and master data.  
> **Output to:** ①

## ①— Get Product from Commercetools

> **Type:** Commercetools integration — Get Product by ID  
> **What it does:** Fetches full product data including name, attributes, and images.  
> **Input from:** ✪ (webhook payload product ID)  
> **Output to:** ②

## ②— Parse Product Attributes

> **Type:** Utility — json-parse  
> **What it does:** Parses the enriched product attributes string into a structured object.  
> **Input from:** ① (raw attributes string)  
> **Output to:** ③

## ③— Generate English Product Description

> **Type:** Content generation template (Product description)  
> **What it does:** Uses the Amplience product description brief template with the brand's configured voice and a detailed set of custom copywriting rules (garment category rules, capitalisation, forbidden words, lining rules, bag dimensions, etc.). Produces a markdown-formatted product description capped at 120 words.  
> **Input from:** ② (parsed attributes + product name)  
> **Output to:** ④
