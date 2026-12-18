// One budget shared by concurrent board snapshots and CLI card readers. A card
// read may also stat the file, so leave headroom for the rest of the process.
const MAX_CONCURRENT_READS = 16;
let active = 0;
let waiting = [];
let waitingHead = 0;

async function withFileReadLimit(operation) {
  if (active >= MAX_CONCURRENT_READS) {
    await new Promise((resolve) => waiting.push(resolve));
  } else {
    active += 1;
  }
  try {
    return await operation();
  } finally {
    if (waitingHead < waiting.length) {
      const next = waiting[waitingHead];
      waiting[waitingHead] = null;
      waitingHead += 1;
      if (waitingHead === waiting.length) {
        waiting = [];
        waitingHead = 0;
      } else if (waitingHead >= 256 && waitingHead * 2 >= waiting.length) {
        waiting = waiting.slice(waitingHead);
        waitingHead = 0;
      }
      next();
    } else {
      active -= 1;
    }
  }
}

function mapFileReads(items, operation) {
  return Promise.all(items.map((item, index) => withFileReadLimit(() => operation(item, index))));
}

module.exports = { mapFileReads, withFileReadLimit };
