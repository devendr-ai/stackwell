// Adds the Expo account and project ID from eas-project.local.json, which stays out of the public repo
// (.gitignore) but is uploaded with EAS builds (.easignore).
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const file = path.join(__dirname, "eas-project.local.json");
  const local = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  return {
    ...config,
    ...(local.owner ? { owner: local.owner } : {}),
    extra: { ...config.extra, ...(local.projectId ? { eas: { projectId: local.projectId } } : {}) },
  };
};
