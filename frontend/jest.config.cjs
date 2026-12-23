module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/lib/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: { module: 'nodenext', moduleResolution: 'nodenext', isolatedModules: true, types: ['jest', 'node'] } }] },
};
