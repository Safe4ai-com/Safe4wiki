// Complete example wikis shipped with Safe4wiki (generated with real models).
// Card metadata is kept here so the pages (~1 MB) load only when a demo is opened.
export const demoWikis = [
  {
    id: 'microsoft/vscode',
    owner: 'microsoft',
    repo: 'vscode',
    description: 'Visual Studio Code — open-source code editor supporting debugging, task running, and version control',
    stars: '184.7k',
    generatedBy: 'claude-haiku-4-5 (claude · high)',
    load: () => import('./vscode.js'),
  },
  {
    id: 'microsoft/playwright',
    owner: 'microsoft',
    repo: 'playwright',
    description: 'Playwright is a framework for Web Testing and Automation across Chromium, Firefox, and WebKit',
    stars: '89.5k',
    generatedBy: 'deepseek-v4.1-flash-free (opencode) + claude-haiku-4-5 (claude)',
    load: () => import('./playwright.js'),
  },
];

/** The full demo wiki (with pages), or null if owner/repo is not a demo. */
export async function loadDemo(owner, repo) {
  const key = `${owner}/${repo}`.toLowerCase();
  const demo = demoWikis.find(w => w.id.toLowerCase() === key);
  return demo ? (await demo.load()).default : null;
}
