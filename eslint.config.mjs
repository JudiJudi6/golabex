import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const noComments = {
  meta: { type: 'problem', schema: [], messages: { comment: 'Comments are not allowed (CLAUDE.md section 5, D23).' } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, messageId: 'comment' });
        }
      },
    };
  },
};

const sharedRules = {
  'golabex/no-comments': 'error',
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-misused-promises': 'error',
  '@typescript-eslint/no-explicit-any': 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-restricted-properties': [
    'error',
    { property: '$queryRawUnsafe', message: 'Use $queryRaw with a tagged template (CLAUDE.md section 5).' },
    { property: '$executeRawUnsafe', message: 'Use $executeRaw with a tagged template (CLAUDE.md section 5).' },
  ],
};

export default defineConfig(
  { linterOptions: { noInlineConfig: true } },
  { ignores: ['**/node_modules/**', '**/dist/**', '**/.next/**', 'backend/src/generated/**', '**/next-env.d.ts'] },
  {
    files: ['**/*.{ts,tsx,mjs,cjs}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['*.mjs', '*.cjs', '*/*.cjs', '*/*/*.cjs', '*/*.mjs'] } } },
    plugins: { golabex: { rules: { 'no-comments': noComments } } },
    rules: sharedRules,
  },
  {
    files: ['**/*.{mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'next/headers', message: 'Frontend has no server-side logic (D2).' },
            { name: 'next/image', message: 'Photos use a plain <img> with signed URLs (D11, D18).' },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "ExpressionStatement[directive='use server']", message: 'Server Actions are banned (D2).' },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'User content is plain text (D18).' },
        {
          selector: "Property:matches([key.name='dangerouslySetInnerHTML'], [key.value='dangerouslySetInnerHTML'])",
          message: 'User content is plain text (D18).',
        },
        {
          selector: 'AssignmentExpression:matches([left.property.name=/^(inner|outer)HTML$/], [left.property.value=/^(inner|outer)HTML$/])',
          message: 'User content is plain text (D18).',
        },
        {
          selector: "MemberExpression:matches([property.name='insertAdjacentHTML'], [property.value='insertAdjacentHTML'])",
          message: 'User content is plain text (D18).',
        },
        { selector: "JSXAttribute[name.name='style']", message: 'Inline styles break the nonce CSP (D18).' },
      ],
    },
  },
);
