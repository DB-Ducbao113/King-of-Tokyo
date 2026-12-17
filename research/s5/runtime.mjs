/**
 * Serializable FIFO effect queue with explicit, actor-scoped choice pauses.
 *
 * Handlers mutate the supplied state synchronously. This runtime intentionally
 * does not own the transaction: callers must run/choose on a cloned draft and
 * commit that draft only after success. An error may leave a draft partially
 * changed, so do not publish it. Example:
 *
 *   const draft = structuredClone(committedState);
 *   runtime.run(draft, jobs);
 *   committedState = draft;
 *
 * Each call to run/choose has its own maxSteps guard. Every job and choice is
 * JSON data; no functions or object references need to survive persistence.
 */

const isRecord = (value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const nonemptyString = (value) => typeof value === "string" && value.trim().length > 0;

function assertJSONData(value, path, ancestors = new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return;
    throw new TypeError(`${path} must contain only finite JSON numbers`);
  }
  if (!Array.isArray(value) && !isRecord(value)) {
    throw new TypeError(`${path} must contain only JSON data`);
  }
  if (ancestors.has(value)) throw new TypeError(`${path} must not contain circular references`);
  ancestors.add(value);

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.hasOwn(value, index)) throw new TypeError(`${path} must not contain array holes`);
      assertJSONData(value[index], `${path}[${index}]`, ancestors);
    }
    for (const key of Reflect.ownKeys(value)) {
      if (key === "length") continue;
      if (typeof key !== "string" || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length) {
        throw new TypeError(`${path} must not contain extra array properties`);
      }
    }
  } else {
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") throw new TypeError(`${path} must not contain symbol keys`);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new TypeError(`${path} must contain enumerable data properties only`);
      }
      assertJSONData(descriptor.value, `${path}.${key}`, ancestors);
    }
  }
  ancestors.delete(value);
}

function assertJobs(jobs, path) {
  if (!Array.isArray(jobs)) throw new TypeError(`${path} must be an array of jobs`);
  for (let index = 0; index < jobs.length; index += 1) {
    const job = jobs[index];
    if (!isRecord(job) || !nonemptyString(job.kind)) {
      throw new TypeError(`${path}[${index}] must be an object with a nonempty kind`);
    }
    assertJSONData(job, `${path}[${index}]`);
  }
}

function snapshotJobs(jobs, path) {
  assertJobs(jobs, path);
  return JSON.parse(JSON.stringify(jobs));
}

function assertChoice(choice) {
  if (!isRecord(choice) || !nonemptyString(choice.actorId)) {
    throw new TypeError("Choice requires a nonempty actorId");
  }
  if (!Array.isArray(choice.options) || choice.options.length === 0) {
    throw new TypeError("Choice requires at least one option");
  }
  const ids = new Set();
  choice.options.forEach((option, index) => {
    if (!isRecord(option) || !nonemptyString(option.id) || !nonemptyString(option.label)) {
      throw new TypeError(`Choice option[${index}] requires nonempty id and label`);
    }
    if (ids.has(option.id)) throw new TypeError(`Duplicate choice option id: ${option.id}`);
    ids.add(option.id);
    assertJobs(option.jobs, `Choice option[${index}].jobs`);
  });
  assertJSONData(choice, "choice");
}

export class EffectRuntime {
  #handlers;
  #maxSteps;
  #audit;

  constructor({ handlers, maxSteps = 1000, audit = null } = {}) {
    if (!(handlers instanceof Map) && !isRecord(handlers)) {
      throw new TypeError("EffectRuntime requires a handlers object or Map");
    }
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) {
      throw new RangeError("maxSteps must be a positive safe integer");
    }
    this.#handlers = new Map(handlers instanceof Map ? handlers : Object.entries(handlers));
    for (const [kind, handler] of this.#handlers) {
      if (!nonemptyString(kind) || typeof handler !== "function") {
        throw new TypeError("Each handler must have a nonempty kind and be a function");
      }
    }
    this.#maxSteps = maxSteps;
    if(audit!==null&&(typeof audit.schedule!=="function"||typeof audit.record!=="function"))
      throw new TypeError("Audit requires schedule and record");
    this.#audit=audit;
  }

  #schedule(state,jobs,parent=null) {
    if(this.#audit)for(const job of jobs)job._trace=this.#audit.schedule(state,job,parent);
    return jobs;
  }

  #assertState(state) {
    if (!isRecord(state)) throw new TypeError("State must be an object");
    assertJobs(state.queue, "state.queue");
    if (!Object.hasOwn(state, "pendingChoice")) {
      throw new TypeError("State requires pendingChoice (null or a choice)");
    }
    if (state.pendingChoice !== null) assertChoice(state.pendingChoice);
  }

  /** Validate a saved queue and every offered branch without running it. */
  validateSnapshot(state) {
    this.#assertState(state);
    const visit = jobs => {
      for (const job of jobs) {
        if (!this.#handlers.has(job.kind))
          throw new Error("Unknown effect job kind: " + job.kind);
        if (job.kind === "choice") {
          assertChoice(job);
          for (const option of job.options) visit(option.jobs);
        }
      }
    };
    visit(state.queue);
    if (state.pendingChoice)
      for (const option of state.pendingChoice.options) visit(option.jobs);
    return true;
  }

  /**
   * Append initial jobs after existing queued work, then drain until a choice
   * pauses execution or the queue empties. Returns the same mutable state.
   */
  run(state, initialJobs = []) {
    this.#assertState(state);
    const incoming = snapshotJobs(initialJobs, "initialJobs");
    state.queue.push(...this.#schedule(state,incoming));
    if (state.pendingChoice !== null) return state;

    let steps = 0;
    while (state.queue.length > 0 && state.pendingChoice === null) {
      if (steps >= this.#maxSteps) {
        throw new RangeError(`EffectRuntime exceeded maxSteps (${this.#maxSteps})`);
      }
      const next = state.queue[0];
      const handler = this.#handlers.get(next.kind);
      if (handler === undefined) throw new Error(`Unknown effect job kind: ${next.kind}`);

      const job = state.queue.shift();
      steps += 1;
      const candidates=this.#audit?[...state.queue]:null;
      const schedule=(jobs,path)=>{
        const tagged=this.#schedule(state,snapshotJobs(jobs,path),job._trace);
        if(candidates)candidates.push(...tagged);
        return tagged;
      };
      const api = Object.freeze({
        prepend: (jobs) => state.queue.unshift(...schedule(jobs, "api.prepend jobs")),
        append: (jobs) => state.queue.push(...schedule(jobs, "api.append jobs")),
        choice: (choice) => {
          if (state.pendingChoice !== null) throw new Error("A choice is already pending");
          assertChoice(choice);
          state.pendingChoice = JSON.parse(JSON.stringify(choice));
          if(this.#audit)state.pendingChoice._trace={...job._trace,status:"paused",choiceActor:choice.actorId};
        },
      });
      const result = handler(state, job, api);
      if (result !== null && (typeof result === "object" || typeof result === "function")
          && typeof result.then === "function") {
        throw new TypeError("EffectRuntime handlers must be synchronous");
      }
      if(this.#audit){
        if(!state.pendingChoice)this.#audit.record(state,job._trace,"completed");
        const remaining=new Set(state.queue);
        for(const removed of candidates)
          if(!remaining.has(removed))this.#audit.record(state,removed._trace,"cancelled");
      }
      this.#assertState(state);
    }
    return state;
  }

  /**
   * Require the pending actor and an exact option id. Selected jobs run before
   * previously queued work; both the pause and queue survive JSON round-trips.
   */
  choose(state, actorId, choiceId) {
    this.#assertState(state);
    const choice = state.pendingChoice;
    if (choice === null) throw new Error("No pending choice");
    if (actorId !== choice.actorId) throw new Error("Unauthorized choice actor");
    const selected = choice.options.find((option) => option.id === choiceId);
    if (!selected) throw new RangeError(`Invalid choice id: ${String(choiceId)}`);

    const jobs = snapshotJobs(selected.jobs, "selected option jobs");
    state.pendingChoice = null;
    if(this.#audit)this.#audit.record(state,choice._trace,"completed",{choiceId,choiceActor:actorId});
    state.queue.unshift(...this.#schedule(state,jobs,choice._trace));
    return this.run(state);
  }
}
