// Checks the settings the server needs. Returns { errors, warnings } so the caller can decide what to do.
const PLACEHOLDERS = ["change_this_to_a_long_random_string", "your_secret_here", "secret", "changeme"];

function validateEnv(env = process.env) {
  const errors = [], warnings = [];
  if (!env.MONGO_URI) errors.push("MONGO_URI is missing");
  else if (!/^mongodb(\+srv)?:\/\//.test(env.MONGO_URI)) errors.push("MONGO_URI must start with mongodb:// or mongodb+srv://");
  else if (/<db_password>|<password>/.test(env.MONGO_URI)) errors.push("MONGO_URI still contains the <password> placeholder");

  if (!env.JWT_SECRET) errors.push("JWT_SECRET is missing");
  else if (PLACEHOLDERS.includes(env.JWT_SECRET.toLowerCase())) errors.push("JWT_SECRET is still the example value, set your own long random string");
  else if (env.JWT_SECRET.length < 16) warnings.push("JWT_SECRET is short, use at least 16 random characters");

  if (!env.CLIENT_URL) warnings.push("CLIENT_URL is not set, using http://localhost:5173 for CORS");
  if (env.PORT && Number.isNaN(Number(env.PORT))) errors.push("PORT must be a number");
  return { errors, warnings };
}

module.exports = { validateEnv };
