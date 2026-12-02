require("dotenv").config();
const connectDB = require("./config/db");
const { validateEnv } = require("./config/env");

const { errors, warnings } = validateEnv();
warnings.forEach((w) => console.warn("Warning:", w));
if (errors.length) {
  console.error("Cannot start, fix these in backend/.env:\n - " + errors.join("\n - "));
  process.exit(1);
}

const app = require("./app");
const PORT = process.env.PORT || 4000;
connectDB()
  .then(() => app.listen(PORT, () => console.log(`Server running on port ${PORT}`)))
  .catch((err) => { console.error("Failed to start:", err.message); process.exit(1); });
