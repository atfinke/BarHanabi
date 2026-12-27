// All changes to hands, knowledge or the table produce a checkpoint. Between
// checkpoints only transient gestures, presence and drafts can change. The
// before-image for a turn is therefore the prior checkpoint, including after
// adjacent layouts coalesce. Older full snapshots remain readable.
export function pack(event) {
  if (!event.preHands) return JSON.stringify(event);
  const { preHands, preTable, preKnowledge, ...after } = event;
  return JSON.stringify({ ...after, before: "previous" });
}

export function unpack(text, previous) {
  const event = JSON.parse(text);
  if (event.before === "previous") {
    if (!previous) throw new Error("Missing replay checkpoint");
    event.preHands = previous.hands;
    event.preTable = previous.table;
    event.preKnowledge = previous.knowledge;
    delete event.before;
  }
  return event;
}
