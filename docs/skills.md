[← Back](..)

# Skills

Agent skills that come with the repo, for building content types, Workforce flows and brand fixture sets with an AI assistant such as Claude Code.

Skills live in [`.claude/skills`](../.claude/skills), one folder per skill, each with a `SKILL.md` at its root. They follow the [agentskills.io](https://agentskills.io) standard, so Claude Code picks them up automatically when it runs in this repo, and other assistants that read `.claude/skills` (GitHub Copilot, Codex) can use the same folders. To use one in the Claude app instead, zip the skill's folder and upload it as a skill.

A skill runs when you call it by name (for example `/amplience-create-flow`), or when you ask for something it covers ("describe this flow", "create a content type for a product card").

| Skill                                                                               | What it does                                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`amplience-content-type-schema-creator`](#amplience-content-type-schema-creator)   | Writes Amplience content type JSON schemas that follow the Amplience meta schema conventions |
| [`amplience-create-flow`](#amplience-create-flow)                                   | Writes an importable Amplience Workforce flow from a plain-English description               |
| [`amplience-describe-flow`](#amplience-describe-flow)                               | Explains what an exported Workforce flow does, step by step                                  |
| [`frontend-starter-brand-fixture-builder`](#frontend-starter-brand-fixture-builder) | Builds a local, gitignored fixture set from a brand's live homepage and featured products    |

## amplience-content-type-schema-creator

Creates Amplience content type schemas, partials and content modelling suggestions, following the Amplience Meta Schema (v2) and Core Schema conventions.

The skill is maintained by Amplience at [amplience/amplience-content-type-schema-skill](https://github.com/amplience/amplience-content-type-schema-skill), which is the place to find the latest version and its install instructions. A copy is vendored in [`.claude/skills/amplience-content-type-schema-creator`](../.claude/skills/amplience-content-type-schema-creator), and its `PROVENANCE.md` records the upstream commit it was taken from.

## amplience-create-flow

Creates an Amplience Workforce flow. It turns a plain-English description of an automation into flow JSON that imports straight into Workforce, with the structure, data mappings and extension IDs in place. It also helps debug a flow that won't import, shows red nodes or "Missing Variable" chips, or errors at run time.

### Prerequisites

- Access to Workforce on the hub the flow is for.
- The [Amplience Helper](https://chromewebstore.google.com/detail/amplience-helper/pgkkeoeeecldakiakjbgddmlanlokeef) browser extension makes importing and exporting flows a single click.

### Using it

1. Describe what the flow should do, or share material that describes the behaviour you want.
2. Run `/amplience-create-flow`, or ask for the flow to be planned and created. The assistant may use `amplience-describe-flow` to play back the plan or the JSON it produced.
3. Import the JSON into Workforce:
   - **With Amplience Helper** — on the flow listing page, click the import icon in the top right, select the file and choose **Open**.
   - **Without it** — open the GraphQL explorer at [https://api.amplience.net/graphql](https://api.amplience.net/graphql) and run the flow-creation mutation with the JSON. This route doesn't remap extension instance IDs, so any extension nodes will likely need re-selecting by hand after import.

The skill folder includes `scripts/validate_flow.py`, which checks the generated JSON before it is imported.

## amplience-describe-flow

Describes an Amplience Workforce flow. It takes a flow's exported JSON and explains it in plain language: the trigger, each action, the data passed between steps, branching, where people are involved and which integrations it uses. The result comes as a shareable HTML page, a Markdown file, or directly in chat.

### Prerequisites

- The [Amplience Helper](https://chromewebstore.google.com/detail/amplience-helper/pgkkeoeeecldakiakjbgddmlanlokeef) browser extension makes exporting a flow a single click.

### Using it

1. Export the flow from Workforce:
   - **With Amplience Helper** — open the flow and click the export icon in the top right.
   - **Without it** — take the flow ID from the URL, open the GraphQL explorer at [https://api.amplience.net/graphql](https://api.amplience.net/graphql), and run a query for exporting that flow with the ID as a variable.
2. Share the JSON file with the assistant and run `/amplience-describe-flow`, or ask it to describe the flow.

## frontend-starter-brand-fixture-builder

Builds a brand fixture set from a live site. It reads a brand's homepage and the products it features, and writes a local fixture set to `packages/content/fixtures/local/<brand>/`, including the brand's styling in the set's custom CSS item.

It's useful wherever a realistic, brand-shaped starting point helps and the result stays in a controlled environment: testing the starter against real-world content, preparing a demo, setting up a sandbox, or planning a migration of an existing site's content into Amplience.

Local sets are gitignored, so a brand's content stays on the machine that built it. The set serves offline in mock mode, seeds to a hub with `pnpm hub:import:content --set <brand>`, and appears in the Environment Manager alongside the checked-in sets. The content and imagery still belong to the brand, so anything beyond private testing and demos (a public site, say) uses content the brand has supplied or approved.

### Prerequisites

- A browser tool the assistant can drive (for example Claude in Chrome), which the skill uses to measure the live site's layout at several screen widths.

### Using it

Run `/frontend-starter-brand-fixture-builder` with the brand's homepage URL, or ask for a fixture set for that brand.
