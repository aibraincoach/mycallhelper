# Welcome wave 1 — artboard vs packet (PR flags)

Source: `design/canvas/Welcome.dc.html` vs build packet §4.1 / §6 / issue #16.

| Topic | Artboard | Shipped (packet + tests) | PR choice |
|-------|----------|---------------------------|-----------|
| Good to know bullets | 3 items | 5 items (includes browser-history split + recording reminder) | **Packet** — `tests/13-welcome.spec.ts` P2 |
| Name placeholder | "For example, Sarah" | "Sarah" | **Packet** — P2 |
| Action buttons | Inline in helper card | Fixed bottom bar (slice 06 behaviour) | **Behaviour** kept; pills styled per artboard |
| Recording reminder | Not on artboard | Required in packet | **Packet** — flagged for designer |
| Top bar title size | 20px bold | Packet tests lock 18px (`--bar-font-size`) | **Packet** — flagged for designer |
| Top bar subtitle | On Welcome artboard only | Shown only on `/welcome` route | **Behaviour** |