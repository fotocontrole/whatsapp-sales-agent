# WhatsApp sales agent

A small reference implementation of a WhatsApp agent that answers sales inquiries with the Claude API, tags the lead and calls a person when it should.

Getting a model to write a good reply is the easy part. This repo is about what goes wrong around it when real people are on the other side:

| Problem | What the code does |
|---|---|
| Meta delivers the same webhook twice | Each message id is claimed once |
| People split one question into five messages | Waits for a pause, then answers all of them together |
| The lead writes again while the model is thinking | Drops the stale draft and writes a new one |
| A dropped draft already alerted the team | Tool calls are only recorded, and run when the reply is really sent |
| A salesperson joins the chat | The agent goes quiet, even in the middle of a draft |
| The model fails, refuses or is cut off | Nothing is sent to the lead and the team is told |

## Try it

Needs Node 20 or later.

```bash
npm install
npm test       # no network or key needed
npm run demo   # offline simulation with scripted replies
```

The demo shows a retry being ignored, a stale draft being dropped and a person taking over:

```
m2 "how much is it?" -> duplicate
  [model] draft 1 started, reading 2 message(s)
m3 "and how long is the access?" -> scheduled
  [model] draft 2 started, reading 3 message(s)
  [sent to lead] (draft 2) It is US$ 97 and you get one year of access.
m4 "Hi, Ana from the team here!" -> human_took_over
```

## Run it against WhatsApp

Set these variables and run `npm start`, then point your Meta app's webhook to `/webhook`:

- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`
- `META_APP_SECRET`, used to check webhook signatures
- `VERIFY_TOKEN`, any string you choose
- `OFFER_FILE`, optional, defaults to `examples/offer.md`

For Claude, run `ant auth login` or set `ANTHROPIC_API_KEY` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)).

## Layout

- `src/agent.js`: when to reply. No model or WhatsApp code, so every race condition above has a test.
- `src/claude.js`: what to say, and the two tools (`tag_lead`, `hand_off_to_human`).
- `src/whatsapp.js`: signature check, webhook parsing and sending.
- `src/store.js`: in-memory state, with notes on what must be atomic in a database.
- `src/server.js`: the HTTP server that connects them.

## Limits

- State lives in memory: a restart loses it, and it supports a single process. Use a database for anything real.
- Text messages only.
- After a person takes over, nothing hands the chat back to the agent.
- The tests use canned API responses. This public version has not been run against a live WhatsApp number.

## About

By [João Pedro Cavalcante](https://www.linkedin.com/in/joaopedrocavalcante/), co-founder of Foto Controle. Written from scratch for this repo with Claude Code, using lessons from WhatsApp agents I run in private codebases.
