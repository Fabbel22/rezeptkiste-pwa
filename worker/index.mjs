/* Einstieg für Cloudflare: verbindet die Logik aus app.mjs mit der Workers-Laufzeit. */
import { DurableObject } from "cloudflare:workers";
import { bearbeiteAnfrage, ListenLogik } from "./app.mjs";
import { WeckerLogik } from "./wecker.mjs";

export class Liste extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.logik = new ListenLogik(ctx, env);
  }

  bearbeite(aktion, daten) {
    return this.logik.bearbeite(aktion, daten);
  }

  alarm() {
    return this.logik.alarm();
  }
}

export class Wecker extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.logik = new WeckerLogik(ctx, env);
  }

  stellen(wecker) { return this.logik.stellen(wecker); }
  abstellen(id) { return this.logik.abstellen(id); }
  alarm() { return this.logik.alarm(); }
}

export default { fetch: bearbeiteAnfrage };
