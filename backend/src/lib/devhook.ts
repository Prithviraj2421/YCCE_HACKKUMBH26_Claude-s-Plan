"use client";
// Development/test-only hook. Mounts hand-written TEST FIXTURES so the runtime, bridge,
// mutation and repair paths can be exercised without a model. Not available in production.
import { AppMeta } from "./contracts";
import { useLab, GEN_STAGES } from "./store";
import { runtimeHost } from "./runtime/host";
import * as orch from "./orchestrator";

export function installDevHook() {
  if (process.env.NODE_ENV !== "development" || typeof window === "undefined") return;
  (window as any).__NEUROLAB_DEV__ = {
    mountFixture: async (meta: unknown, code: string) => {
      const m = AppMeta.parse(meta);
      const viewportExists = useLab.getState().view === "lab" && !!runtimeHost.get();
      useLab.getState().set({
        view: "lab", status: "mounting", stages: GEN_STAGES.map((s) => ({ ...s, status: s.id === "mount" ? "active" : "done" })),
        timings: { submit: Date.now() }, specs: m.parameters, params: Object.fromEntries(m.parameters.map((p) => [p.id, p.default])),
        mspecs: Object.fromEntries(m.measurements.map((x) => [x.id, x])), proofs: {},
        app: { id: "fixture-" + Date.now(), revision: 1, meta: m, code, model: "TEST-FIXTURE (no model)", prompt: "fixture" },
      });
      if (viewportExists) await orch.mountApp(useLab.getState().app!); // otherwise the new Viewport mounts it on creation
    },
    mountFixtureByName: async (name: string) => {
      const j = await (await fetch(`/api/dev/fixture?name=${encodeURIComponent(name)}`)).json();
      if (j.error) throw new Error(j.error);
      await (window as any).__NEUROLAB_DEV__.mountFixture(j.meta, j.code);
      return "mounted " + name;
    },
    host: () => runtimeHost.get(),
    store: useLab,
    orch,
  };
}
