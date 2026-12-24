export const APPLICATION_FIELD_LENGTHS = {
  farmName: { min: 3, max: 100 },
  registryNumber: { min: 3, max: 40 },
  region: { min: 2, max: 60 },
  motivation: { min: 20, max: 1000 },
} as const;

export const APPLICATION_SUBMIT_LIMIT_PER_MINUTE = 5;
