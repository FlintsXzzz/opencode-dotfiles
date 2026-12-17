---
description: "Turn a rough idea into a confirmed task list, then execute it task by task in fresh subagents. Use when the user wants to brainstorm scope first and implement after: `/brainstorm <idea>`."
---

# Brainstorm Command

Starting brief: $ARGUMENTS

## Workflow

### 1. Clarify
Read the brief above, then ask **at most 3** targeted questions that actually change the plan
(scope, constraints, success criteria). Skip any question the brief already answers.
If the brief is already unambiguous, say so and move on.

### 2. Task List
Produce a numbered task list. Each task MUST have:
- **Goal** - what the task achieves, in one sentence
- **Files/Scope** - the files or areas it touches
- **Verification** - the command or check that proves it worked
- **Stop condition** - when to stop (done, blocked, or needs a decision)

### 3. Confirm
Wait for the user to approve the list. They may edit, reorder, or drop tasks.
Proceed without waiting only if the brief explicitly says "proceed".

### 4. Execute
Once confirmed, execute tasks **one by one**:
- Run each task in a **fresh subagent** when the harness supports it, passing only that
  task's goal, scope, verification, and stop condition.
- Keep the main context for coordination and review - do not do the work inline.
- After each task, review the result against its verification and stop condition,
  then report a one-line status before starting the next.

## Rules
- No code changes before the list is confirmed.
- One task in flight at a time unless the user asks for parallel execution.
- If a task hits its stop condition (blocked or ambiguous), pause and report - do not improvise.
