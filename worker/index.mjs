/* Einstieg für Cloudflare: verbindet die Logik aus app.mjs mit der Workers-Laufzeit. */
import { DurableObject } from "cloudflare:workers";
import { bearbeiteAnfrage, ListenLogik } from "./app.mjs";

export class Liste extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.logik = new ListenLogik(ctx);
  }

  bearbeite(aktion, daten) {
    return this.logik.bearbeite(aktion, daten);
  }

  alarm() {
    return this.logik.alarm();
  }
}

export default { fetch: bearbeiteAnfrage };
