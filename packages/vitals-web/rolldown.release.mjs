import { defineConfig } from 'rolldown';

const output = (file) => ({ file, format: 'esm', codeSplitting: false, sourcemap: false });

export default defineConfig([
  { input: './.release-build/index.js', platform: 'browser', output: output('dist/index.js') },
  {
    input: './.release-build/worker/sensor.worker.js',
    platform: 'browser',
    output: output('dist/worker/sensor.worker.js'),
  },
]);
