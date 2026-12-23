const unit = require('../jest.config.cjs');

module.exports = { ...unit, rootDir: '..', testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'] };
