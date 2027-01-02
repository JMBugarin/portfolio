---
title: Parity
started: 2026-11-21
tint: ['#d3e3ee', '#354a66']
summary: Keeps a streaming LLM reply going when its server dies. I killed vLLM servers on a GPU in the middle of 60 replies, and all 60 finished.
description: A Go gateway for vLLM. When the server behind a streaming reply dies, it carries the reply on from another one without losing or repeating a token.
result:
  value: 30 of 30
  label: replies matched the uncut ones, token for token, after I killed the vLLM server behind them on an NVIDIA A10. That was with vLLM's batch-invariant mode on.
stack: [Go, vLLM, Kubernetes, Server-Sent Events, Prometheus, OpenTelemetry, GitHub Actions]
code: https://github.com/JMBugarin/parity
problem: When a server dies halfway through a streaming reply, the reader is left with half an answer. Trying again starts from the beginning, and with sampling on, the second answer won't match the half already on screen. A load balancer can't help, because it doesn't know which tokens the reader has seen.
solution: Parity sits between the reader and several vLLM servers and keeps the IDs of the tokens it has sent. When a server fails or stalls, it asks another one to continue from exactly those tokens and joins the rest onto the same stream. It checks each join against the text already sent. Most tests run on detsim, a small deterministic engine I wrote that stands in for vLLM and fails on command.
flow:
  - - name: The reader
      does: Gets one stream, with nothing lost or repeated.
  - - name: Parity
      does: Keeps the ID of every token it has sent.
  - - name: Server A
      does: Dies halfway through the reply.
    - name: Server B
      does: Carries on from the last token sent.
results:
  - "On a GPU, I killed one of two vLLM servers in the middle of 60 replies from Qwen3-1.7B. All 60 finished with every token. With vLLM's batch-invariant mode on, 30 of 30 matched the uncut reply. With it off, 6 of 30 did, and the rest drifted to other tokens."
  - "I also resumed 200 replies from three different points, one at a time and eight at a time. With the mode on, none of the 1,200 differed from the uncut reply. With it off, 48% to 97% did, depending on the point."
  - "After a kill, the reader waited 70 to 84 ms for the next token with the mode on. The mode isn't free: vLLM wrote 62% to 65% fewer tokens a second."
  - "On a CPU, the test sends 38 requests to vLLM v0.34.0 and cuts the connection after every event, first once and then twice in the same reply. All 730 replies had the same text, token IDs, finish reason and token counts as vLLM's own uncut answers. That took 880 resumes, 171 of them from the middle of a character."
  - "With the gateway's check of each join turned off, 15 of the first 100 replies had the prompt in the middle of the answer."
  - "10,000 seeded streams on detsim, each with at least one planned failure, matched the uninterrupted answers. The same checks catch seven bugs I put in on purpose."
  - "In 480 simulated failovers, most of the pause was the new server reading the prompt again. With 8,192 tokens to read, the median was 418 to 420 ms, or 8 to 9 ms if that server already had the prompt cached. The simulators charge 50 µs for each token that isn't cached."
  - "On a local Kubernetes cluster with 16 new replies a second, all 4,239 finished while I restarted, evicted and killed servers, 159 of them after a resume. When I killed the servers behind a gateway that only forwards, 75 of 1,264 replies broke off."
  - "CI runs 105 Go tests with the race detector, 20 seconds of fuzzing on the stream reader, the 10,000 seeded streams, and three Kubernetes runs that delete the pod behind a live reply."
struggles:
  - issue: "Resuming in the middle of a character leaks the prompt. Some characters, emoji included, are split across several tokens. When I asked vLLM v0.34.0 to continue from inside one, the first text it sent back was the whole prompt."
    fix: "I traced it to the way its detokenizer is primed with the prompt. A token now counts as sent only once its text is out, so with one token per event a resume never starts inside a character. When vLLM sends several tokens at once it can. The gateway then has the new server decode the tokens through a separate endpoint and sends that text until the server's own stream agrees with it. If the two contradict each other, that attempt fails."
  - issue: "The seeded test couldn't tell whether its failures had happened. With the header that triggers them renamed, no server failed and all 10,000 streams still passed."
    fix: "Each stream now lists how every attempt must end, and the test fails if one ends any other way or the token counts are missing. Each planted bug also has to give the exact error the design document names for it."
  - issue: "In the first session on EKS, one rolling restart answered 2 of 48 requests with a 502, although the same files had passed on my laptop. The old servers stopped two seconds after Kubernetes took them out of service, and the gateway may still have had their addresses from DNS."
    fix: "They now wait 10 seconds. The next session finished 297 of 297 replies, but its load ended before the old servers did, so it doesn't prove the fix. On a local cluster with the DNS settings of EKS, five restarts with 2 seconds failed 89 of 1,202 replies, and three with 10 seconds failed none of 1,033."
next:
  - "Measure the pause with long prompts and with two GPUs on a busy server. So far the prompts were short and both servers shared one GPU."
  - "Repeat the restarts on EKS and keep the load running until the old servers are gone."
---
### Decisions

- **Promises first.** The guarantees document says what a client gets, under which conditions, and what isn't promised. Each row names the experiment behind it.
- **Continue from tokens, not text.** The prompt is rendered once, and every attempt uses vLLM's token-in, token-out endpoint.
- **An error beats a wrong answer.** If the gateway can't check where a reply left off, it drops that attempt. A reply gets at most two resumes, and after that it ends with an error.

### Limits

- The GPU test used one small model, short prompts and replies of 320 tokens. While I killed servers, no other request ran.
- The reply is only identical with greedy decoding, no frequency or presence penalty, and the same image and flags on every server. On a GPU, it also needs vLLM's batch-invariant mode. With sampling on, the continuation is a valid reply but not the same one, because the random state restarts at the join.
- A reply with a fixed JSON format can't be resumed once it has started. vLLM starts its grammar again for each request, so a cut one ends with an error.
- It doesn't cover the reader's own connection dropping, or the gateway itself crashing.
