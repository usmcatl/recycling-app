// Dynamic config on top of app.json. The web build is published twice on GitHub Pages:
// the real app at /recycling-app/ and a demo copy (sample data on the device) at
// /recycling-app/demo/. RC_WEB_BASE picks the path a build is served from.
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    baseUrl: process.env.RC_WEB_BASE || config.experiments.baseUrl,
  },
});
