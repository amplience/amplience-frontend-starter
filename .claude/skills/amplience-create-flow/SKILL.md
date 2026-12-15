---
name: 'amplience-create-flow'
description: "Use this skill whenever someone asks to create, build, write, or generate an Amplience Workforce automation flow. Triggers include: 'create a flow', 'build a flow', 'write a flow', 'generate a flow', describing an automation they want in natural language, cloning or modifying an existing flow, prototyping a flow before building it in the UI, or debugging/fixing a flow that fails to import, won't open in the editor, shows red nodes or 'Missing Variable' chips, or errors at run time. Produces a valid, importable Workforce flow JSON with correct structure, data mappings, and extension IDs."
---

# Amplience Workforce: Create a Flow

## Purpose

Generate a valid, importable Amplience Workforce flow JSON from a natural language description of what the flow should do. The output must be ready to import directly into Workforce (or used as a reference for manual construction), with correct structure, data mappings, and — where extension actions are required — real IDs fetched from the hub's GraphQL API.

## Trigger

Use this skill whenever someone:

- Asks you to "create a flow", "build a flow", "write a flow", "generate a flow" for Amplience Workforce
- Describes an automation they want and you need to produce the JSON
- Wants to clone or modify an existing flow into a new one
- Is prototyping a flow before building it in the UI
- Is debugging an existing flow — import errors, an editor that won't open it, red nodes, "Missing Variable" chips, or run-time failures (see **Troubleshooting** near the end)

---

## Step 1: Clarify requirements (if not already provided)

Before writing JSON, confirm:

1. **Trigger type** — how does the flow start?
   - Form (user fills in fields manually)
   - Webhook (external event fires a URL)
   - Chat (user types a prompt)
   - Asset selection (user selects one or more assets in the new Amplience app, optionally fills in a short form, and starts the flow on them)

2. **What the flow should produce** — the end output (e.g. content item updated in DC, asset uploaded to Content Hub, CSV exported, message sent)

3. **Which integrations are needed** — Amplience Dynamic Content? Amplience Content Hub? Commercetools? Mapp Fashion? A custom extension? None?

4. **Human review** — should there be a human approval step? If so, who reviews and what do they see?

5. **Hub ID** — if extension actions (DC, Content Hub, custom extensions) are needed, you'll need the hub's `$hubId` for the GraphQL query below. Ask for it if not provided. It is in the Workforce URL (base64 `CMSHub:<org>/<hubId>`), and the same `<hubId>` appears in that hub's webhook URLs.

6. **An existing flow export from the same hub** — for every extension action the new flow will use (Create Content Item, Upload Image Asset, …), ask for an **Export Flow** JSON from that hub which already contains that action. Extension virtualActions cannot be safely hand-built (see the virtualActions section), so this is a requirement, not a nice-to-have. If no flow on the hub uses the action yet, ask the user to drag it onto any flow in the editor, save, and export.

If the user has already answered these, skip straight to Step 2.

---

## Step 2: Fetch available extensions and webhooks (when integrations are needed)

If the flow requires extension actions (e.g. Amplience DC, Content Hub, Commercetools, or any custom extension), you **must** fetch live data from the hub before generating the flow. Otherwise the extension instance IDs will be wrong.

Run this GraphQL query against `https://api.amplience.net/graphql`:

**Authentication:**

- **Browser:** Navigate to `https://app.amplience.net` and log in first. The GraphQL explorer at that URL works without any extra auth token.
- **Scripts / terminal:** You need to authenticate with a clientID + client secret to obtain a bearer token before making requests.

```graphql
query extensionInstances($hubId: ID!) {
  cmsHub(id: $hubId) {
    webhookListeners {
      edges {
        node {
          id
          label
          url
        }
      }
    }
    extensionInstances {
      id
      label
      env
    }
    extensions {
      edges {
        node {
          id
          label
          description
          releases {
            edges {
              node {
                id
                label
              }
            }
          }
        }
      }
    }
  }
}
```

Ask the user to run the query (if they're logged into `https://app.amplience.net` already they can use the in-browser GraphQL explorer), or ask them to paste the result if they'd prefer to run it themselves.

Ask for the same-hub flow export(s) from Step 1 at the same time. The GraphQL data gives you IDs; only an export gives you a virtualAction shape the editor will accept.

### Creating a webhook listener (no support ticket needed)

If the flow needs a trigger listener that doesn't exist yet, it can be created against the same
endpoint rather than raised as a support request:

```graphql
mutation createWebhook($webhookLabel: String!, $webhookSchema: String!, $cmsHubId: ID!) {
  createWebhookListener(
    input: {
      label: $webhookLabel
      schema: $webhookSchema
      security: { none: { dangerouslyAllowUnauthenticated: true } }
      cmsHubId: $cmsHubId
    }
  ) {
    id
    label
    url
  }
}
```

Variables: `{"webhookLabel":"…","webhookSchema":"{\n  \"type\":\"object\"\n}","cmsHubId":"Q01TSHViOm9yZ…"}`

Default the schema to `{"type":"object"}` unless there's a reason not to — permissive means nothing is
stripped and any `json-path` works. When an external system (a feed integration, another flow's
`api-connect` POST) sends the payload, a declared schema is worth it: the listener enforces its
`required` list, so it doubles as the contract for the sender (see _Listener schemas are enforced on
`required`_ below). Pass the schema as a JSON **string** in `$webhookSchema`.

**This creates only the receiving end.** The sending side still has to be configured separately: a DC
webhook (Settings → Webhooks) or a Content Hub asset-store subscription, pointing at the returned
`url`. Tell the user this explicitly — it is easy to assume the mutation wired up the whole path.

`dangerouslyAllowUnauthenticated` is normal on demo hubs but means anyone holding the URL can fire the
flow, so flag that those URLs shouldn't go in shared decks. Prefer HMAC where the hub is not disposable.

From the response, extract:

- `webhookListeners` → for webhook triggers: maps `label → id` and `url`
- `extensionInstances` → for extension action `instanceId` values: maps `label → id`
- `extensions` → for the `extensionId` prefix in `action` names, and for `virtualActions` entries: maps `label → { id, releases: [{ id, label }] }`

Store these as your reference table for the rest of the skill.

---

## Step 3: Design the flow graph

Before writing JSON, sketch the flow in your head (or describe it in prose):

1. Start node (trigger)
2. Ordered sequence of actions
3. Any branching points (AI decision, logic decision)
4. Human review if required
5. Integration writes (DC update, Content Hub upload, etc.)
6. Terminal nodes

Identify which action type each step maps to (see the action type reference below). For each step, note:

- What data it needs as input
- Where that data comes from (the trigger payload, or a previous action's output)
- What it outputs

---

## Step 4: Generate the flow JSON

### Naming convention

- **Label**: Start with an emoji, end with the user's initials in brackets. E.g. `"🛍️ Generate Product Description [MI]"`. Use `[Org]` instead of initials when the flow is shared org-wide.
  - **For a set of flows that hand off to each other**, put the sequence prefix _before_ the emoji — `"IDC #1 — 📥 Standardise Imagery [Org]"` — so they sort together in the flow list. Emoji-first scatters them.
- **Description**: Plain English explanation of what the flow does. End with hashtag tags for filtering, e.g. `"Generates a product description from a Commercetools item.\n\n#cms #ecommerce #seo"` — common tags: `#cms`, `#dam`, `#images`, `#seo`, `#dc`, `#i18n`, `#ecommerce`. **Must be 512 characters or fewer** (including the hashtag tags).

### Top-level structure

```json
{
  "label": "🛍️ Human-readable name of the flow [XX]",
  "description": "What this flow does and when it is used.\n\n#cms #tag",
  "status": "ENABLED",
  "flow": "<stringified JSON of the inner flow object>"
}
```

The `flow` field is a **JSON string** — `JSON.stringify` the inner object. The inner object has three keys:

```json
{
  "actions": [...],
  "edges": [...],
  "virtualActions": [...]
}
```

---

### Actions array

Each action is an object:

```json
{
  "id": "<uuid-v4>",
  "action": "<action-type-string>",
  "label": "Human readable label (optional)",
  "config": { ... },
  "position": { "x": 0, "y": 0 }
}
```

**Generate new UUIDs** for every action ID. These are only used internally to wire edges — they don't need to match anything external.

**Positions** are cosmetic canvas coordinates. Use a sensible vertical layout: start at `y: 50`, increment by `~120` per step, keep `x` around `860` for linear flows. For branched flows, offset branch columns by `±350` on x.

---

### Action type reference

#### Triggers

**Webhook trigger**

```json
{
  "action": "webhook-trigger",
  "config": {
    "amp:webhookId": "<webhookListener.id from GraphQL>"
  }
}
```

The webhook listener ID comes from the GraphQL query. It must appear **twice**: here as
`amp:webhookId`, and in the `virtualActions` `webhook-trigger` entry's `data.webhookListeners[]` list
(exact shape in the virtualActions section — getting that shape wrong imports fine and then crashes
the editor).

**Webhook listener IDs** are `base64("WebhookListener:<uuid>")`, where `<uuid>` is the **last segment
of the webhook URL** (`https://api.amplience.net/hooks/<org>/<hub>/<uuid>`). It is _not_
`WebhookListener:<org>/<hub>/<uuid>`. Use this if you only have the URL.

Output: `<actionId>.out.payload`. Two ways to read it:

- **Directly in edge inputs (simplest)** — a handlebars or substitution reference straight into the
  body, no extra node: `{{<triggerId>.out.payload.payload.asset.name}}`. Note the doubled
  `payload.payload` for enveloped events (see below).
- **Via a `json-path`** with `{"data": {"$interpolate":"substitution","value":{"source":"<actionId>.out.payload"}}}`
  — useful when you want several extracted values on named, positional outputs.

#### ⚠️ `out.payload` is the WHOLE request body — not the inner `payload` object

This is the single most expensive misreading available here. The output port is _named_ `payload`, but
it carries the entire HTTP request body. So a json-path fed from `<trigger>.out.payload` must include
whatever wrapper the sender used.

**DC content-item events** send an envelope with the item nested under `payload`:

```json
{ "sequenceId": 2, "id": "156ab83e-…",            ← the EVENT id, not the content item
  "name": "dynamic-content.content-item.workflow.updated",
  "requestId": "…", "resource": "<hubId>",
  "payload": { "id": "0879cb53-…",                 ← the content item
               "label": "…", "body": { "_meta": { "name", "schema" }, … },
               "version", "status", "locale", "contentRepositoryId", "folderId",
               "workflow": { "state" }, "deliveryId", "_links" } }
```

Correct paths: **`$.payload.id`**, **`$.payload.label`**, **`$.payload.body.<field>`**.

`$.id` is the trap: it _resolves_, to the event id, which is also a UUID and therefore looks entirely
plausible in the run log. It changes every run. Downstream actions then fail against a content item
that doesn't exist, or — worse — `$.label` returns `undefined` and the next action reports a generic
_"The data provided to the port was invalid"_ pointing at the wrong node.

`payload.label` and `payload.body._meta.name` both carry the content item's label; prefer
`payload.label`.

**Content Hub asset events** — same envelope convention:

```json
{ "payload": { "asset": { "id", "name", "srcName", "thumbFile" } } }
```

→ `$.payload.asset.srcName` (or directly: `{{<triggerId>.out.payload.payload.asset.id}}`,
`…asset.name`, `…asset.thumbFile`). Rebuild a usable image for an agent with
`https://thumbs.amplience.net/r/{{…thumbFile}}?w=2048` → `external-image`. `srcName` is the original
uploaded filename — a good place for a supplier to have hidden a SKU or product ID.

**DC button-click webhooks** use a _custom payload template_, so the body is whatever was authored —
conventionally with no envelope:

```json
{ "contentItem": { "id", "label", "body" }, "fieldValue": "…" }
```

→ `$.contentItem.id`. This is why button-click flows appear to use "unprefixed" paths: their body
genuinely has no `payload` wrapper. It is not an inconsistency in the trigger.

**How to settle it in ten seconds rather than guessing:** run the flow once and read the trigger's
recorded output in the run log, or open the webhook's delivery history in DC. Do this before writing
any json-path.

**Content Hub asset webhooks fire only for the exact folder the subscription watches.** Uploading to
a parent or sibling folder does nothing and logs no error, so it looks as if the webhook is broken.
Tell the user which folder to test with.

**Listener schemas do not strip undeclared properties.** A listener declared as `{"type":"object"}`
is fully permissive, and even a partial schema lets `json-path` reach fields it never declares. So a
narrow listener schema is not a reason to avoid a field — but it does mean the UI's typed-output
picker won't suggest it, so write the path by hand.

**Listener schemas are enforced on `required`.** A payload that is missing any property the listener
schema lists as `required` is rejected at the listener, so no run starts. That makes a declared
schema a real contract for whoever sends the webhook (useful for feed integrations), but also means a
sender that occasionally omits a field drops those events. Only mark as `required` what the flow
cannot run without, leave the rest optional, and have the sender emit `""` rather than `null` for
missing text (a `null` against a declared `string` type is a likely rejection too — unconfirmed).

**Form trigger**

```json
{
  "action": "form-trigger",
  "config": {
    "form": {
      "fields": [
        { "type": "Text", "label": "Field label", "name": "fieldName", "format": "SINGLE_LINE" },
        { "type": "Text", "label": "Multi-line field", "name": "notes", "format": "MULTI_LINE" },
        { "type": "Images", "label": "Product images", "name": "images" }
      ]
    }
  }
}
```

Field types: `Text` (with `format`: `SINGLE_LINE` or `MULTI_LINE`), `Image` (single image), `Images` (multiple images).
Outputs: `<actionId>.out.<fieldName>` for each field.

**Chat trigger**

```json
{
  "action": "chat-trigger",
  "config": {}
}
```

Output: `<actionId>.out.message` (string).

A recent working export shows the chat start node as `"action": "chat-message"` with
`"config": { "greeting": "Go" }`, and its attached images read as `<chatId>.out.images`. If a
same-hub export uses that name, follow the export.

**Asset trigger** (started from assets selected in the new Amplience app — confirmed by a successful run)

```json
{
  "action": "asset-trigger",
  "config": {
    "assetTypes": ["<as in a same-hub export>"],
    "assetLimit": 4,
    "inputs": "{\"type\":\"object\",\"properties\":{\"brief\":{\"type\":\"string\",\"title\":\"Creative brief\"}}}"
  }
}
```

- `assetTypes` limits what can be selected and `assetLimit` caps how many. The accepted `assetTypes`
  values aren't recorded here: copy them from a same-hub export, or set them in the editor.
- `inputs` is a **stringified** JSON Schema (same convention as `human-review-v2` button inputs). Each
  property becomes a form field the user fills in when starting the flow.
- Outputs: **`<actionId>.out.images`** (the selected images, an array — pass it by substitution to
  `inputImages`) and **`<actionId>.out.inputs.<field>`** for each form field.
- Like every trigger, it has no inbound edge. That is expected, not an orphan.
- Whether it needs a `virtualActions` entry hasn't been confirmed. If a same-hub export has one, copy it.

**Pattern — generate from selected assets, review, upload:** `asset-trigger` → `image-generation`
(`prompt` from `<startId>.out.inputs.brief`, `inputImages` from `<startId>.out.images`) →
`human-review-v2` (`accepted` → Content Hub `UploadImageAsset` with `image` = `<genId>.out.image`;
a **Regenerate** button with a `feedback` input → back into `image-generation`, see _Regenerate
loops_).

---

#### AI Agents

**Custom agent**

```json
{
  "action": "custom-agent",
  "config": {
    "model": "<modelId>",
    "prompt": "Your full system prompt here.",
    "outputFormat": "text",
    "tools": []
  }
}
```

Input: `inputText` (string), `inputImages` (array, optional).
Output: `<actionId>.out.content` (string).

`inputImages` also accepts a **single image object** by substitution — working exports pass
`{"$interpolate":"substitution","value":{"source":"<externalImageId>.out.image"}}` directly. Prefer
that over wrapping one image in a literal array.

For **structured output** (typed fields), use `outputFormat: "structuredOutputs"` with a schema:

```json
{
  "action": "custom-agent",
  "config": {
    "model": "<modelId>",
    "prompt": "Extract the SKU and filename from the provided text.",
    "outputFormat": "structuredOutputs",
    "tools": [],
    "structuredOutputsConfig": {
      "schema": "{\"type\":\"object\",\"properties\":{\"sku\":{\"title\":\"SKU\",\"type\":\"string\"},\"filename\":{\"title\":\"Filename\",\"type\":\"string\"}}}"
    }
  }
}
```

Output: `<actionId>.out.structuredContent.<fieldName>` per the schema properties.

**Research agent**

```json
{
  "action": "research-agent",
  "config": {
    "model": "<modelId>",
    "goal": "Your research goal here."
  }
}
```

Input: `inputText`, `inputImages`.
Output: `<actionId>.out.answer` (string).

**AI Decision (routing)**

```json
{
  "action": "ai-decision",
  "config": {
    "model": "<modelId>",
    "instructions": "Classify the product into one of the following categories.",
    "branches": [
      { "criteria": "Fashion Products" },
      { "criteria": "Beauty Products" },
      { "criteria": "Home Products" }
    ]
  }
}
```

Input: `inputText`, `inputImages`.
Output ports: `branch-0`, `branch-1`, ... (one per branch, zero-indexed), plus `else` for no match.
Each port: `<actionId>.<port>.chosenBranch` (string).
**Note: only ONE branch fires per run — branches are mutually exclusive.**

**Decision (rule-based routing)**

```json
{
  "action": "decision",
  "config": {
    "branches": [
      {
        "label": "Is English",
        "rules": {
          "logicGate": "AND",
          "rules": [
            {
              "field": { "type": "path", "value": "actionId.out.locale" },
              "operator": "=",
              "value": "en-US"
            }
          ]
        }
      }
    ]
  }
}
```

Input: `in` port (standard).
Output ports: `branch-0`, `branch-1`, ... (one per branch), plus `else`.
`field.type` can be `"path"` (reference to a flow value) or `"literal"` (a hardcoded value).
Common operators: `=`, `!=`, `!NULL` (value is not null/empty).
`logicGate`: `"AND"` or `"OR"`.

> ⚠️ **Every leaf rule requires all three of `field`, `operator` and `value`** — including
> `!NULL`, where the value is unused. Omitting it fails the import with a confusing pair of messages
> (`should have required property 'value'` _and_ `should have required property 'logicGate'`), because
> a rule entry is a union: either a leaf (`field` + `operator` + `value`) or a nested group
> (`logicGate` + `rules`). Failing the leaf shape makes the validator also try the group shape and
> report both. Pass `"value": ""` for `!NULL`.

Each `branches[].rules` object itself always needs both `logicGate` and `rules`.
Each port: `<actionId>.<port>.chosenBranch` (string).

**Translation agent**

```json
{
  "action": "translation-agent",
  "config": {
    "model": "<modelId>"
  }
}
```

Input (via edge): `inputText` (string), `inputLocale` (e.g. `"en-US"`), `targetLocales` (array, e.g. `["fr-FR", "de-DE"]`).

Output: `<actionId>.out.text` is a **localized-value OBJECT, not an array**:

```json
{
  "_meta": { "schema": "http://bigcontent.io/cms/schema/v1/core#/definitions/localized-value" },
  "values": [
    { "locale": "en-US", "value": "…" },
    { "locale": "fr-FR", "value": "…" },
    { "locale": "de-DE", "value": "…" }
  ]
}
```

Two consequences:

- **Indexing it fails silently.** `out.text.0.value` resolves to nothing and you get an empty string
  written into your content item with no error anywhere. The array lives at `out.text.values`.
- **It is a legal `transform-json` input**, because it _is_ an object.

Note the source locale is usually echoed back alongside the targets, so filter it out when mapping into
a translations array. Reshaping it for a `translations: [{locale, translation}]` field:

```json
{
  "action": "transform-json",
  "config": {
    "language": "jsonata",
    "jsonataQuery": "{ \"translations\": [values[$substring(locale,0,2) != \"en\"].{ \"locale\": locale, \"translation\": value, \"status\": \"complete\" }] }"
  }
}
```

The `[ ]` around the mapping matters — without it a single match returns an object rather than a
one-element array.

For `human-review`, this output is displayed with field type `"LocalizedText"`.

**Brand rule agent**

```json
{
  "action": "brand-rule-agent",
  "config": {
    "model": "<modelId>",
    "brandGuide": "The brand and tone-of-voice rules to enforce, as a long markdown string."
  }
}
```

Inputs via edge: `inputText`, `inputImages`.
Output: **`<actionId>.out.content`** (string) — not `out.rules`.

**`brandGuide` belongs in `config`, not in the edge inputs.** It is node configuration, so it survives
however the node is reached — which matters when a review-reject branch loops back into this node and
would otherwise arrive without it.

---

#### Content Generation Templates

Template actions reference a template by base64-encoded ID:

```json
{
  "action": "template-<base64TemplateId>",
  "config": {
    "model": "<modelId>",
    "errorRetryCount": 3
  }
}
```

Common built-in templates and their `action` names:

- **Product description**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnByb2R1Y3QtZGVzY3JpcHRpb24=`
- **Alt text**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmFsdC10ZXh0`
- **Blog**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmJsb2c=`
- **Product blog**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnByb2R1Y3QtYmxvZw==`
- **SEO description**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnNlby1kZXNjcmlwdGlvbg==`
- **Buying guide**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmJ1eWluZy1ndWlkZQ==`
- **Rewrite product description**: `template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnJld3JpdGUtcHJvZHVjdC1kZXNjcmlwdGlvbg==`

Common inputs (supplied via edge `inputs`):

- `name` — product/content name (string, required for product description)
- `features` — product features / source content (string, required for product description)
- `format` — `"paragraphs"`, `"bullets"`, or `"paragraphs_and_bullets"`
- `maximumWordCount` — number (30–240)
- `locale` — locale override (string)
- `seoKeywords` — string
- `additionalInstructions` — custom copywriting rules (markdown string)
- `amp:brandVoice` — brand voice ID (string)
- `amp:tone` — tone ID (string)
- `attachments` — image array (substitution)

Output: `<actionId>.out.description` (string, markdown) for product description templates.

**`format` shapes the _entire_ output, not just the part you're asking about.** `"bullets"` turns
everything into a bullet list — including spec lines and paragraphs that should have stayed as they
were, and can duplicate content. `"paragraphs"` has the opposite risk: bullets dissolve into prose.
When a template rewrites only _part_ of mixed content (e.g. "rewrite just the bullets"), use
`"paragraphs_and_bullets"` and spell out the required structure in `additionalInstructions`.

**Don't ask a language model to invent random values** (codes, IDs, "a letter plus 5 digits"). It
will occasionally leak stray words into them. Generate the value deterministically in a
`transform-json` (JSONata `$random()`, `$now()`, etc.) and have the template or agent copy it in.

You **must** include this template in `virtualActions` — see the virtualActions section below.

---

#### Review and Moderation

**Human review**

```json
{
  "action": "human-review",
  "config": {
    "reviewers": ["<userId>"],
    "timeout": 7,
    "fields": [
      {
        "name": "<actionId>.out.<fieldName>",
        "label": "Display label for reviewers",
        "type": "Text",
        "format": "SINGLE_LINE"
      },
      {
        "name": "<actionId>.out.images",
        "label": "Reference images",
        "type": "Images"
      },
      {
        "name": "<translationActionId>.out.text",
        "label": "Translated text",
        "type": "LocalizedText"
      }
    ]
  }
}
```

**`description` (shown in the UI as "Review Task Instructions") must be 100 characters or fewer.**
Longer text fails the import. `label` ("Review Task Name") is the place for dynamic handlebars; keep
the description short and static.

**`label` must not be empty.** A blank review name makes the review fail before any task is created,
with _"The data provided to the port was invalid"_ — attached to the review node, so it reads like a
data-mapping problem. Same rule for `human-review-v2`.

The `input` edge property is a **plain literal array** — the array itself is NOT wrapped in `$interpolate`. Only the individual `value` fields within each item use substitution:

```json
{
  "from": { "actionId": "<prevActionId>", "port": "out" },
  "to": { "actionId": "<reviewActionId>", "port": "in" },
  "inputs": {
    "label": "Review generated content",
    "input": [
      {
        "field": "<agentActionId>.out.content",
        "value": {
          "$interpolate": "substitution",
          "value": { "source": "<agentActionId>.out.content" }
        }
      },
      {
        "field": "<formActionId>.out.images",
        "value": {
          "$interpolate": "substitution",
          "value": { "source": "<formActionId>.out.images" }
        }
      }
    ]
  }
}
```

> ⚠️ Do NOT wrap the `input` array itself in `$interpolate` — only the `value` inside each array item uses substitution. Wrapping the array crashes the flow.

Output ports — **`accepted`, `rejected`, `expired`**:

- `accepted` — reviewer approved; output accessed as `<reviewId>.accepted.<originalActionId>.out.<field>` (the reviewer may edit content before accepting, so always reference via the accepted path)
- `rejected` — reviewer explicitly rejected. Wire this back into the generating action to build a regenerate loop; multiple inbound edges on one `in` port are fine.
- `expired` — timed out or dismissed without action. Referenced as `<reviewId>.expired.<originalActionId>.out.<field>`.

> ⚠️ **The timeout port is `expired`, not `else`.** Using `else` fails the import with
> `WORKFLOW_VALIDATION_FAILED` / `UNKNOWN_PORT`, and the error names the offending _edge UUID_
> rather than the bad port value — so a one-word typo reads like a structural problem.

Field `type` options: `"Text"` (with `"format": "SINGLE_LINE"`), `"Images"` (plural, for image arrays), `"LocalizedText"`.

**Human review v2** (form-based review with custom buttons — what current flows use; prefer it for
new flows unless the user's hub only has v1 examples)

```json
{
  "action": "human-review-v2",
  "config": {
    "schema": "<stringified JSON Schema of the review form>",
    "buttons": [
      {
        "id": "flow-button-<uuid>",
        "label": "Regenerate",
        "color": "rgba(236, 166, 35, 1)",
        "inputs": "{\"type\":\"object\",\"properties\":{\"feedback\":{\"type\":\"string\"}}}"
      }
    ]
  }
}
```

Use `"inputs": "{\"type\":\"object\",\"properties\":{}}"` for a button that asks nothing.

**Form schema (`config.schema`)** — a _stringified_ JSON Schema; each property is a form field:

- Images: `"$ref": "https://schema.amplience.net/external-image.json#"` with `"kind": "Image"`;
  arrays of images use `"kind": "Images"`.
- Text areas: `"ui:component": {"name":"text-area","params":{"maxRows":3,"autosize":"true"}}`.
- Markdown: `{"type":"string","format":"markdown"}`.
- Enums render as dropdowns the reviewer can change.
- **Don't copy `ui:component` blocks from template output schemas.** Template-only editors such as
  `ai-rich-text` can't render in a review form; the task opens with _"The … field can't be matched with
  a control"_. Drop the `ui:component` and the field falls back to a plain editor.

**Inbound edge inputs:**

```json
"inputs": {
  "label":       { "$interpolate": "handlebars", "value": { "template": "Review product description" } },
  "description": { "$interpolate": "handlebars", "value": { "template": "Edit if needed, then approve or rerun." } },
  "reviewers": [], "timeout": 7,
  "data": { "description": { "$interpolate": "substitution", "value": { "source": "<genId>.out.description" } } }
}
```

- `label` non-empty; `description` ≤ 100 characters (as v1).
- `reviewers` is an array of base64 user IDs; `[]` is accepted.
- `data` is keyed by the form schema's property names.

**Output ports:** `accepted`, plus **one port per button, named by the button's `id`**
(`flow-button-<uuid>`).

**Output paths:**

| What                                                             | Path                                            |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| Approved values (incl. reviewer edits)                           | `<reviewId>.accepted.data.<field>`              |
| What was typed into a button's own input form                    | `<reviewId>.<buttonId>.inputs.<input>`          |
| The review form's values (incl. edits) when a button was clicked | `<reviewId>.<buttonId>.reviewTask.data.<field>` |

- **Trap:** `<reviewId>.accepted.updatedBy` looks plausible in the field picker but is the reviewer's
  base64 user ID (`User:<uuid>`), not content.
- **Only fields declared in the form schema reach the outputs.** A downstream edge reading
  `…reviewTask.data.someField` fails if `someField` isn't in the schema. Read values the review doesn't
  display straight from their original step (edge inputs can reference any earlier action).

**Regenerate loops:** wiring a button port back into a generating step works, and the button's own
input can steer the retry (confirmed). Give the button an input such as `feedback`, then on the
button → generator edge set the prompt to include it — each inbound edge carries its own inputs, so
the first-run edge stays unchanged:

```json
"prompt": { "$interpolate": "handlebars", "value": { "template":
  "{{<startId>.out.inputs.brief}}\n\nReviewer feedback on the previous attempt: {{<reviewId>.<buttonId>.inputs.feedback}}" } },
"inputImages": { "$interpolate": "substitution", "value": { "source": "<startId>.out.images" } }
```

Re-supply every input the generator needs on the loop-back edge (reference earlier steps directly).
**Looping back into
the _same_ review node has only been seen to work once per run** — a second button click on the
re-entered review was observed not to continue. Unconfirmed, but test more than one iteration before
relying on it, and warn the user if the design depends on repeated loops.

---

#### Flow Control

**Loop**

```json
{
  "action": "loop",
  "config": {}
}
```

The loop iterates over an array. Inner actions that belong to the loop have `"parentId": "<loopActionId>"` on their action object.

Ports and data flow:

- Feed the array in via an edge to the loop's `in` port with `"data": { "$interpolate": "substitution", "value": { "source": "prevAction.out.items" } }`
- The loop fires its `loop` output port for each item → connects to first inner action's `in` port
- Reference the current item inside the loop as `{loopId}.loop.item` (and subfields like `{loopId}.loop.item.locale`)
- An inner action sends to the loop's `continue` port to advance to the next item (include a `result` input for any per-item result you want to collect)
- When all items are processed, the loop fires its `complete` port → continues the outer flow

Example edge from inner action back to loop:

```json
{
  "from": { "actionId": "<innerActionId>", "port": "out" },
  "to": { "actionId": "<loopActionId>", "port": "continue" },
  "inputs": {
    "result": {
      "$interpolate": "substitution",
      "value": { "source": "<innerActionId>.out.result" }
    }
  }
}
```

**Try / Catch**

```json
{ "action": "try-catch", "config": {} }
```

Wraps a sub-flow: inner actions carry `"parentId": "<tryCatchActionId>"`.
Output ports: `run` (enters the protected sub-flow), `success`, `error`.
Inner actions send back to the `continue` port to complete an iteration.

Typical use — skip items that fail rather than killing the whole run:

```
loop.loop → tryCatch.in ; tryCatch.run → externalImage.in ; … → tryCatch.continue ; tryCatch.success → loop.continue
```

---

#### Helper Actions

```json
{ "action": "json-parse", "config": {} }
```

Input: `data` (string). Output: `<actionId>.out.data` (object).

> ⚠️ **`json-parse` output is untyped**, exactly like `transform-json` output, and so is a webhook
> trigger's `out.payload` when its listener schema is just `{"type":"object"}`. Every downstream
> reference such as `{{<parseId>.out.data.styleCode}}` renders as a red **"Missing Variable"** chip.
> Put one typed `build-json-object` straight after the parse/trigger — e.g. a `product` property
> declared down to its scalar fields, fed by a single substitution of the whole parsed object — and
> point every later reference at `<buildId>.out.data.product.<field>`. Swapping a form+parse start
> for a webhook start then only rewires that one edge.

```json
{ "action": "json-stringify", "config": {} }
```

Input: `object`. Output: `<actionId>.out.data` (string).

```json
{
  "action": "json-path",
  "config": {
    "values": [
      { "name": "MyField", "path": "$.field" },
      { "name": "Other", "path": "$.other.nested" }
    ]
  }
}
```

Extract multiple values from a JSON object by JSONPath. Input: `data`.
Output: `<actionId>.out.value-0`, `<actionId>.out.value-1`, etc. (indexed by position in the `values` array, **not** by `name`).

```json
{
  "action": "build-json-object",
  "config": {
    "schema": "{\"type\":\"object\",\"properties\":{\"component\":{\"type\":\"string\"},\"items\":{\"type\":\"array\",\"items\":{\"type\":\"object\"}}}}"
  }
}
```

`config.schema` is a **stringified JSON Schema** describing the object to build. Supply one edge input
per top-level property. Output: `<actionId>.out.data` (object).

Edge inputs may be literal nested objects and literal arrays with handlebars or substitution leaves —
this is how content-item bodies and content-link arrays get assembled:

```json
"items": [
  { "_meta": { "schema": "http://bigcontent.io/cms/schema/v1/core#/definitions/content-link" },
    "contentType": "https://example.com/content/markdown",
    "id": { "$interpolate": "handlebars", "value": { "template": "{{createAction.out.contentItem.id}}" } } }
]
```

**Transform JSON** — the workhorse for reshaping data with no model call, no credits and no
nondeterminism. Prefer it over an agent for anything mechanical (string slicing, array remapping,
date formatting):

```json
{
  "action": "transform-json",
  "config": {
    "language": "jsonata",
    "jsonataQuery": "$map($, function($v) { { \"locale\": $v.locale, \"translation\": $v.value } })"
  }
}
```

or

```json
{
  "action": "transform-json",
  "config": {
    "language": "handlebars",
    "handlebarsTemplate": "# {{title}}\n\n{{#each items}}- {{this}}\n{{/each}}"
  }
}
```

Input: `data` — **must be a JSON object.** Output: **`<actionId>.out.jsonData`** (note: `jsonData`,
not `data`). The output may be a scalar; only the input is constrained.

> ⚠️ Passing a string or an array on `data` fails at runtime with _"Input data must be a JSON object"_.
> This bites most often when feeding it a `json-path` result (`out.value-0` is a scalar) or a
> `translation-agent` result (`out.text` is an array).
>
> **Fix by giving it an object it can navigate rather than by wrapping the value.** The trigger payload
> is already an object, and edge inputs can reference any prior action — so instead of
> `data: <jsonPath>.out.value-1` with query `$substringAfter($, "PDP ")`, use
> `data: <trigger>.out.payload` with query `$substringAfter(payload.label, "PDP ")`. One node, no
> wrapper, and it no longer depends on a positional `value-N`.

> ⚠️ **`jsonataQuery` is limited to 1,000 characters — enforced by the editor, not by import.** An
> over-long query imports cleanly and then fails to save/open with _"jsonataQuery should NOT be longer
> than 1000 characters"_. To stay under: minify (no whitespace), shorten lookup keys
> (`$substring(key,0,3)`), factor out shared prefixes (`"6ac4e2"&$lookup(…)`), use regex replaces
> instead of chains, drop optional fields, or split across two transforms.

> ⚠️ **`transform-json` output is untyped.** The editor can't know the query's output shape, so
> downstream inputs that reference `<transformId>.out.jsonData.<x>` show as red **"Missing Variable"**
> chips and the variable picker can't list them. When a transform feeds an extension action (or
> anything the user will edit in the UI), put a `build-json-object` with a declared `config.schema`
> straight after it, pass the values through, and reference `<buildId>.out.data.<x>` downstream.

Handy jsonata: `$substringAfter(path, "prefix")`, `$trim()`, `$append(existing, [new])`, `$match()`,
`$map(arr, function($v){ … })`.

**Before adding a `transform-json` at all, check whether `build-json-object` can do the job.** For a
known, small set of values a literal structure with handlebars leaves is simpler and has no input-type
constraint — e.g. a single-locale translations array is
`"translations": [ { "locale": "fr-FR", "translation": { "$interpolate": "handlebars", "value": { "template": "{{translate.out.text.0.value}}" } } } ]`
against a fully-declared schema, which removes a node and a failure mode. Reach for `transform-json`
when the shape is genuinely dynamic.

```json
{ "action": "split-file-name", "config": {} }
```

Input: `filePath`. Output: `baseName`, `extension`, `directoryPath`.

```json
{ "action": "encode-url", "config": {} }
```

Input: `url`. Output: `encodedUrl`.

```json
{ "action": "get-item-from-list", "config": {} }
```

Input: `list`, `howToSelectItem` (`"first"`, `"last"`, `"index"`), `position`. Output: `item`.

```json
{ "action": "output-chat-message", "config": {} }
```

Input: `message`, `attachments`. No meaningful output (terminal node for messaging / debugging).

```json
{ "action": "data-output-csv", "config": { "columns": [] } }
```

Input: `data` (array). Generates a CSV file as output (terminal). The action name is
`data-output-csv`, not `output-csv`.

```json
{ "action": "output-json", "config": {} }
```

Inputs: `name`, `data`. Emits a JSON file (terminal).

#### Outbound HTTP request (`api-connect`)

Calls any HTTP endpoint — including another flow's webhook, which is how one flow starts another.
It is a core action: **no virtualAction entry**, empty `config`.

```json
{ "action": "api-connect", "config": {} }
```

⚠️ **Its input port is `request`, not `in`.** An edge into it looks like this (taken from a working
export):

```json
{
  "from": { "actionId": "<prevId>", "port": "out" },
  "to": { "actionId": "<apiConnectId>", "port": "request" },
  "inputs": {
    "method": "POST",
    "url": "https://api.amplience.net/hooks/<org>/<hubId>/<listenerUuid>",
    "headers": { "entries": [{ "name": "Content-Type", "value": "application/json" }] },
    "body": "<string>"
  }
}
```

- `method`, `url` — plain literals (or handlebars).
- `headers` — an object with an `entries` array of `{ name, value }`; not a flat map.
- `body` — a **string**. To send an object, serialise it first with `json-stringify`
  (`object` in, `out.data` out) and pass `<stringifyId>.out.data` by substitution. Avoid building
  JSON inside a handlebars template: values containing quotes or newlines (product copy, HTML)
  break it.
- **Output port is `response`** (confirmed from an export). It carries four fields:
  `<apiConnectId>.response.status` (HTTP status code), `.response.headers`, `.response.content`
  (raw body text) and `.response.jsonContent` (body parsed as JSON, when it is JSON).
  A webhook listener accepting a payload is the cheapest success check: read `response.status`.

**Fan-out pattern — one flow starting other flows.** Form (JSON array) → `json-parse` → typed
`build-json-object` → `loop` → `json-stringify` (`object` = `<loopId>.loop.item`) → `api-connect`
POST per target webhook (chained `response` → `request`) → loop `continue`, with a `result` such as
`<sku>: HTTP {{<postId>.response.status}}`. Each POST starts an independent run of the target flow,
so N items × M webhooks = N×M concurrent runs: check the targets don't write to a shared item (see
_Concurrent runs_), and keep demo batches small if each target run creates a review task. The body
must satisfy the target listener's `required` fields or the call is rejected.

**Set Custom Attributes** (for review filtering):

```json
{
  "action": "set-custom-attributes",
  "config": { "attributes": [{ "name": "SKU", "variable": "" }] }
}
```

---

#### Image Actions

All image-processing actions output via an **`image` output port** (not `out`). Reference the image as `<actionId>.image.image`.

**Remove background**

```json
{ "action": "image-remove-background", "config": {} }
```

Input: `image` (image object, substitution).

**Auto-crop** (trim whitespace)

```json
{ "action": "image-auto-crop", "config": {} }
```

Input: `image`.

**Crop / resize / pad**

```json
{ "action": "image-crop", "config": {} }
```

Input: `image`, `width` (px), `height` (px), `position` (e.g. `"MC"` for middle-centre), `allowUpscaling` (bool), `padding` (px as string, e.g. `"16"`).

**Update image tags**

```json
{ "action": "update-image-tags", "config": {} }
```

Input: `image`, `add` (array of tag strings, substitution), `remove` (array), `caseInsensitive` (bool).

**External image** (load from URL)

```json
{ "action": "external-image", "config": {} }
```

Input: `url` (string).
Output: `<actionId>.out.image` (standard `out` port, not `image` port).

**Image generation**

```json
{
  "action": "image-generation",
  "config": {
    "model": "gemini-3-pro-image",
    "modelParams": {
      "aspectRatio": "1:1",
      "size": "4K"
    }
  }
}
```

Input (via edge): **`prompt`** (string — a single prompt; there is no separate `systemPrompt` /
`userPrompt`) and `inputImages` (substitution, e.g. `<assetTriggerId>.out.images`).
Output: **`<actionId>.out.image`** — one image object, ready to pass by substitution to
`UploadImageAsset`'s `image` or into a review form.
Common models: `gemini-3-pro-image`, `gemini-3-1-flash-image`.

> Earlier versions of this skill listed `systemPrompt` / `userPrompt` / `numImages` inputs and an
> `out.images` array. A confirmed run uses the shape above. If a same-hub export shows the older
> shape, follow the export — and if it has `numImages`, pass a plain number literal, not handlebars.

---

#### Extension Actions (Amplience Dynamic Content)

Action name pattern: `<extensionId>-<actionName>`

Where `extensionId` is the base64-encoded extension ID from the GraphQL response, and `actionName` is the specific operation.

```json
{
  "action": "<extensionId>-updateContentItem",
  "config": {
    "instanceId": "<extensionInstanceId>"
  }
}
```

**Common DC actions and their input field names:**

| Action suffix         | Key inputs                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `getContentItem`      | `id`                                                                                                                        |
| `updateContentItem`   | `contentItemId`, `body` (object), `mode` (`"merge"` or `"replace"`)                                                         |
| `createContentItem`   | `contentTypeId` (**required**, the schema URI), `contentRepositoryId`, `label`, `body` (substitution), `folderId`, `locale` |
| `setWorkflowState`    | `id`, `workflowStateId`                                                                                                     |
| `publishContentItem`  | `contentItemId`                                                                                                             |
| `searchContentItems`  | `text`, `label`, `contentType`, `status`, etc.                                                                              |
| `localizeContentItem` | `id`, `locales` (array)                                                                                                     |
| `syncContentItem`     | `id`, `destinationHubId`                                                                                                    |

#### `mode` on `updateContentItem`: `merge` vs `replace`

`merge` is an object merge — it preserves fields you don't send, which is what you want when an agent
returns only the handful of properties that changed. **Its behaviour on arrays is not documented and
should not be assumed.** If a write involves an array (`items`, `translations`, any override list),
choose one of these rather than hoping:

- **You are rewriting the whole array anyway** → use `mode: "replace"` and build the _complete_ body,
  including the fields you aren't changing (`component`, `cols`, `gap`, …). Deterministic.
- **You need to append** → read the current array, append in a `transform-json` (`$append`), and write
  the whole array back. Correct under either merge semantics.

#### ⚠️ Concurrent runs will silently lose writes

Webhook-triggered flows often fire once per item, so a batch of N inputs means N simultaneous runs. If
those runs all read-modify-write the **same** content item, the last writer wins and the rest vanish
with no error anywhere. This is a favourite way to lose four fifths of a demo.

Design it out rather than mitigating it: give each run its own target content item, and have any
shared parent (a page container, an override list) pre-wired to point at those targets beforehand. If
a shared-parent write is unavoidable, do it in a separate single run after the batch has settled.

**Common DC actions and their outputs:**

- `getContentItem` → `out.contentItem` (object with `id`, `body`, `label`, `locale`, `workflow.state`, etc.)
- `updateContentItem` → `out.contentItem`
- `setWorkflowState` → `out.contentItem`
- `localizeContentItem` → `out.localizationJob`
- `getItemLocalizations` → `out.contentItems` (array)

**Common Content Hub actions** (note: PascalCase action names):

| Action suffix           | Key inputs                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `UploadImageAsset`      | `image`, `filename`, `name`, `mode` (`rename_unique`/`overwrite`), `inheritTags`, `assetRepositoryId`, `folderId` |
| `UpdateAssetAltText`    | `assetId`, `defaultAltText`, `altTextVariants` (LocalizedText object)                                             |
| `TransitionAssetStatus` | `assetId`, `newStatus` (`dam:draft`, `dam:review`, `dam:approved`, `dam:rejected`, `dam:archived`)                |

`UploadImageAsset` output: `out.asset.id`

`UploadImageAsset`'s `assetRepositoryId` and `folderId` take the **plain IDs** (not base64) from a
Content Hub folder link: open the target folder and read them off the URL,
`…?repoId=<assetRepositoryId>&folderId=<folderId>`.

---

### Edges array

Each edge connects two nodes and optionally maps data between them:

```json
{
  "id": "<uuid-v4>",
  "from": { "actionId": "<sourceActionId>", "port": "out" },
  "to": { "actionId": "<targetActionId>", "port": "in" },
  "inputs": {
    "<inputFieldName>": {
      "$interpolate": "handlebars",
      "value": {
        "template": "{{<sourceActionId>.out.<fieldPath>}}",
        "vars": {}
      }
    }
  }
}
```

> ⚠️ **One outgoing edge per port — critical constraint**
> Each port on an action may only have **one outgoing edge**. Workforce will reject a flow where two edges share the same `from.actionId` + `from.port` combination.
>
> **Fan-out pattern** (one action's data needed by two downstream actions): don't add a second edge from the same port. Instead, reference the upstream action directly in the later edge's `inputs`. Edge `inputs` can reference **any** prior action in the flow by its ID — they are not limited to the immediate predecessor. So if action A produces data that both B and C need, wire A → B, then wire B → C, and in the B→C edge's `inputs`, reference `A.out.field` directly alongside anything from B.

```json
// A → B edge: B gets A's output
{
  "from": { "actionId": "A", "port": "out" },
  "to":   { "actionId": "B", "port": "in" },
  "inputs": { "someField": { "$interpolate": "handlebars", "value": { "template": "{{A.out.field}}", "vars": {} } } }
}

// B → C edge: C gets both B's output AND A's output — no second edge from A needed
{
  "from": { "actionId": "B", "port": "out" },
  "to":   { "actionId": "C", "port": "in" },
  "inputs": {
    "bResult": { "$interpolate": "handlebars", "value": { "template": "{{B.out.result}}", "vars": {} } },
    "aField":  { "$interpolate": "handlebars", "value": { "template": "{{A.out.field}}", "vars": {} } }
  }
}
```

**Interpolation modes:**

_Handlebars_ — use for simple string values and string concatenation:

```json
{
  "$interpolate": "handlebars",
  "value": { "template": "{{actionId.out.field}}", "vars": {} }
}
```

_Substitution_ — use when passing structured objects/arrays (images, JSON objects) — preserves the type:

```json
{
  "$interpolate": "substitution",
  "value": { "source": "actionId.out.field" }
}
```

**Port names — verified against working exports. A wrong port name fails the entire import.**

| Action                                                                                                              | Output ports                                                      |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `human-review`                                                                                                      | `accepted`, `rejected`, **`expired`**                             |
| `human-review-v2`                                                                                                   | `accepted`, plus each `config.buttons[].id`                       |
| `ai-decision`                                                                                                       | `branch-0` … `branch-N`, `else`                                   |
| `decision`                                                                                                          | `branch-0` … `branch-N`, `else`                                   |
| `loop`                                                                                                              | `loop` (per item), `continue` (advance), `complete` (all done)    |
| `try-catch`                                                                                                         | `run`, `success`, `error`                                         |
| `image-crop`, `image-remove-background`, `image-auto-crop`, `image-normalize-background-color`, `update-image-tags` | `image`                                                           |
| `api-connect`                                                                                                       | `response` (fields `status`, `headers`, `content`, `jsonContent`) |
| `image-generation`, `external-image`, and everything else                                                           | `out`                                                             |

Input ports are always `in`, except `loop`, which also accepts `continue`, and `api-connect`, whose
input port is `request`.

Before handing over any generated flow, **mechanically check every edge's `from.port` against this
table**. It costs nothing and saves an import round-trip.

> If this table and a user's existing working export ever disagree, **the export wins.** It is what
> the platform actually accepted; this document is a description of it.

#### Where `$interpolate` is _mandatory_ — import validation enforces this

Import validation walks the **declared schema** of the target input and descends it. A literal value is
accepted only where the schema declares a scalar. Anywhere the schema bottoms out before the value
does, the value must be an `$interpolate` expression instead. Two consequences:

**1. An input declared `"__interpolationType": "substitution"` must always be an `$interpolate`.**
Look for this marker in the extension's `virtualActions` → `data.releases[0].inputSchema`. It is how
`createContentItem` / `updateContentItem` declare `body`:

```json
"body": { "title": "Content Item Body", "type": "object", "__interpolationType": "substitution" }
```

So a literal body object is rejected however well-formed. Build it in a `build-json-object` and pass it
by substitution:

```json
"body": { "$interpolate": "substitution", "value": { "source": "<buildActionId>.out.data.myBody" } }
```

**2. `build-json-object`'s `config.schema` must be declared all the way down to scalar leaves.**
This is the one that catches people out. A property declared as bare `{"type":"object"}` — or an array
whose `items` is bare `{"type":"object"}` — is treated as a **leaf**, and leaves reject literals:

```json
// ❌ config.schema: {"type":"object","properties":{"grid":{"type":"object"}}}
//    → "grid: should have required property '$interpolate'"
"grid": { "_meta": {…}, "component": "Grid", "items": [ … ] }

// ✅ declare the whole shape, then literals are accepted at each scalar
// config.schema:
// {"type":"object","properties":{"grid":{"type":"object","properties":{
//   "_meta":{"type":"object","properties":{"schema":{"type":"string"}}},
//   "component":{"type":"string"},"cols":{"type":"string"},
//   "overrideStyles":{"type":"boolean"},
//   "items":{"type":"array","items":{"type":"object","properties":{
//     "_meta":{"type":"object","properties":{"schema":{"type":"string"}}},
//     "contentType":{"type":"string"},"id":{"type":"string"}}}}}}}}
"grid": { "_meta": { "schema": "…" }, "component": "Grid", "cols": "1fr 1fr",
          "overrideStyles": false,
          "items": [ { "_meta": { "schema": "…content-link" }, "contentType": "…",
                       "id": { "$interpolate": "handlebars", "value": { "template": "{{create.out.contentItem.id}}" } } } ] }
```

Mixed literals and interpolations at the same level are fine — `id` declared as `{"type":"string"}`
accepts a hardcoded UUID on one element and a handlebars expression on the next.

Verbose schemas are the norm here, not a smell: look at any real `build-json-object` node in a working
export and you'll find a fully-specified schema. Generate them from small reusable helpers rather than
writing them by hand.

**One `build-json-object` can produce several named objects at once**, referenced as
`out.data.<propertyName>`. Use this to avoid a node per body when several content items are built from
the same upstream data.

**The documented exception:** `human-review`'s `input` array is a plain literal array — see that
action's section.

**Hardcoded values in edge inputs** — if an input should be a static value rather than a reference, use a handlebars template with no interpolation:

```json
{
  "contentItemId": "a02f4386-a948-4135-8e56-50ab42c67db6"
}
```

Or for a static string passed as an input property:

```json
{
  "mode": "merge"
}
```

---

### virtualActions array

`virtualActions` provides the full schema definitions for any action types that aren't core built-ins. **You must include a virtualActions entry for:**

- Any `template-{id}` action used (content generation templates)
- Any extension action used (`{extensionId}-{actionName}`)
- The `webhook-trigger` if used (include the payload schema)

**For the product description template**, use this canonical virtualAction:

```json
{
  "baseAction": "content-studio-template",
  "name": "template-Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnByb2R1Y3QtZGVzY3JpcHRpb24=",
  "label": "Product description",
  "description": "Create a new product description.",
  "category": "Content Generation",
  "inPorts": {
    "in": {
      "label": "Input",
      "schema": {
        "$id": "https://content-studio.app.amplience.net/product-description-brief.json",
        "type": "object",
        "properties": {
          "amp:brandVoice": { "title": "Brand voice", "type": "string" },
          "amp:tone": { "title": "Tone", "type": "string" },
          "locale": { "title": "Locale", "type": "string" },
          "category": { "title": "Product category", "type": "string" },
          "name": { "title": "Product name", "type": "string", "minLength": 1 },
          "features": { "title": "Product features", "type": "string", "minLength": 1 },
          "format": {
            "title": "Format",
            "type": "string",
            "oneOf": [
              { "title": "Paragraphs", "const": "paragraphs" },
              { "title": "Bullets", "const": "bullets" },
              { "title": "Paragraphs & Bullets", "const": "paragraphs_and_bullets" }
            ]
          },
          "maximumWordCount": {
            "title": "Maximum Word Count",
            "type": "number",
            "minimum": 30,
            "maximum": 240,
            "default": 60
          },
          "seoKeywords": { "title": "SEO keywords", "type": "string" },
          "additionalInstructions": {
            "title": "Custom instructions",
            "type": "string",
            "format": "markdown"
          }
        },
        "required": ["name", "features"]
      }
    }
  },
  "outPorts": {
    "out": {
      "label": "Output",
      "schema": {
        "$id": "https://content-studio.app.amplience.net/product-description.json",
        "type": "object",
        "properties": {
          "description": { "title": "Product description", "type": "string", "format": "markdown" }
        }
      }
    }
  },
  "data": {
    "templateId": "Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOnByb2R1Y3QtZGVzY3JpcHRpb24=",
    "outputPropertyName": "description"
  }
}
```

**For a webhook trigger**, use exactly this shape — a wrong shape imports fine and then crashes the
editor with _"Cannot read properties of undefined (reading 'schema')"_:

```json
{
  "baseAction": "webhook-trigger-base",
  "name": "webhook-trigger",
  "label": "Webhook Trigger",
  "data": {
    "webhookListeners": [
      { "webhookId": "V2ViaG9va0xpc3RlbmVyOjxVVUlEPg==", "schema": "{\n  \"type\": \"object\"\n}" }
    ]
  }
}
```

- The key is **`webhookId`**, not `id`. There is no `label` on a listener entry.
- `schema` is a **stringified** JSON Schema, not an object.
- No `config`, `inPorts` or `outPorts`.
- **Include every listener on the hub** (from the GraphQL query), as exports do — the trigger's
  dropdown then lets the user switch webhook in the editor without a re-import. No duplicates.

**For extension actions: never hand-build the virtualAction.** The real shape needs `baseAction:
"extension-action"`, `group: "INTEGRATIONS"`, `category`, `label`, `description`, `icon`,
`config.schema.properties.instanceId` (with `default` and a `oneOf` of `{title, const, type}` per
instance, plus `static`/`params`), `data.actionName`, `data.instances: [{id, releaseId}]` and
`data.releases: [{id, inputSchema, outputSchema}]`. A hand-built one — even a careful one — has been
seen to import and then crash the editor. Copy it unchanged from an export, as below.

**Best source by far: an existing flow export from the same hub.** If the user has shared any flow
JSON, harvest its `virtualActions` wholesale — they are already correct for that hub, including the
`instances[]` / `releases[]` blocks that are tedious to reconstruct. A quick way to build a reference
table:

```python
import json, glob
va = {}
for f in glob.glob('*.json'):
    for v in json.loads(json.load(open(f))['flow']).get('virtualActions', []):
        va.setdefault(v['name'], v)
```

**⚠️ Check the instance list on every harvested virtualAction.** Each VA embeds
`config.schema.properties.instanceId.oneOf` — the instances that were available _in the flow it was
exported from_. A VA lifted from flow A can therefore reject the instance flow B uses, failing with
**"Instance should be equal to constant"**. Before reusing one, confirm your `instanceId` is in its
`oneOf`; if not, copy the `oneOf` and `data.instances` blocks from another VA of the _same extension_
that does list it.

Worse, the enumerated instances imply a **release**. An action that only exists in a later extension
release will only be offered on instances running that release — so an action present in one flow may
be genuinely unavailable to another instance, not merely misconfigured. When that happens, prefer
deriving the value from data the flow already holds over adding the action. (Example: `GetAssetById`
exists only in Content Hub 1.2.0; but `UploadImageAsset` already returns `out.asset.id`, and the
filename and MIME type were chosen by the flow itself — so no lookup was needed at all.)

**If an action appears in no export**, first ask the user to drag that action onto any flow on the
hub in the editor, save, and export — then harvest it. That takes them two minutes and gives you a
known-good shape. Only as a last resort, clone a sibling from the same extension and swap
`name`, `label`, `description`, `data.actionName`, and each release's `inputSchema` / `outputSchema`,
keeping the `config.schema.properties.instanceId` and `data.instances` / `data.releases` blocks
untouched. This works, but it is the one part of a generated flow you cannot verify offline — so
**flag it explicitly to the user** rather than burying it, and give them the fallback: delete the node,
drag the real one from the palette, re-wire its edges. That is a two-minute fix if the hand-built
schema is wrong, and an hour of confusion if nobody mentioned it.

---

## Step 5: Output the flow

Produce the final JSON object with the `flow` field properly stringified:

```json
{
  "label": "My Flow Name",
  "description": "What this flow does.",
  "status": "ENABLED",
  "flow": "{\"actions\":[...],\"edges\":[...],\"virtualActions\":[...]}"
}
```

Then also provide a **plain English summary** of the flow you generated, so the user can verify it before importing.

### Step 6: Confirm it in the editor — a clean import is not a valid flow

Import validation is looser than the editor. A flow can import cleanly and then refuse to open
(_"Cannot read properties of undefined (reading 'schema')"_), and some limits — such as the
`jsonataQuery` length — are only enforced by the editor. Run-time errors are often generic too:
_"The data provided to the port was invalid"_ is reported against a node whatever the actual cause.

So don't treat a flow as working until the user has:

1. **Opened** it in the editor,
2. checked for red nodes and **"Missing Variable"** chips,
3. completed **one test run** and read the run log.

Tell them to do this, and ask for the run log or saved export if anything fails.

---

## Model IDs

> ⚠️ **Do not hardcode model IDs.** Model IDs in Workforce are base64-encoded internal references that go stale when Amplience retires models. Importing a flow with a retired model ID causes a "This flow contains actions that use retired AI models" warning, and the affected actions must be manually reconfigured in the UI before the flow can run.

**Always use `""` (empty string) or omit the `model` field entirely** in generated flows. This leaves it unset, and the UI will prompt the user to select a model. If the user provides a model ID from an existing working flow, reuse it — but flag that it may need updating if the model is later retired. (The validator reports populated models as a warning, not an error, for exactly this reason.)

Current models available in the Workforce UI (as of mid-2026): `GPT-5.2`, `Claude 4.5 Sonnet`, `Claude 4.5 Haiku`, `GPT-5`, `GPT-4.1`, `GPT-4.1 Mini`. These are display names only — the actual stored value is the internal ID chosen via the dropdown.

---

## Checklist before outputting

- [ ] Flow `label` starts with an emoji and ends with user's initials in `[XX]` format
- [ ] Flow `description` ends with hashtag tags (e.g. `#cms #dam`) and is 512 characters or fewer
- [ ] Every action has a unique UUID `id`
- [ ] Every edge has a unique UUID `id`
- [ ] Every edge `from.actionId` and `to.actionId` refers to a real action UUID
- [ ] **No port has more than one outgoing edge** — scan every `from.actionId + from.port` pair and confirm it is unique across all edges. Use the fan-out pattern (reference upstream actions directly in later edge `inputs`) instead.
- [ ] **No model IDs are hardcoded** — `model` fields are either empty or taken from a working flow the user provided
- [ ] Every extension action's `instanceId` appears in its own virtualAction's `instanceId.oneOf` list
- [ ] No two actions share a canvas position — overlapping nodes make the flow unreadable and can wedge the editor
- [ ] Webhook trigger uses a real `amp:webhookId` from the GraphQL response (or placeholder)
- [ ] All structured data (images, JSON objects) use `$interpolate: substitution`; all string values use `$interpolate: handlebars`; plain literals (numbers, static strings, literal arrays) have **no** `$interpolate` wrapper
- [ ] `human-review` edge: `input` array is a plain literal array (no `$interpolate`); only the `value` inside each item uses substitution
- [ ] `image-generation` edge uses a single `prompt` input (plus `inputImages`), and downstream steps read `<genId>.out.image`
- [ ] virtualActions entries exist for all template and extension action types used
- [ ] The `flow` field in the outer object is a JSON string (double-stringified), not a raw object
- [ ] Status is `ENABLED` unless the user specified otherwise
- [ ] **Every edge's `from.port` exists on that action type** — check against the port table above. `human-review` timeout is `expired`, never `else`
- [ ] Every edge's `to.port` is `in` (or `continue` for a loop, `request` for `api-connect`)
- [ ] Every `api-connect` edge sends `headers` as `{ "entries": [...] }` and a **string** `body` (via `json-stringify`); edges out of it use the `response` port
- [ ] Any webhook payload sent by another system or flow satisfies the target listener's `required` list
- [ ] **No orphan nodes** — every action except the trigger has at least one inbound edge
- [ ] The trigger's `amp:webhookId` also appears in the `virtualActions` `webhook-trigger` listener list, with no duplicate entries in that list
- [ ] json-paths match the **actual** trigger payload shape (DC default vs button-click vs Content Hub asset)
- [ ] Every input declared `__interpolationType` in its extension's inputSchema is an `$interpolate` expression (this includes `body` on create/update content item)
- [ ] Every `build-json-object` `config.schema` is declared down to scalar leaves — no bare `{"type":"object"}` properties, no arrays with bare object `items`
- [ ] Every `human-review` `description` is ≤ 100 characters
- [ ] Every `decision` leaf rule has `field` + `operator` + `value` (pass `""` for `!NULL`), and every `branches[].rules` has `logicGate` + `rules`
- [ ] Every `transform-json` `data` input is an object (not a `value-N` scalar, not an array — but note `translation-agent.out.text` IS an object) — prefer navigating the trigger payload over wrapping a value
- [ ] Every json-path fed from `<trigger>.out.payload` accounts for the request-body envelope — DC and Content Hub events need the `$.payload.` prefix; only custom-payload webhooks omit it
- [ ] Every `<actionId>.out.<field>` reference names a field the action actually outputs, and **every** reference to a given action uses the same field name — a single stale one (e.g. one `out.rules` left among corrected `out.content`s) passes structural validation and silently feeds an empty string downstream
- [ ] Any array write uses `mode: "replace"` with a complete body, or read-append-write
- [ ] Concurrent runs of this flow don't write to a shared content item
- [ ] Placeholders use a greppable prefix (e.g. `REPLACE_WEBHOOK_ID__…`) and every one is listed for the user
- [ ] Webhook virtualAction uses `webhookId` + **stringified** `schema`, with every hub listener included
- [ ] Webhook ID = `base64("WebhookListener:<last URL segment>")`
- [ ] Extension virtualActions copied unchanged from a same-hub export, never hand-built
- [ ] Review steps use `human-review-v2` where possible; output ports are `accepted` + button ids
- [ ] Every review edge has a non-empty `label` and a `description` ≤ 100 characters
- [ ] Review form schema has no template-only `ui:component` (e.g. `ai-rich-text`)
- [ ] Review outputs read from `accepted.data.<field>` or `<buttonId>.reviewTask.data.<field>`, only for fields in the form schema; nothing reads `accepted.updatedBy` as content
- [ ] Template `format` matches the _whole_ intended output (`paragraphs_and_bullets` for mixed copy)
- [ ] Every `jsonataQuery` ≤ 1,000 characters
- [ ] Any `transform-json` feeding an extension action is followed by a typed `build-json-object`
- [ ] Random or unique values are generated in `transform-json`, not by a language model
- [ ] **The user has opened the imported flow, seen no red nodes or "Missing Variable" chips, and completed one test run** (Step 6)

Run these as an actual script over the generated JSON, not as a mental pass. Import validation is
all-or-nothing, and its errors identify edge UUIDs or input names rather than explaining the rule, so
one typo costs a full round-trip with the user.

**`scripts/validate_flow.py` ships with this skill and does all of the above**, including walking each
target action's declared schema to check interpolation requirements structurally rather than by rule of
thumb. Point it at a directory of generated flow JSON:

```bash
python3 scripts/validate_flow.py <dir-of-flow-json> [virtualactions.json]
```

Pass a harvested `virtualactions.json` (see the harvest snippet in the virtualActions section) to get
`__interpolationType` checking on extension inputs. Exit code is non-zero on any error; warnings
(⚠️) don't fail the run but should each be read. Add `--allow-models` when patching a user's saved
export, where models are legitimately set. Regression-test
it by deliberately breaking a flow — if a mutation isn't caught, the check is missing.

Older copies of the script have gaps to treat as false positives: they don't know
`human-review-v2`'s `accepted` and button ports (reported as bad ports), flag `form-trigger`, chat
and `asset-trigger` starts as orphans (only `webhook-trigger` was exempted), report a trigger with
several fields as "inconsistent output fields", and don't know `api-connect`'s `response` output
port. The current script handles all of these, and also checks `human-review-v2` labels and
descriptions. If yours reports them, check by hand rather than "fixing" a correct flow.

---

## Troubleshooting (symptom → likely cause)

| Symptom                                                                               | Likely cause                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imports, then editor shows _"Cannot read properties of undefined (reading 'schema')"_ | Hand-built virtualAction — usually the webhook trigger (`id` instead of `webhookId`, or object `schema`) or an extension action. Replace with the exact shape / a same-hub export.                                                                   |
| _"jsonataQuery should NOT be longer than 1000 characters"_ (editor only)              | Query too long — minify or split.                                                                                                                                                                                                                    |
| Red **"Missing Variable"** chips on inputs                                            | Referencing untyped output — `transform-json`, `json-parse`, or a webhook payload whose listener schema is bare `{"type":"object"}` — add a typed `build-json-object` and reference that. Or a reference to a field that doesn't exist on that step. |
| Webhook is called but no run appears                                                  | The payload is missing a field the listener schema marks `required` (possibly also a `null` sent for a declared `string`) — the listener rejected it.                                                                                                |
| _"The data provided to the port was invalid"_ on a review node                        | Empty review `label`, description > 100 chars, or a genuinely bad data mapping — check `label` first.                                                                                                                                                |
| Same error on any other node                                                          | A `$.id`/`$.label` path missing the `payload.` envelope, an input resolving to `undefined`, or a stale output field name. Read the run log's actual values.                                                                                          |
| Review opens with _"field can't be matched with a control"_                           | Template-only `ui:component` in the review form schema.                                                                                                                                                                                              |
| Downstream step gets nothing from a review                                            | Field not declared in the review form schema, or wrong path (`accepted.data.<field>` / `<buttonId>.reviewTask.data.<field>`).                                                                                                                        |
| A text field contains a base64 `User:` ID                                             | Mapped `accepted.updatedBy` instead of `accepted.data.<field>`.                                                                                                                                                                                      |
| `UNKNOWN_PORT` naming an edge UUID                                                    | Wrong `from.port` — check the ports table.                                                                                                                                                                                                           |
| _"Instance should be equal to constant"_                                              | `instanceId` not in that virtualAction's `oneOf`.                                                                                                                                                                                                    |
| Webhook never fires                                                                   | Sender not configured (the mutation only creates the listener), or — for Content Hub — the upload wasn't in the exact subscribed folder.                                                                                                             |
| Rewritten copy has the wrong overall structure                                        | Template `format` applies to the whole output.                                                                                                                                                                                                       |
| Second regenerate click on the same review does nothing                               | Re-entering the same review node more than once per run — see Human review v2.                                                                                                                                                                       |

When reporting bugs back, ask for the **saved export** and the **run log** — together they settle
almost every case faster than reasoning from the generated JSON.

---

## Dynamic Content tips

- **Repository and folder IDs aren't in the address bar.** They appear in the DC UI's own API calls
  when you click a folder — browser Network tab:
  `api.amplience.net/v2/content/content-repositories/<repositoryId>/content-items?…&folderId=<folderId>`.
- **Content Hub repository and folder IDs** are in the folder's URL (`?repoId=…&folderId=…`) and are
  used as-is, not base64-encoded.
- **Media endpoint** is the segment after `/i/` in any asset URL
  (`https://cdn.media.amplience.net/i/<endpoint>/<name>`).
- **Hub ID** is in the Workforce URL (base64 `CMSHub:<org>/<hubId>`).
- **Content type registration fails with `[json] Syntax error`** → the saved schema itself is
  malformed — usually leftover starter text or smart quotes from pasting through a rich-text editor.
  Have the user clear the schema editor and paste from a code block.

---

## Tips

- **Start simple** — for first drafts, generate the minimal working flow. The user can refine in the UI.
- **Placeholder IDs** — if you don't have real extension/webhook IDs, use clearly marked placeholders like `"REPLACE_WITH_EXTENSION_INSTANCE_ID"` and call them out at the end.
- **Reuse patterns from existing flows** — if the user has shared an existing flow export, borrow its extension/template IDs and virtualActions entries directly; they're already correct for their hub.
- **Working exports outrank this document.** These notes are a description of the platform, not the platform. Wherever a user's live flow disagrees with anything written here, follow the flow and say so — then the correction can be folded back in.
- **Read the live delivery output before designing a content write.** `https://<hub>.cdn.content.amplience.net/content/id/<id>?depth=all&format=inlined` (or the staging host for unpublished) reveals the real nesting, and reusable child item IDs you would otherwise ask the user to create. Assumed-flat structures that are actually nested produce a deliverable that imports fine and renders wrong.
- **Report placeholders, don't hide them.** List every unresolved ID at the end, grouped by who has to supply it, so the user can fill them in one pass.
- **Once the user has imported and edited a flow, re-read their saved export before changing anything.** They will have set models, repositioned nodes, renamed labels, and possibly rewired branches in the UI. Patch their file surgically; regenerating from your own script silently discards all of it. Validate with model checking relaxed, since models are legitimately populated by then.
- **Grep for every reference to an action's output when you correct one.** A field-name fix applied in
  one edge and missed in another is invisible to structural validation and produces a flow that runs
  green while quietly dropping data. Same for a path fix.
- **A placeholder the user pastes to get past validation will still be there on demo day.** `"Be nice."` in a brand guide passes every structural check. Call out any config value that is obviously provisional when you next look at their file.
- **Long custom prompts** — for `custom-agent` nodes, write the full prompt in `config.prompt` as a single escaped string. The UI renders it as a text area.
- **Positions** — keep positions sensible so the canvas is readable, but they're purely cosmetic. A vertical linear flow at x≈860, starting at y≈50, with y increments of 120 is a good default.
