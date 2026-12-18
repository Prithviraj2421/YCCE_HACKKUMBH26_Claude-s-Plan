// Prints a browser snippet that mounts a TEST FIXTURE through the dev hook (development only).
const name = process.argv[2] || "pendulum";
const f = require(`./${name}.fixture.js`);
process.stdout.write(`await window.__NEUROLAB_DEV__.mountFixture(${JSON.stringify(f.meta)}, ${JSON.stringify(f.code)}); "mounted"`);
