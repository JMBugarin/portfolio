---
title: Parity
started: 2026-11-21
tint: ['#d3e3ee', '#354a66']
summary: A gateway that will carry a streaming reply on when its server dies. Still being built.
description: A gateway for vLLM, still being built. When the server behind a streaming reply dies, it will carry the reply on from another one without losing or repeating a token.
result:
  value: In progress.
  label: The test engine that fails on command, the stream parser and the vLLM client are built. The gateway is next.
stack: [Go, vLLM, Server-Sent Events, GitHub Actions]
code: https://github.com/JMBugarin/parity
problem: When a server dies halfway through a streaming reply, the reader is left with half an answer. Trying again starts from the beginning, and with sampling on, the second answer won't match the half already on screen. A load balancer can't help, because it doesn't know which tokens the reader has seen.
solution: Parity will sit between the reader and several vLLM servers and keep the IDs of the tokens it has sent. After a failure it asks a healthy server to continue from exactly those tokens and joins the rest onto the same stream. So far I have pinned and checked the vLLM endpoints the gateway needs, and built the parts to test it with. The main one is detsim, a small deterministic engine that stands in for vLLM and fails on command.
flow:
  - - name: The reader
      does: Will get one stream, with nothing lost or repeated.
  - - name: Parity
      does: Will keep the ID of every token it has sent.
  - - name: Server A
      does: Dies halfway through the reply.
    - name: Server B
      does: Will carry on from the last token sent.
results:
  - "detsim can fail seven ways: a connection reset, an event cut in half, an early close, a stall, an error event, an abort, or a 503 before the first token."
  - "I checked the endpoints against vLLM v0.34.0, in its source and on a running server. The raw requests and streams are in the repo."
  - "CI runs 28 Go tests with the race detector, then 20 seconds of fuzzing on the stream reader."
struggles:
  - issue: "Resuming in the middle of a character leaks the prompt. Some characters, emoji included, are split across several tokens. When I asked vLLM v0.34.0 to continue from inside one, the first text it sent back was the whole prompt."
    fix: "I traced it to the way its detokenizer is primed with the prompt. In the design, a token now counts as sent only once its text has been released, so a resume never lands inside a character. detsim reproduces the behavior and a test covers it."
next:
  - "Build the gateway: notice a failure, pick another server and continue the stream."
  - "Test every promise in the guarantees document, starting with no lost, repeated or reordered tokens."
  - "Measure what re-reading the prompt costs after a failover."
---
### Decisions

- **Promises first.** The guarantees document says what a client gets, under which conditions, and what isn't promised. Each row needs an experiment behind it.
- **Continue from tokens, not text.** The prompt is rendered once, and every attempt uses vLLM's token-in, token-out endpoint.

### Limits

- There is no gateway to run yet.
- With sampling on, the continuation will be a valid reply but not the same one, because the random state restarts at the join.
- It won't cover the reader's own connection dropping, or the gateway itself crashing.
