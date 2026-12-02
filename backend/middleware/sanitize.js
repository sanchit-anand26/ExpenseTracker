// Blocks NoSQL-injection style input such as { "email": { "$gt": "" } }:
// removes any key that starts with "$" or contains "." from the body, query and params.
function clean(value, stats) {
  if (Array.isArray(value)) { value.forEach((v) => clean(v, stats)); return value; }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (key.startsWith("$") || key.includes(".")) { delete value[key]; stats.removed++; }
      else clean(value[key], stats);
    }
  }
  return value;
}

function sanitize(req, res, next) {
  const stats = { removed: 0 };
  ["body", "query", "params"].forEach((part) => { if (req[part]) clean(req[part], stats); });
  if (stats.removed) req.sanitized = stats.removed;
  next();
}

sanitize.clean = (v) => { const stats = { removed: 0 }; clean(v, stats); return stats.removed; };
module.exports = sanitize;
