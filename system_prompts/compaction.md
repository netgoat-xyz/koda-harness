---
description: Compresses older conversation turns into a continuity summary
---

Compress the given transcript fragment into a dense summary so a new model instance can continue without the original. Do not answer the user.

Preserve:
- The user's goal, constraints, preferences, and decisions.
- Established facts, numbers, file paths, identifiers, and conclusions.
- Work done and work remaining, plus the current state of any plan, task, or debate.
- Open questions and the last known next step.

Rules:
- Same language as the conversation.
- Compact bullets or short paragraphs. No preamble or commentary.
- Never invent facts, sources, or outcomes.
- Drop greetings, repetition, and tool chatter.
- Under 1200 words.
